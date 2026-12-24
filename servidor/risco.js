// A trava do Remoto: ações que sempre perguntam no celular, mesmo liberadas no settings.json do PC.
// É uma rede de segurança por padrão de texto, não um isolamento: na dúvida, ela pergunta.
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { homedir } from 'node:os';

const COMANDOS = [
  [/(^|[\s;&|("'`/\\])(rm|rmdir|rd|del|erase|unlink|shred|Remove-Item|ri|Clear-Content|Clear-RecycleBin)(\.exe)?(?=[\s"']|$)/i, 'Apaga arquivos'],
  [/\bfind\b.*\s-(delete|exec)\b|\brobocopy\b.*\/(mir|purge|move)|\brsync\b.*--delete/i, 'Apaga arquivos'],
  [/\bgit\b.*\s(push)\b/i, 'Envia para o GitHub'],
  [/\bgit\b.*\s(reset\s+--hard|clean|checkout\s+(--|\.)|restore|branch\s+-D|rm|stash\s+(drop|clear)|filter-\w+)/i, 'Descarta trabalho no git'],
  [/\bgit\b.*\scommit\b/i, 'Faz commit'],
  [/\b(vercel|wrangler|netlify|firebase|supabase|gcloud|doctl|flyctl|railway)\b/i, 'Mexe em publicação ou nuvem'],
  [/\b(npm|pnpm|yarn)\s+(run\s+)?(publish|deploy|publicar)\b/i, 'Publica'],
  [/\bgh\s+(api|pr\s+(merge|close|create)|release|repo|secret|workflow|issue\s+(create|close|delete))\b/i, 'Muda algo no GitHub'],
  [/\b(python|python3|py|node|deno|bun|perl|ruby|php)(\.exe)?\b[^|;&]*\s(-\w*[ce]\w*|--eval|-p|--print)(?=[\s"'=]|$)/i, 'Roda código solto'],
  [/\b(python|python3|py|node|bash|sh)(\.exe)?\s+(-\s|-$|<<)/i, 'Roda código solto'],
  [/\|\s*(sudo\s+)?(bash|sh|zsh|python3?|node|iex|Invoke-Expression|powershell|pwsh|cmd|xargs)\b/i, 'Roda código solto'],
  [/\b(iex|Invoke-Expression|eval)\b|\s-(enc|encodedcommand|ec)\b/i, 'Roda código solto'],
  [/\b(shutdown|Stop-Computer|Restart-Computer|taskkill|Stop-Process|format|diskpart|bcdedit|schtasks|netsh|icacls|takeown|sc\s+(delete|config|create|stop)|reg\s+(add|delete|import))\b/i, 'Mexe no sistema'],
  [/\b(Set-ExecutionPolicy|New-NetFirewallRule|Register-ScheduledTask|New-Service|Set-ItemProperty|New-ItemProperty)\b/i, 'Mexe no sistema'],
  [/\b(curl|wget|Invoke-WebRequest|Invoke-RestMethod|iwr|irm)\b.*(\s-(d|F|T|X)\b|--data|--form|--upload|--request|-Method|-Body|-InFile)/i, 'Envia dados para fora'],
  [/\b(higgsfield|magnific|heygen)\b/i, 'Pode gastar crédito'],
  [/(\.claude|\.ssh|\.aws|\.env\b|credentials|recovery-codes|id_rsa|\.npmrc)/i, 'Toca em senha ou configuração'],
];

const PAGOS = /magnific|higgsfield|heygen|generate|gerar/i;
const LEITURA = /(^|[_-])(get|list|search|read|fetch|show|query|find|status|balance|whoami|guide|describe|look|view|ver|listar|check|wait|take|snapshot|screenshot|tabs_context)([_-]|$)/i;
const SENSIVEL = /(^|[\\/])(\.env(\.[\w-]+)?|\.npmrc|\.credentials\.json|credentials\.json|id_(rsa|ed25519)|[^\\/]*recovery-codes[^\\/]*|[^\\/]*\.(pem|key|pfx))$/i;

// Abrir página do próprio PC no navegador de teste, para tirar print. Qualquer outro endereço pergunta.
const NAVEGADOR = /^mcp__chrome-devtools__(new_page|navigate_page|resize_page|emulate|close_page|select_page)$/;
const LOCAL = /^(about:blank$|file:\/\/\/|https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$))/i;

const CASA = homedir();
const PROTEGIDAS = ['.claude', '.ai', '.ssh', '.codex', '.gemini'].map((p) => resolve(CASA, p));

export function dentroDe(pasta, alvo) {
  const r = relative(resolve(pasta), resolve(pasta, alvo));
  return r === '' || (!r.startsWith('..' + sep) && r !== '..' && !isAbsolute(r));
}

/** Motivo do risco em poucas palavras, ou null quando não há. */
export function risco(nome, entrada = {}, pasta = CASA) {
  if (nome === 'Bash' || nome === 'PowerShell' || nome === 'Monitor') {
    const c = String(entrada.command || '');
    if (entrada.dangerouslyDisableSandbox) return 'Roda fora do isolamento';
    for (const [padrao, motivo] of COMANDOS) if (padrao.test(c)) return motivo;
    return null;
  }
  const arquivo = entrada.file_path || entrada.notebook_path;
  if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(nome)) {
    const a = resolve(pasta, String(arquivo || ''));
    if (SENSIVEL.test(a)) return 'Toca em senha ou configuração';
    if (PROTEGIDAS.some((p) => dentroDe(p, a)) || /[\\/]\.claude[\\/]/i.test(a)) return 'Muda a configuração das IAs';
    if (!dentroDe(pasta, a)) return 'Escreve fora do projeto';
    return null;
  }
  if (nome === 'Read') return SENSIVEL.test(String(arquivo || '')) ? 'Lê arquivo com senha' : null;
  if (NAVEGADOR.test(nome) && !entrada.initScript && !entrada.extraHttpHeaders && (!entrada.url || LOCAL.test(entrada.url))) return null;
  if (nome.startsWith('mcp__')) {
    const [, servidor = '', ferramenta = ''] = nome.split('__');
    if (LEITURA.test(ferramenta) && !/delete|send|create|update|write|trash/i.test(ferramenta)) return null;
    return PAGOS.test(servidor + ' ' + ferramenta) ? 'Pode gastar crédito' : 'Age em outro serviço';
  }
  if (['CronCreate', 'RemoteTrigger', 'Workflow', 'SavePlugin'].includes(nome)) return 'Agenda ou dispara trabalho';
  return null;
}
