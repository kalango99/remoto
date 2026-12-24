// Descobre o endereço do PC na rede de casa e recusa quem não vier dela.
import { networkInterfaces } from 'node:os';

const VIRTUAIS = /vethernet|wsl|hyper-v|virtualbox|vmware|docker|loopback|tailscale|zerotier|vpn/i;

export function enderecoDaRede() {
  const achados = [];
  for (const [nome, lista] of Object.entries(networkInterfaces())) {
    if (VIRTUAIS.test(nome)) continue;
    for (const i of lista || []) {
      if (i.family === 'IPv4' && !i.internal && ehPrivado(i.address)) achados.push(i.address);
    }
  }
  // 192.168 costuma ser a rede de casa; 10 e 172 ficam para depois.
  achados.sort((a, b) => Number(b.startsWith('192.168.')) - Number(a.startsWith('192.168.')));
  return achados[0] || null;
}

const limpar = (ip = '') => ip.replace(/^::ffff:/, '');

export function ehLocal(ip) {
  const v = limpar(ip);
  return v === '::1' || v.startsWith('127.');
}

export function ehPrivado(ip) {
  const v = limpar(ip);
  if (ehLocal(v)) return true;
  const m = v.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/** A rede de casa não tem criptografia: com o link ligado, ela fecha, a não ser que a pessoa peça. */
export const redeAberta = (ajuste, comLink) => ajuste === true || (ajuste !== false && !comLink);
