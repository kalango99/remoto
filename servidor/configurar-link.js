// Liga o link privado: confere que o login da Cloudflare já está na frente do endereço e grava o link.json.
// Uso: npm run link -- remoto.seudominio.com voce@exemplo.com
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DADOS } from './config.js';

/** O endereço de login que a Cloudflare devolve traz a equipe e o código (aud) da aplicação. */
export function lerLogin(destino, host) {
  let u;
  try { u = new URL(destino); } catch { return null; }
  const aud = u.searchParams.get('kid') || '';
  if (u.protocol !== 'https:' || !/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(u.hostname)) return null;
  if (u.pathname !== `/cdn-cgi/access/login/${host}` || !/^[0-9a-f]{64}$/.test(aud)) return null;
  return { equipe: u.hostname, aud };
}

export async function configurar(host, email, { pasta = DADOS, buscar = fetch } = {}) {
  host = String(host || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
  email = String(email || '').trim();
  if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(host) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Use assim: npm run link -- remoto.seudominio.com voce@exemplo.com');
  const credenciais = join(pasta, 'tunel.json');
  if (!existsSync(credenciais)) throw new Error(`Falta a chave do túnel em ${credenciais}. Faça o passo do túnel no README.`);
  const tunel = JSON.parse(readFileSync(credenciais, 'utf8')).TunnelID;
  if (!tunel) throw new Error('O tunel.json não parece ser a chave de um túnel.');
  const r = await buscar(`https://${host}/`, { redirect: 'manual', signal: AbortSignal.timeout(15_000) }).catch((e) => { throw new Error(`Não consegui abrir https://${host}: ${e.cause?.code || e.message}. O DNS pode levar alguns minutos.`); });
  const login = lerLogin(r.headers.get('location'), host);
  if (!login) throw new Error(`https://${host} abre sem pedir login. Crie a aplicação na Cloudflare Access antes: sem ela, o Remoto não abre o link.`);
  const link = { host, tunel, credenciais: credenciais.replaceAll('\\', '/'), ...login, email };
  writeFileSync(join(pasta, 'link.json'), `${JSON.stringify(link, null, 2)}\n`);
  return link;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { host } = await configurar(process.argv[2], process.argv[3]);
    console.log(`Pronto. Feche e abra o Ligar Remoto: o link é https://${host}`);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
