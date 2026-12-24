import test from 'node:test';
import assert from 'node:assert/strict';
import { diferenca, passo, resultado } from '../servidor/passos.js';

test('a diferença mostra só o que mudou, com duas linhas em volta', () => {
  assert.deepEqual(diferenca('a\nb\nc\nd\ne\nf', 'a\nb\nc\nD\ne\nf'), [[' ', 'b'], [' ', 'c'], ['-', 'd'], ['+', 'D'], [' ', 'e'], [' ', 'f']]);
  assert.deepEqual(diferenca('', 'x\ny'), [['+', 'x'], ['+', 'y']]);
  assert.deepEqual(diferenca('x\n', ''), [['-', 'x']]);
  const g = Array.from({ length: 900 }, (_, i) => `l${i}`).join('\n');
  assert.equal(diferenca(g, g.replaceAll('l', 'm')).length, 1800);
});
test('cada ação vira nome, alvo e corpo', () => {
  const e = passo('Edit', { file_path: 'C:\\x\\a.css', old_string: 'a', new_string: 'b\nc' });
  assert.deepEqual([e.nome, e.texto, e.mais, e.menos], ['Editar', 'a.css', 2, 1]);
  assert.equal(passo('Bash', { command: 'ls', description: 'Listar' }).comando, 'ls');
  assert.equal(passo('mcp__chrome-devtools__take_screenshot', {}).nome, 'chrome-devtools');
  assert.equal(passo('Write', { file_path: 'a', content: 'l\n'.repeat(500) }).resto, 260);
});
test('a saída chega limpa, o erro aparece e a imagem é guardada', () => {
  const b = passo('Bash', { command: 'ls' });
  assert.equal(resultado(b, { content: '\x1b[32mok\x1b[0m\n<system-reminder>x</system-reminder>' }).saida, 'ok');
  assert.deepEqual(resultado(b, { is_error: true, content: 'falhou' }), { estado: 'erro', saida: 'falhou' });
  const r = resultado(passo('Read', { file_path: 'a.png' }), { content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AA==' } }] }, () => 'i1');
  assert.deepEqual(r.imagens, ['i1']);
  assert.equal(resultado(passo('Read', { file_path: 'a' }), { content: '1\ta\n2\tb' }).nota, '2 linhas');
});
