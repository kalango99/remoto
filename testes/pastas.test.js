import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { casa, criarPasta, criarSessao } from './casa.js';

const { pasta, guardadas } = criarPasta('Loja', 'site');
const sessao = (titulo, comPasta) => criarSessao({ pasta, guardadas }, titulo, comPasta);
const [a, b, c] = [sessao('Cor do botão'), sessao('Banner da home', false), sessao('')];
const { abertasNoPC, listarProjetos, nomeDaSessao, renomear } = await import('../servidor/projetos.js');
const loja = async () => (await listarProjetos()).find((p) => p.pasta === pasta);

test('a pasta traz todas as sessões, inclusive a que veio sem o caminho', async () => {
  const p = await loja();
  assert.deepEqual(new Set(p.sessoes.map((s) => s.sessao)), new Set([a, b, c]));
  assert.equal(p.nome, 'Loja, site');
  assert.match(p.onde, /Loja$/);
  assert.equal(p.sessoes.find((s) => s.sessao === b).titulo, 'Banner da home');
  assert.equal(p.sessoes.find((s) => s.sessao === c).titulo, 'arruma o botão aí pra mim');
});

test('renomear vale na sessão do Claude Code e vence o título automático', async () => {
  assert.equal(await nomeDaSessao(a, pasta), 'Cor do botão');
  await renomear(a, 'Botão verde da home', pasta);
  writeFileSync(join(guardadas, `${a}.jsonl`), `${readFileSync(join(guardadas, `${a}.jsonl`), 'utf8')}${JSON.stringify({ type: 'ai-title', aiTitle: 'Título que chegou depois', sessionId: a })}\n`);
  assert.equal(await nomeDaSessao(a, pasta), 'Botão verde da home');
  assert.equal((await loja()).sessoes.find((s) => s.sessao === a).titulo, 'Botão verde da home');
});

test('sabe o que está aberto no PC, e ignora processo que já morreu', () => {
  const gravar = (n, o) => writeFileSync(join(casa, 'sessions', `${n}.json`), JSON.stringify(o));
  gravar(1, { pid: process.pid, sessionId: a, status: 'busy' });
  gravar(2, { pid: process.pid, sessionId: b, status: 'idle' });
  gravar(3, { pid: 999999, sessionId: c, status: 'busy' });
  writeFileSync(join(casa, 'sessions', '4.json'), '{pela metade');
  assert.deepEqual(Object.fromEntries(abertasNoPC()), { [a]: 'trabalhando', [b]: 'aberta' });
});
