// Frases curtas para a tela: o que o Claude está fazendo e o que ele pede.
import { basename } from 'node:path';

const site = (u) => {
  try { return new URL(u).host; } catch { return 'um site'; }
};
const mcp = (nome) => {
  const [, s = nome, f = ''] = nome.split('__');
  return [s.replace(/^(claude_ai_|plugin_)/, '').replace(/_/g, ' '), f.replace(/[_-]/g, ' ')];
};

export function rotulo(nome, e = {}) {
  const arq = basename(String(e.file_path || e.notebook_path || ''));
  switch (nome) {
    case 'Bash':
    case 'PowerShell': return String(e.description || `Comando: ${String(e.command || '').slice(0, 70)}`);
    case 'Read': return `Lendo ${arq}`;
    case 'Write': return `Criando ${arq}`;
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit': return `Editando ${arq}`;
    case 'Glob':
    case 'Grep': return `Procurando ${String(e.pattern || 'arquivos').slice(0, 50)}`;
    case 'WebSearch': return `Pesquisando ${e.query || ''}`;
    case 'WebFetch': return `Abrindo ${site(e.url)}`;
    case 'Agent':
    case 'Task': return `Delegando: ${e.description || ''}`;
    case 'Skill': return `Skill ${e.skill || ''}`;
    case 'AskUserQuestion': return 'Pergunta para você';
    default: return nome.startsWith('mcp__') ? mcp(nome).join(': ') : nome;
  }
}

export function pedido(nome, e = {}) {
  const arq = String(e.file_path || e.notebook_path || '');
  if (nome === 'Bash' || nome === 'PowerShell') {
    return { titulo: String(e.description || 'Rodar um comando no terminal'), detalhe: String(e.command || '') };
  }
  if (nome === 'Write') return { titulo: `Gravar ${basename(arq)}`, detalhe: `${arq}\n\n${String(e.content || '')}` };
  if (nome === 'Edit') {
    return { titulo: `Editar ${basename(arq)}`, detalhe: `${arq}\n\nSai:\n${e.old_string || ''}\n\nEntra:\n${e.new_string || ''}` };
  }
  if (nome === 'WebFetch') return { titulo: `Abrir ${site(e.url)}`, detalhe: String(e.url || '') };
  if (nome === 'ExitPlanMode') return { titulo: 'Aprovar o plano e começar', detalhe: String(e.plan || '') };
  if (nome.startsWith('mcp__')) {
    const [s, f] = mcp(nome);
    return { titulo: `Usar ${s}: ${f}`, detalhe: JSON.stringify(e, null, 2) };
  }
  return { titulo: rotulo(nome, e), detalhe: JSON.stringify(e, null, 2) };
}

/** Tira do texto o que o editor e o próprio Claude Code acrescentam, e que a pessoa não escreveu. */
export function limparFala(t = '') {
  return String(t)
    .replace(/<(system-reminder|ide_[\w-]+|local-command-[\w-]+|command-message|command-args|task-notification|agent-message|remoto-anexos)\b[^>]*>[\s\S]*?<\/\1[^>]*>/g, '')
    .replace(/<command-name>([\s\S]*?)<\/command-name>/g, '$1')
    .replace(/^\s*\[SYSTEM NOTIFICATION[\s\S]*$/m, '')
    .trim();
}
