// O link privado: confere a identidade que a Cloudflare Access assina e cuida do processo do túnel.
import { createPublicKey, verify } from 'node:crypto';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const de64 = (t) => Buffer.from(t, 'base64url');

/** Só passa quem a Access autenticou, para este app, com o e-mail do dono. */
export class Porteiro {
  constructor({ equipe, aud, email }, buscar = fetch, agora = Date.now) {
    this.emissor = `https://${equipe}`;
    Object.assign(this, { aud, email: email.toLowerCase(), buscar, agora, chaves: new Map(), lidas: 0 });
  }

  async chave(kid) {
    // Chave desconhecida busca a lista de novo (elas giram), no máximo uma vez por minuto.
    if (!this.chaves.has(kid) && this.agora() - this.lidas > 60_000) {
      this.lidas = this.agora();
      const r = await this.buscar(`${this.emissor}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(8000) });
      const { keys } = await r.json();
      this.chaves = new Map(keys.map((k) => [k.kid, createPublicKey({ key: k, format: 'jwk' })]));
    }
    return this.chaves.get(kid);
  }

  async conferir(jwt) {
    try {
      const [c, p, a] = String(jwt || '').split('.');
      const cab = JSON.parse(de64(c));
      if (cab.alg !== 'RS256') return false;
      const chave = await this.chave(cab.kid);
      if (!chave || !verify('RSA-SHA256', Buffer.from(`${c}.${p}`), chave, de64(a))) return false;
      const d = JSON.parse(de64(p));
      const s = this.agora() / 1000;
      return d.iss === this.emissor && [].concat(d.aud).includes(this.aud) && d.exp > s && !(d.nbf > s + 60) && String(d.email).toLowerCase() === this.email;
    } catch { return false; }
  }
}

/** Mantém o cloudflared vivo enquanto o Remoto estiver ligado, e só enquanto ele estiver. */
export function abrirTunel({ tunel, credenciais, host, porta, pasta, registrar }) {
  // Configuração própria: a de ~/.cloudflared é de outro serviço (webhook) e não pode ser lida aqui.
  const config = join(pasta, 'tunel.yml');
  writeFileSync(config, [
    // HTTP/2 (TCP): em algumas redes o QUIC cai toda hora. A criptografia é a mesma.
    `tunnel: ${tunel}`, `credentials-file: ${JSON.stringify(credenciais)}`, 'protocol: http2', `metrics: 127.0.0.1:${porta + 1}`, 'ingress:',
    `  - hostname: ${host}`, `    service: http://127.0.0.1:${porta}`, '  - service: http_status:404', '',
  ].join('\n'));
  let fim = false;
  let filho;
  let espera = 2000;
  const subir = () => {
    const inicio = Date.now();
filho = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--config', config, '--loglevel', 'warn', 'run'], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
    filho.stderr.on('data', (d) => { if (/ERR|error/i.test(d)) registrar(`Túnel: ${String(d).trim().slice(0, 240)}`); });
    filho.on('error', (e) => registrar(`Não consegui abrir o túnel: ${e.message}`));
    filho.on('close', () => {
      if (fim) return;
      espera = Date.now() - inicio > 60_000 ? 2000 : Math.min(espera * 2, 60_000);
      registrar(`O link caiu. Tento de novo em ${espera / 1000} s.`);
      setTimeout(() => { if (!fim) subir(); }, espera).unref();
    });
  };
  subir();
  registrar(`Link privado: https://${host}`);
  return Object.assign(() => { fim = true; filho?.kill(); }, {
    /** Quantas conexões com a Cloudflare estão de pé: é o que diz se o link abre de fora. */
    async conexoes() {
      try {
        const r = await fetch(`http://127.0.0.1:${porta + 1}/ready`, { signal: AbortSignal.timeout(1500) });
        return (await r.json()).readyConnections || 0;
      } catch { return 0; }
    },
  });
}
