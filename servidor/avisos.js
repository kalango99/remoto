// Aviso com a tela bloqueada (Web Push). A mensagem sai cifrada do PC e só o aparelho abre: a Apple ou o Google só entregam.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import webpush from 'web-push';

// Só os serviços de aviso dos navegadores: o endereço vem do aparelho, então não pode ser qualquer um.
const SERVICOS = /^([\w-]+\.push\.apple\.com|fcm\.googleapis\.com|[\w.-]+\.push\.services\.mozilla\.com|[\w.-]+\.notify\.windows\.com)$/;

export function assinaturaValida(a) {
  try {
    const u = new URL(a.endpoint);
    return u.protocol === 'https:' && !u.port && !u.username && SERVICOS.test(u.hostname) && a.endpoint.length < 1200
      && /^[\w-]{80,100}={0,2}$/.test(a.keys.p256dh) && /^[\w-]{16,32}={0,2}$/.test(a.keys.auth);
  } catch { return false; }
}

export class Avisos {
  constructor({ pasta, acesso, site, enviar = (...a) => webpush.sendNotification(...a), registrar = () => {} }) {
    const arquivo = join(pasta, 'avisos.json');
    if (!existsSync(arquivo)) writeFileSync(arquivo, JSON.stringify(webpush.generateVAPIDKeys(), null, 2));
    const { publicKey, privateKey } = JSON.parse(readFileSync(arquivo, 'utf8'));
    this.chave = publicKey;
    this.vapid = { subject: site, publicKey, privateKey };
    Object.assign(this, { acesso, enviar, registrar });
  }

  /** Guarda (ou tira, com null) o endereço de aviso do aparelho. */
  assinar(id, a) {
    if (a && !assinaturaValida(a)) return false;
    this.acesso.guardarAviso(id, a ? { endpoint: a.endpoint, keys: { p256dh: a.keys.p256dh, auth: a.keys.auth } } : null);
    return true;
  }

  /** Verdadeiro se o serviço de aviso aceitou. */
  async mandar(aparelho, { titulo, texto, caminho = '/', assunto = 'remoto' }) {
    if (!aparelho.aviso) return false;
    try {
      await this.enviar(aparelho.aviso, JSON.stringify({ titulo, texto, caminho, assunto }), {
        vapidDetails: this.vapid, TTL: 3600, urgency: 'high', topic: assunto, timeout: 10_000,
      });
      return true;
    } catch (e) {
      // 404 e 410: o aparelho desligou os avisos ou apagou o app.
      if (e.statusCode === 404 || e.statusCode === 410) this.acesso.guardarAviso(aparelho.id, null);
      this.registrar(`Aviso não entregue ao ${aparelho.nome}: ${e.statusCode || ''} ${String(e.body || e.message).slice(0, 160)}`);
      return false;
    }
  }
}
