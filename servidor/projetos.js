// Pastas = as das raízes do config.json + as que já têm sessão do Claude Code. Dentro delas, as sessões.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join, parse, relative, resolve, sep } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { listSessions, getSessionInfo, getSessionMessages, renameSession } from '@anthropic-ai/claude-agent-sdk';
import { cfg } from './config.js';
import { limparFala } from './textos.js';
import { passo, resultado } from './passos.js';

const CLAUDE = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
const chave = (p) => resolve(p).toLowerCase();
const idDe = (p) => createHash('sha256').update(chave(p)).digest('hex').slice(0, 12);
const FORA = [tmpdir(), ...cfg.ignorar].map(chave);
const GENERICAS = /^(landing page.*|site|src|docs|_docs|sessao)$/i;

function nomeDe(p) {
  const b = basename(p);
  return GENERICAS.test(b) ? `${basename(dirname(p))}, ${b}` : b;
}
/** Onde a pasta mora, curto: os três níveis acima dela, sem o disco nem a pasta do usuário. */
function ondeDe(p) {
  const pai = dirname(p);
  if (chave(pai) === chave(homedir())) return 'Pasta do usuário';
  const daCasa = relative(homedir(), pai);
  const partes = (daCasa && !daCasa.startsWith('..') && !parse(daCasa).root ? daCasa : relative(parse(pai).root, pai)).split(sep).filter(Boolean);
  return partes.slice(-3).join(' / ');
}

const tituloDe = (s) => limparFala(s.customTitle || s.summary || s.firstPrompt || '').replace(/\s+/g, ' ').slice(0, 120) || 'Sem título';
/** O Claude Code guarda cada pasta em projects/ com este apelido. */
const apelido = (p) => p.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();

/** Sessões abertas agora no PC (editor, terminal): sessão -> trabalhando, esperando ou aberta. */
export function abertasNoPC() {
  const abertas = new Map();
  let nomes = [];
  try { nomes = readdirSync(join(CLAUDE, 'sessions')).filter((n) => n.endsWith('.json')); } catch { return abertas; }
  for (const n of nomes) {
    try {
      const s = JSON.parse(readFileSync(join(CLAUDE, 'sessions', n), 'utf8'));
      process.kill(s.pid, 0); // só pergunta se o processo existe
      abertas.set(s.sessionId, s.status === 'busy' ? 'trabalhando' : s.status && s.status !== 'idle' ? 'esperando' : 'aberta');
    } catch { /* processo já fechado, ou arquivo pela metade */ }
  }
  return abertas;
}

export async function listarProjetos() {
  const mapa = new Map();
  const por = (pasta) => {
    const k = chave(pasta);
    if (FORA.some((f) => k.startsWith(f))) return null;
    if (!mapa.has(k)) mapa.set(k, { id: idDe(pasta), pasta: resolve(pasta), nome: nomeDe(pasta), onde: ondeDe(resolve(pasta)), usado: 0, sessoes: [] });
    return mapa.get(k);
  };
  const guardar = (p, s) => {
    p.sessoes.push({ sessao: s.sessionId, titulo: tituloDe(s), mexida: s.lastModified });
    p.usado = Math.max(p.usado, s.lastModified);
  };
  const semPasta = new Map();
  for (const s of await listSessions()) {
    if (!s.cwd) { semPasta.set(s.sessionId, s); continue; }
    const p = por(s.cwd);
    if (p) guardar(p, s);
  }
  for (const raiz of cfg.raizes) {
    if (!existsSync(raiz)) continue;
    for (const d of readdirSync(raiz, { withFileTypes: true })) {
      if (d.isDirectory() && !/^[._]|^node_modules$/.test(d.name)) por(join(raiz, d.name));
    }
  }
  // Algumas sessões vêm sem a pasta. O lugar do arquivo em projects/ diz de qual delas é.
  if (semPasta.size) {
    const donos = new Map([...mapa.values()].map((p) => [apelido(p.pasta), p]));
    let dirs = [];
    try { dirs = readdirSync(join(CLAUDE, 'projects')); } catch { /* sem histórico */ }
    for (const d of dirs) {
      const p = donos.get(d.toLowerCase());
      if (!p) continue;
      for (const f of readdirSync(join(CLAUDE, 'projects', d))) {
        const s = f.endsWith('.jsonl') && semPasta.get(f.slice(0, -6));
        if (s) guardar(p, s);
      }
    }
  }
  for (const p of mapa.values()) p.sessoes.sort((a, b) => b.mexida - a.mexida);
  return [...mapa.values()]
    .filter((p) => existsSync(p.pasta) && statSync(p.pasta).isDirectory())
    .sort((a, b) => b.usado - a.usado || a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** Só devolve pasta que está na lista: o celular manda um id, nunca um caminho. */
export async function acharProjeto(id) {
  return (await listarProjetos()).find((p) => p.id === id) || null;
}

/** O título que o Claude deu à sessão, ou o que a pessoa escolheu. Vazio enquanto não houver. */
export async function nomeDaSessao(sessao, pasta) {
  const s = await getSessionInfo(sessao, { dir: pasta }).catch(() => null);
  return s?.customTitle ? tituloDe(s) : '';
}
/** Grava o nome na própria sessão do Claude Code, então ele vale no PC também. */
export const renomear = (sessao, nome, pasta) => renameSession(sessao, nome, { dir: pasta });

/** O fim da conversa salva, no mesmo formato dos itens ao vivo. */
export async function historico(sessao, pasta, limite = 160) {
  const itens = [];
  const acoes = new Map();
  const imagens = new Map();
  const guardar = (fonte) => {
    const id = `h${imagens.size}`;
    imagens.set(id, { tipo: fonte.media_type, dados: Buffer.from(fonte.data, 'base64') });
    return id;
  };
  for (const m of await getSessionMessages(sessao, { dir: pasta })) {
    if (m.parent_tool_use_id) continue;
    const c = m.message?.content;
    const blocos = typeof c === 'string' ? [{ type: 'text', text: c }] : Array.isArray(c) ? c : [];
    const fotos = m.type === 'user' ? blocos.filter((b) => b.type === 'image' && b.source?.type === 'base64').map((b) => guardar(b.source)) : [];
    for (const b of blocos) {
      if (b.type === 'text') {
        const texto = m.type === 'user' ? limparFala(b.text) : String(b.text || '').trim();
        if (texto) itens.push({ tipo: m.type === 'user' ? 'voce' : 'claude', texto, ...(fotos.length ? { imagens: fotos.splice(0) } : {}) });
      } else if (b.type === 'tool_use') {
        const item = { ...passo(b.name, b.input), estado: 'feito' };
        acoes.set(b.id, item);
        itens.push(item);
      } else if (b.type === 'tool_result' && acoes.has(b.tool_use_id)) {
        const item = acoes.get(b.tool_use_id);
        Object.assign(item, resultado(item, b, guardar));
      }
    }
    if (fotos.length) itens.push({ tipo: 'voce', texto: '', imagens: fotos });
  }
  const fim = itens.slice(-limite);
  const usadas = new Set(fim.flatMap((i) => i.imagens || []).slice(-24));
  for (const id of imagens.keys()) if (!usadas.has(id)) imagens.delete(id);
  for (const i of fim) if (i.imagens) i.imagens = i.imagens.filter((x) => usadas.has(x));
  return { itens: fim, imagens };
}
