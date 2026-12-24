// Um ~/.claude de mentira, importado antes de tudo: os testes não leem nem gravam o histórico de quem roda.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { homedir } from 'node:os';

// Fora da pasta temporária, que o app ignora de propósito.
export const base = mkdtempSync(join(process.env.LOCALAPPDATA || homedir(), 'remoto-teste-'));
export const casa = join(base, 'claude');
process.env.CLAUDE_CONFIG_DIR = casa;
mkdirSync(join(casa, 'sessions'), { recursive: true });
process.on('exit', () => rmSync(base, { recursive: true, force: true }));

export function criarPasta(...nome) {
  const pasta = join(base, ...nome);
  mkdirSync(pasta, { recursive: true });
  const guardadas = join(casa, 'projects', pasta.replace(/[^a-zA-Z0-9]/g, '-'));
  mkdirSync(guardadas, { recursive: true });
  return { pasta, guardadas };
}
export function criarSessao({ pasta, guardadas }, titulo, comPasta = true) {
  const id = randomUUID();
  const linha = { sessionId: id, timestamp: new Date().toISOString(), uuid: randomUUID(), parentUuid: null, isSidechain: false, ...(comPasta ? { cwd: pasta } : {}), type: 'user', message: { role: 'user', content: 'arruma o botão aí pra mim' } };
  writeFileSync(join(guardadas, `${id}.jsonl`), `${JSON.stringify(linha)}\n${titulo ? `${JSON.stringify({ type: 'ai-title', aiTitle: titulo, sessionId: id })}\n` : ''}`);
  return id;
}
