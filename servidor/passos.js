// Transforma cada ação do Claude no que a tela mostra: nome, alvo, comando, saída, diferença do arquivo e imagens.
import { basename } from 'node:path';
import { rotulo } from './textos.js';

const MAX_SAIDA = 6000;
const MAX_LINHAS = 240;
const NOMES = {
  Bash: 'Terminal', PowerShell: 'Terminal', Read: 'Ler', Write: 'Criar', Edit: 'Editar', MultiEdit: 'Editar', NotebookEdit: 'Editar',
  Glob: 'Procurar', Grep: 'Procurar', WebSearch: 'Pesquisar', WebFetch: 'Abrir site', Agent: 'Ajudante', Task: 'Ajudante',
  Skill: 'Skill', TodoWrite: 'Tarefas', TaskCreate: 'Tarefa', TaskUpdate: 'Tarefa', ToolSearch: 'Ferramentas',
};

const cortar = (t, n = MAX_SAIDA) => (t.length > n ? `${t.slice(0, n * 0.6)}\n[...]\n${t.slice(-n * 0.4)}` : t);
const linhas = (t) => String(t ?? '').replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');

/** Diferença linha a linha: [sinal, texto], com sinal "+", "-" ou " ". */
export function diferenca(antes, depois) {
  const a = antes ? linhas(antes) : [];
  const b = depois ? linhas(depois) : [];
  let ini = 0;
  while (ini < a.length && ini < b.length && a[ini] === b[ini]) ini++;
  let fim = 0;
  while (fim < a.length - ini && fim < b.length - ini && a[a.length - 1 - fim] === b[b.length - 1 - fim]) fim++;
  const x = a.slice(ini, a.length - fim);
  const y = b.slice(ini, b.length - fim);
  const saida = a.slice(Math.max(0, ini - 2), ini).map((l) => [' ', l]);
  if (x.length * y.length > 250_000) saida.push(...x.map((l) => ['-', l]), ...y.map((l) => ['+', l]));
  else {
    const t = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) t[i][j] = x[i] === y[j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
    let i = 0;
    let j = 0;
    while (i < x.length || j < y.length) {
      if (i < x.length && j < y.length && x[i] === y[j]) { saida.push([' ', x[i++]]); j++; }
      else if (i < x.length && (j >= y.length || t[i + 1][j] >= t[i][j + 1])) saida.push(['-', x[i++]]);
      else saida.push(['+', y[j++]]);
    }
  }
  saida.push(...a.slice(a.length - fim, a.length - fim + 2).map((l) => [' ', l]));
  return saida;
}

/** O que dá para mostrar assim que a ação começa. */
export function passo(nome, e = {}) {
  const p = { tipo: 'acao', estado: 'rodando', nome: NOMES[nome] || (nome.startsWith('mcp__') ? nome.split('__')[1].replace(/^(claude_ai_|plugin_)/, '').replace(/_/g, ' ') : nome), texto: rotulo(nome, e) };
  if (nome === 'Bash' || nome === 'PowerShell') {
    p.texto = String(e.description || '');
    p.comando = cortar(String(e.command || ''), 3000);
  } else if (['Edit', 'MultiEdit', 'Write'].includes(nome)) {
    const trocas = nome === 'Write' ? [{ old_string: '', new_string: e.content }] : e.edits || [e];
    const d = trocas.flatMap((t) => diferenca(t.old_string, t.new_string));
    p.arquivo = String(e.file_path || '');
    p.texto = basename(p.arquivo);
    p.mais = d.filter(([s]) => s === '+').length;
    p.menos = d.filter(([s]) => s === '-').length;
    p.diff = d.slice(0, MAX_LINHAS).map(([s, l]) => [s, l.slice(0, 400)]);
    if (d.length > MAX_LINHAS) p.resto = d.length - MAX_LINHAS;
  } else if (nome === 'Read') {
    p.texto = basename(String(e.file_path || '')) + (e.offset ? `, a partir da linha ${e.offset}` : '');
  } else if (nome === 'Glob' || nome === 'Grep') p.texto = String(e.pattern || '');
  else if (nome === 'WebSearch') p.texto = String(e.query || '');
  else if (nome === 'WebFetch') p.texto = String(e.url || '');
  else if (nome === 'Agent' || nome === 'Task') p.texto = String(e.description || '');
  else if (nome === 'Skill') p.texto = String(e.skill || '');
  else if (nome === 'ToolSearch') p.texto = String(e.query || '');
  else if (nome === 'TaskCreate') p.texto = String(e.subject || '');
  else if (nome === 'TaskUpdate') p.texto = `${e.taskId ? `nº ${e.taskId}` : ''} ${{ in_progress: 'começou', completed: 'concluída', deleted: 'removida' }[e.status] || 'atualizada'}`.trim();
  else if (nome === 'TodoWrite') {
    p.texto = '';
    p.tarefas = (e.todos || []).map((t) => [t.status, String(t.content || '')]);
  } else if (nome.startsWith('mcp__')) p.texto = nome.split('__').slice(2).join(' ').replace(/[_-]/g, ' ');
  return p;
}

/** O que chega quando a ação termina. `guardar` recebe cada imagem e devolve o id dela. */
export function resultado(item, bloco, guardar = () => null) {
  const partes = typeof bloco.content === 'string' ? [{ type: 'text', text: bloco.content }] : Array.isArray(bloco.content) ? bloco.content : [];
  const texto = partes.filter((x) => x.type === 'text').map((x) => x.text).join('\n')
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').replace(/<\/?tool_use_error>/g, '').replace(/^PreToolUse:\S+ hook error:\s*/, '')
    // eslint-disable-next-line no-control-regex
    .replace(/\x1b\[[\d;?]*[A-Za-z]/g, '').trim();
  const imagens = partes.filter((x) => x.type === 'image' && x.source?.type === 'base64').map((x) => guardar(x.source)).filter(Boolean);
  const r = { estado: bloco.is_error ? 'erro' : 'feito' };
  if (imagens.length) r.imagens = imagens;
  if (bloco.is_error) r.saida = cortar(texto, 2000);
  else if (item.nome === 'Ler') { if (texto) r.nota = `${linhas(texto).length} linhas`; }
  else if (item.diff || item.tarefas || ['Tarefa', 'Ferramentas', 'Skill'].includes(item.nome)) { /* o que mudou já está na tela */ }
  else if (texto) r.saida = cortar(texto);
  return r;
}
