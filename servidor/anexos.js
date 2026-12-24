// Fotos e prints mandados do celular: confere o que chegou e guarda uma cópia no PC, para o Claude poder usar o arquivo.
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';

const MAX_FOTOS = 6;
const MAX_BYTES = 3_700_000; // vira 5 MB em base64, o limite da API

function tipoDe(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ['image/jpeg', 'jpg'];
  if (b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return ['image/png', 'png'];
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return ['image/webp', 'webp'];
  return null;
}

/** Lista de base64 em fotos conferidas, ou null se alguma não servir. O tipo sai do conteúdo, não do que o aparelho disse. */
export function lerFotos(lista = []) {
  if (!Array.isArray(lista) || lista.length > MAX_FOTOS) return null;
  const fotos = [];
  for (const t of lista) {
    if (typeof t !== 'string') return null;
    const dados = Buffer.from(t, 'base64');
    const tipo = dados.length > 12 && dados.length <= MAX_BYTES && tipoDe(dados);
    if (!tipo) return null;
    fotos.push({ tipo: tipo[0], fim: tipo[1], dados });
  }
  return fotos;
}

export function guardarFotos(fotos, pasta) {
  if (!pasta || !fotos.length) return fotos;
  mkdirSync(pasta, { recursive: true });
  const dia = new Date().toLocaleDateString('sv-SE');
  return fotos.map((f) => {
    const arquivo = join(pasta, `${dia}-${randomBytes(4).toString('hex')}.${f.fim}`);
    writeFileSync(arquivo, f.dados);
    return { ...f, arquivo };
  });
}

/** As cópias somem depois de 30 dias. Só mexe em arquivo com o nome que este módulo dá. */
export function limparFotos(pasta, dias = 30) {
  let nomes;
  try { nomes = readdirSync(pasta); } catch { return; }
  for (const n of nomes) {
    if (!/^\d{4}-\d\d-\d\d-[0-9a-f]{8}\.(jpg|png|webp)$/.test(n)) continue;
    const a = join(pasta, n);
    if (Date.now() - statSync(a).mtimeMs > dias * 864e5) rmSync(a);
  }
}
