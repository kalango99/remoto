import { readFileSync } from 'node:fs';
// Claude de mentira, no formato do SDK. Pedido com "apaga" passa pela trava; com "pergunta", pergunta.
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
export function falso({ prompt, options }) {
  let parar = false;
  async function* rodar() {
    yield { type: 'system', subtype: 'init', session_id: options.forkSession ? 'copia' : options.resume || 'nova', permissionMode: options.permissionMode };
    for await (const m of prompt) {
      parar = false;
      const c = m.message.content; // com foto, vem em blocos
      const texto = typeof c === 'string' ? c : c.filter((b) => b.type === 'text').map((b) => b.text).join(' ');
      const acao = async function* (nome, entrada) {
        yield { type: 'assistant', message: { content: [{ type: 'tool_use', id: `u${Math.random()}`, name: nome, input: entrada }] } };
      };
      let fim = '**Pronto.** Li o `STATUS.md` e está assim:\n\n- Página publicada\n- Falta o formulário\n\nVeja [o site](https://exemplo.com).';
      if (/apaga/.test(texto)) {
        yield* acao('Bash', { command: 'rm -rf dist', description: 'Apagar a pasta dist' });
        const r = await options.hooks.PreToolUse[0].hooks[0]({ tool_name: 'Bash', tool_input: { command: 'rm -rf dist', description: 'Apagar a pasta dist' } }, 'x', {});
        fim = `Decisão: ${r.hookSpecificOutput.permissionDecision}. ${r.hookSpecificOutput.permissionDecisionReason}`;
      } else if (/pergunta/.test(texto)) {
        const questions = [{ question: 'Qual cor para o botão?', header: 'Cor', multiSelect: false, options: [{ label: 'Verde', description: 'A cor da marca' }, { label: 'Branco', description: 'Mais discreto' }] }];
        const r = await options.canUseTool('AskUserQuestion', { questions }, {});
        fim = `Resposta: ${JSON.stringify(r.updatedInput?.answers || r.message)}`;
      } else if (/muda/.test(texto)) {
        const feito = (id, content, is_error) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] } });
        const passos = [
          ['Read', { file_path: 'C:\\x\\src\\Botao.astro' }, '1\ta\n2\tb\n3\tc'],
          ['Edit', { file_path: 'C:\\x\\src\\Botao.astro', old_string: '<a class="Bt" href={href}>\n  {rotulo}\n</a>\n\n<style>\n  .Bt { background: #fff; }\n</style>', new_string: '<a class="Bt Bt--acento" href={href}>\n  {rotulo}\n</a>\n\n<style>\n  .Bt { background: #fff; }\n  .Bt--acento { background: var(--verde); }\n</style>' }, 'ok'],
          ['Bash', { command: 'npx astro build', description: 'Montar o site para conferir' }, '12:04:11 [build] output: "static"\n12:04:11 [build] Collecting build info...\n12:04:12 [build] ✓ Completed in 812ms.\n12:04:13 [vite] ✓ built in 1.02s\n12:04:13 generating static routes\n12:04:13 ✓ Completed in 96ms.\n12:04:13 [build] 4 page(s) built in 2.31s\n12:04:13 [build] Complete!'],
          ['Bash', { command: 'npx astro check', description: 'Conferir os tipos' }, 'src/pages/index.astro:14:7 error: Property "cor" is missing', true],
          ['Read', { file_path: 'C:\\x\\print-celular.png' }, [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: readFileSync(new URL('../web/icone.png', import.meta.url)).toString('base64') } }]],
        ];
        for (const [n, [nome, entrada, saida, erro]] of passos.entries()) {
          yield { type: 'stream_event', event: { type: 'content_block_start', content_block: { type: 'thinking' } } };
          yield { type: 'assistant', message: { content: [{ type: 'tool_use', id: `p${n}`, name: nome, input: entrada }] } };
          await esperar(/devagar/.test(texto) ? 900 : 30);
          yield feito(`p${n}`, saida, erro);
        }
        fim = 'O botão da home ficou verde e o site montou sem erro. Falta só o aviso de tipo em `index.astro`.';
      } else {
        for (const f of ['STATUS.md', 'project.md', 'decisions.md']) { yield* acao('Read', { file_path: `C:\\x\\${f}` }); await esperar(20); }
      }
      yield { type: 'stream_event', event: { type: 'content_block_start', content_block: { type: 'text' } } };
      for (const p of fim.match(/[\s\S]{1,12}/g)) {
        if (parar) break;
        yield { type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: p } } };
        await esperar(/devagar/.test(texto) ? 200 : 5);
      }
      if (parar) { yield { type: 'result', subtype: 'error_during_execution', is_error: true }; continue; }
      yield { type: 'assistant', message: { content: [{ type: 'text', text: fim }] } };
      yield { type: 'result', subtype: 'success', is_error: false, result: fim };
    }
  }
  const g = rodar();
  return Object.assign(g, { interrupt: async () => { parar = true; }, close() { g.return(); }, setPermissionMode: async () => {} });
}
