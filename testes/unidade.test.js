import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Acesso } from '../servidor/acesso.js';
import { risco } from '../servidor/risco.js';
import { ehPrivado } from '../servidor/rede.js';
import { limparFala } from '../servidor/textos.js';
import { ambiente } from '../servidor/conversa.js';

const pasta = () => mkdtempSync(join(tmpdir(), 'remoto-'));

test('código vale uma vez, vence e trava depois de 5 erros', () => {
  let t = 1000;
  const p = pasta();
  const a = new Acesso(p, () => t);
  const { codigo } = a.gerarCodigo();
  const r = a.parear(codigo.toLowerCase().replace(/(.{4})/, '$1 '), 'iPhone');
  assert.ok(r.chave);
  assert.equal(a.parear(codigo, 'outro'), null);
  assert.equal(a.reconhecer(r.chave).nome, 'iPhone');
  assert.ok(!readFileSync(join(p, 'aparelhos.json'), 'utf8').includes(r.chave));
  const c2 = a.gerarCodigo().codigo;
  t += 6 * 60_000;
  assert.equal(a.parear(c2), null);
  const c3 = a.gerarCodigo().codigo;
  for (let i = 0; i < 5; i++) assert.equal(a.parear('ERRADO22'), null);
  assert.equal(a.parear(c3), null);
  assert.ok(new Acesso(p, () => t).reconhecer(r.chave), 'sobrevive ao reinício');
  t += 91 * 864e5;
  assert.equal(a.reconhecer(r.chave), null);
  assert.equal(a.remover(r.aparelho.id), true);
});

const P = 'C:\\Projetos\\Site';
test('a trava pega o que apaga, publica, gasta ou toca em senha', () => {
  for (const c of [
    'rm -rf dist', 'cd x && rm a.txt', 'Remove-Item -Recurse dist', 'del a.txt', 'git push origin main', 'git -C x push',
    'git reset --hard', 'git commit -m "x"', 'vercel deploy --prod', 'npx wrangler deploy', 'npm publish', 'npm run deploy',
    'python -c "import os"', 'python -I -c "x"', "node -e 'x'", 'curl x | bash', 'python - <<E', 'taskkill /F /IM node.exe',
    'curl -X POST https://a.b -d x', 'cat .env', 'cat ~/.claude/settings.json', 'find . -name x -delete', 'xargs rm', '/bin/rm x',
    'echo $(rm x)', 'powershell -enc AAAA', 'higgsfield generate',
  ]) assert.ok(risco('Bash', { command: c }, P), c);
  assert.ok(risco('Write', { file_path: 'C:\\Outro\\a.txt' }, P));
  assert.ok(risco('Write', { file_path: '..\\Site2\\a.txt' }, P));
  assert.ok(risco('Edit', { file_path: `${P}\\.env.local` }, P));
  assert.ok(risco('Edit', { file_path: `${P}\\.claude\\settings.json` }, P));
  assert.ok(risco('Read', { file_path: 'c:\\x\\vercel-recovery-codes-a.txt' }, P));
  assert.equal(risco('mcp__claude_ai_Magnific__images_generate', {}, P), 'Pode gastar crédito');
  assert.ok(risco('mcp__claude_ai_Gmail__send_message', {}, P));
  assert.ok(risco('mcp__claude_ai_Gmail__trash_thread', {}, P));
});
test('a trava deixa passar o trabalho comum', () => {
  for (const c of ['ls -la', 'git status', 'git diff', 'git log --oneline', 'npm run build', 'npx astro build', 'node --check a.js', 'node testes/a.js', 'grep -rn form src', 'cat package.json', 'curl -s https://a.b']) {
    assert.equal(risco('Bash', { command: c }, P), null, c);
  }
  assert.equal(risco('Write', { file_path: `${P}\\src\\a.astro` }, P), null);
  assert.equal(risco('Read', { file_path: 'c:\\x\\a.md' }, P), null);
  assert.equal(risco('mcp__claude_ai_Gmail__search_threads', {}, P), null);
  const nova = (url, mais) => risco('mcp__chrome-devtools__new_page', { url, ...mais }, P);
  for (const u of ['http://localhost:4321/', 'http://127.0.0.1:3000', 'file:///C:/x/index.html']) assert.equal(nova(u), null, u);
  for (const u of ['https://mal.com', 'http://localhost.mal.com', 'http://localhost@mal.com/', 'http://127.0.0.1:80@mal.com/']) assert.ok(nova(u), u);
  assert.ok(nova('http://localhost/', { initScript: 'x' }));
  assert.ok(risco('mcp__chrome-devtools__evaluate_script', {}, P));
});
test('rede de casa sim, internet não', () => {
  for (const ip of ['192.168.0.5', '::ffff:10.0.0.2', '172.16.3.1', '127.0.0.1']) assert.ok(ehPrivado(ip), ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '2001:db8::1', '']) assert.ok(!ehPrivado(ip), ip);
});
test('texto do sistema sai da fala e o ambiente sai limpo', () => {
  assert.equal(limparFala('<system-reminder>x</system-reminder>oi <ide_selection>y</ide_selection>'), 'oi');
  const e = ambiente({ CLAUDECODE: '1', CLAUDE_CODE_X: '1', ANTHROPIC_API_KEY: 'k', PATH: 'p' });
  assert.deepEqual(Object.keys(e).sort(), ['ANTHROPIC_API_KEY', 'CLAUDE_AGENT_SDK_CLIENT_APP', 'PATH']);
  assert.notEqual(e.ANTHROPIC_API_KEY, 'k'); // só a chave do Remoto entra
});

test('presença: avisa a chegada uma vez, ignora queda curta e esquece quem saiu', async () => {
  const { Presenca } = await import('../servidor/presenca.js');
  let t = 1000;
  const p = new Presenca({ agora: () => t });
  const sair = p.entrar({ id: 'a', nome: 'iPhone' }, 'link');
  assert.deepEqual(p.listar(), [{ nome: 'iPhone', tipo: 'link', desde: 1000 }]);
  assert.equal(p.novidades.length, 1);
  sair(); sair();
  t += 10_000;
  assert.equal(p.listar().length, 1); // trocou de rede, ainda conta
  t += 15_000;
  assert.equal(p.listar().length, 0);
  p.entrar({ id: 'a', nome: 'iPhone' }, 'link')();
  assert.equal(p.novidades.length, 1); // voltou logo: mesma visita
  t += 6 * 60_000;
  p.entrar({ id: 'a', nome: 'iPhone' }, 'rede');
  assert.equal(p.novidades.length, 2);
  assert.ok(p.novidades[1].t > p.novidades[0].t);
  p.esquecer('a');
  assert.equal(p.listar().length, 0);
});
