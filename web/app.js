import { formatar } from './texto.js';

// ── Miudezas ────────────────────────────────────────────────────────────────────────────────
const tela = document.getElementById('tela');
const folha = document.getElementById('folha');
const NOME = document.title; // vem do config.json
const recado = document.getElementById('recado');

function h(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...filhos.flat(Infinity).filter((f) => f != null && f !== false));
  return e;
}

class ErroApi extends Error {
  constructor(status, texto) { super(texto); this.status = status; }
}
async function api(caminho, dados) {
  let r;
  try {
    r = await fetch(caminho, { redirect: 'manual', ...(dados ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) } : { signal: AbortSignal.timeout(20000) }) });
  } catch { throw new ErroApi(0, 'Sem contato com o PC.'); }
  const j = await r.json().catch(() => null);
  if (r.ok && j) return j;
  if (j?.erro) {
    if (r.status === 401 && caminho !== '/api/parear') { esquecer(); telaParear(); }
    throw new ErroApi(r.status, j.erro);
  }
  // Quem respondeu foi a Cloudflare: ou o login venceu, ou o PC está desligado.
  if (r.type === 'opaqueredirect' || r.status === 401 || r.status === 403) { telaLogin(); throw new ErroApi(401, 'O login venceu.'); }
  throw new ErroApi(0, 'Sem contato com o PC.');
}

// ── O que fica no celular: a última lista, onde a pessoa parou e o que ela estava escrevendo ──
const ler = (k) => { try { return JSON.parse(localStorage[k]); } catch { return null; } };
const gravar = (k, v) => { try { localStorage[k] = JSON.stringify(v); } catch { /* sem espaço, segue sem guardar */ } };
let listaGuardada = ler('inicio');
const guardarLista = (d) => { listaGuardada = d; gravar('inicio', d); };
const fotos = new Map(); // conversas já vistas, para voltar na hora
function guardarFoto(f, fresca = false) {
  fotos.delete(f.id);
  fotos.set(f.id, { ...f, fresca });
  if (fotos.size > 6) fotos.delete(fotos.keys().next().value);
}
function esquecer() {
  listaGuardada = null;
  fotos.clear();
  for (const k of Object.keys(localStorage)) if (k !== 'somDesligado') localStorage.removeItem(k);
}

const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const instalado = Boolean(navigator.standalone) || matchMedia('(display-mode: standalone)').matches;
const pelaInternet = window.isSecureContext;

let sumir;
function avisar(texto) {
  recado.textContent = texto;
  recado.classList.add('visivel');
  clearTimeout(sumir);
  sumir = setTimeout(() => recado.classList.remove('visivel'), 3600);
}
const tentar = (f) => async (...a) => { try { return await f(...a); } catch (e) { if (e.status !== 401) avisar(e.message); } };

function quando(t) {
  if (!t) return '';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'agora';
  if (m < 60) return `há ${m} min`;
  if (m < 60 * 24) return `há ${Math.round(m / 60)} h`;
  if (m < 60 * 24 * 7) return `há ${Math.round(m / 1440)} d`;
  return new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

const ICONES = {
  voltar: 'M15 5l-7 7 7 7', enviar: 'M12 19V6M6 12l6-6 6 6', parar: 'M7 7h10v10H7z',
  menu: 'M5 8h14M5 16h14', anexo: 'M12 5v14M5 12h14', fixar: 'M8.5 4h7M9.5 4v6L7 13.5h10L14.5 10V4M12 13.5V20', pasta: 'M3.5 6.5h6l2 2.5h9v10.5h-17z', mais: 'M5.5 12h.01M12 12h.01M18.5 12h.01', seta: 'M9 6l6 6-6 6', fechar: 'M6 6l12 12M18 6L6 18',
};
function icone(nome) {
  const ns = 'http://www.w3.org/2000/svg';
  const s = document.createElementNS(ns, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', ICONES[nome]);
  s.append(p);
  return s;
}
const botaoIcone = (nome, rotulo, onclick, classe = '') => h('button', { className: `Icone ${classe}`, 'aria-label': rotulo, type: 'button', onclick }, icone(nome));

const ESTADOS = { parada: 'Pronto', trabalhando: 'Trabalhando', esperando: 'Esperando você' };

// ── Som e vibração do aviso (só com o app aberto) ────────────────────────────────────────────
let som;
addEventListener('pointerdown', () => { som ||= new (window.AudioContext || window.webkitAudioContext)(); som.resume(); }, { passive: true });
function tocar(forte) {
  navigator.vibrate?.(forte ? [60, 60, 60] : 40);
  if (!som || localStorage.somDesligado) return;
  const g = som.createGain();
  g.connect(som.destination);
  const t = som.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.09, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
  for (const [f, d] of forte ? [[587, 0], [784, 0.12]] : [[523, 0]]) {
    const o = som.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    o.connect(g);
    o.start(t + d);
    o.stop(t + 0.55);
  }
}

// ── Folha que sobe de baixo ─────────────────────────────────────────────────────────────────
function abrirFolha(titulo, ...conteudo) {
  folha.replaceChildren(
    h('button', { className: 'fundo', 'aria-label': 'Fechar', onclick: fecharFolha }),
    h('div', { className: 'Folha', role: 'dialog', 'aria-label': titulo },
      h('header', {}, h('h2', {}, titulo), botaoIcone('fechar', 'Fechar', fecharFolha)), h('div', { className: 'dentro' }, conteudo)),
  );
  folha.hidden = false;
}
function fecharFolha() { folha.hidden = true; folha.replaceChildren(); }
addEventListener('keydown', (e) => e.key === 'Escape' && fecharFolha());

const opcao = (titulo, apoio, onclick, marcada) => h('button', { className: `Opcao${marcada ? ' marcada' : ''}`, type: 'button', onclick },
  h('strong', {}, titulo), apoio && h('small', {}, apoio));

// ── Eventos do PC ───────────────────────────────────────────────────────────────────────────
let fonte = null;
let atual = null; // conversa na tela
let inicio = null;

let jaLigou = false;
function ligar() {
  if (fonte && fonte.readyState !== EventSource.CLOSED) return;
  const f = fonte = new EventSource('/api/eventos');
  f.onopen = () => {
    document.body.classList.remove('sem-contato');
    if (jaLigou) recarregar();
    jaLigou = true;
  };
  f.onerror = () => {
    document.body.classList.add('sem-contato');
    if (f.readyState !== EventSource.CLOSED) return;
    // O navegador desistiu: o PC desligou ou o login venceu. Quem descobre qual dos dois é a api().
    setTimeout(async () => {
      if (fonte !== f || document.visibilityState !== 'visible') return;
      try { await api('/api/vivo'); } catch (e) { if (e.status === 401) return; }
      if (fonte === f) ligar();
    }, 4000);
  };
  f.onmessage = (m) => receber(JSON.parse(m.data));
}
// Ao desbloquear o celular, o que passou enquanto a tela dormia vem numa foto nova.
document.addEventListener('visibilitychange', () => {
  if (!fonte) return;
  if (document.visibilityState === 'visible') {
    if (fonte.readyState === EventSource.CLOSED) ligar(); else recarregar();
    registro?.update().catch(() => {});
  } else if (localStorage.avisos) {
    // Saiu da tela: o PC precisa saber já, para mandar aviso em vez de falar com um app que dorme.
    fonte.close();
    navigator.sendBeacon('/api/saiu', new Blob(['{}'], { type: 'application/json' }));
  }
});
const recarregar = tentar(async () => { if (atual) await atual.atualizar(); else if (inicio) await inicio.atualizar(true); else await rota(); });
// O PC não avisa quando uma sessão do editor começa ou para: a lista confere de tempo em tempo.
setInterval(() => { if (inicio && document.visibilityState === 'visible') inicio.atualizar(); }, 15000);

function receber(ev) {
  if (ev.tipo === 'pedido') tocar(true);
  if (ev.tipo === 'terminou') tocar(false);
  if (atual && ev.conversa === atual.id) return atual.receber(ev);
  if (ev.tipo === 'pedido' || ev.tipo === 'terminou') {
    const t = ev.resumo.titulo;
    avisar(ev.tipo === 'pedido' ? `Esperando você: ${t}` : `Terminou: ${t}`);
  }
  if (inicio && ['estado', 'pedido', 'terminou', 'fechada'].includes(ev.tipo)) inicio.atualizar();
}

// ── Parear ──────────────────────────────────────────────────────────────────────────────────
function nomeDoAparelho() {
  const u = navigator.userAgent;
  return (/iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : 'Navegador') + (instalado ? ', app' : '');
}
const soltarTela = () => { vez++; fecharFolha(); fonte?.close(); fonte = null; atual = inicio = null; };
function telaLogin() {
  soltarTela();
  tela.replaceChildren(h('main', { className: 'Entrar' },
    h('h1', {}, 'Confirme que ', h('em', {}, 'é você')),
    h('p', { className: 'apoio' }, 'O login da Cloudflare venceu. Ele manda um código para o seu e-mail, e você volta para onde estava.'),
    h('a', { className: 'Botao claro', href: '/entrar' }, 'Entrar de novo')));
}
function telaSemContato() {
  tela.replaceChildren(h('main', { className: 'Entrar' }, h('h1', {}, 'Sem contato ', h('em', {}, 'com o PC')),
    h('p', { className: 'apoio' }, 'Veja se o PC está ligado e se o Remoto está aberto nele. Assim que ele responder, eu entro sozinho.'),
    h('button', { className: 'Botao claro', type: 'button', onclick: () => rota() }, 'Tentar agora')));
  const eu = tela.firstChild;
  setTimeout(() => { if (eu.isConnected) rota(); }, 6000);
}
/** O app da tela de início entra sozinho quando o Safari já pareado abriu a vaga. */
async function telaParear(codigo = '') {
  soltarTela();
  if (instalado && pelaInternet && !codigo) {
    try {
      await api('/api/parear', { instalar: true, nome: nomeDoAparelho() });
      return rota();
    } catch (e) { if (e.status === 401) return; }
  }
  const campo = h('input', { className: 'campo codigo', placeholder: 'ABCD 2345', value: codigo, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, maxLength: 9, 'aria-label': 'Código do PC' });
  const parear = tentar(async (e) => {
    e?.preventDefault();
    await api('/api/parear', { codigo: campo.value, nome: nomeDoAparelho() });
    history.replaceState(null, '', '/');
    await rota();
  });
  tela.replaceChildren(h('main', { className: 'Entrar' },
    h('p', { className: 'rotulo' }, h('i', { className: 'ponto' }), NOME),
    h('h1', {}, 'Conecte ao ', h('em', {}, 'seu PC')),
    h('p', { className: 'apoio' }, instalado && iphone ? 'No Safari, abra o Remoto e toque em Instalar na tela de início: este app entra sozinho. Ou gere um código no PC, em localhost:4853.' : 'No PC, abra localhost:4853 e gere um código.'),
    h('form', { onsubmit: parear }, campo, h('button', { className: 'Botao claro' }, 'Conectar'))));
  if (codigo) parear();
}

// ── Início ──────────────────────────────────────────────────────────────────────────────────
const semAcento = (x) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const combina = (texto, q) => { const x = semAcento(texto); return semAcento(q).split(/\s+/).every((w) => x.includes(w)); };
const ativa = (s) => Boolean(s.aqui || s.pc);
const plural = (n) => (n === 1 ? '1 sessão' : `${n} sessões`);

function situacao(s) {
  if (s.aqui) return ({ trabalhando: 'Trabalhando, pelo celular', esperando: 'Esperando você', parada: 'Aberta no celular' })[s.aqui.estado];
  if (s.pc) return ({ trabalhando: 'Trabalhando no PC', esperando: 'Esperando você no PC', aberta: `Aberta no PC, ${quando(s.mexida)}` })[s.pc];
  return quando(s.mexida);
}
const pontoDe = (s) => h('i', { className: `ponto ${s.aqui ? s.aqui.estado : ({ trabalhando: 'trabalhando', esperando: 'esperando', aberta: 'aberta' })[s.pc] || 'salva'}` });

/** A tela da conversa aparece no toque; o conteúdo entra quando chegar. */
async function abrirConversa(projeto, dados, titulo) {
  fecharFolha();
  largar();
  const minha = ++vez;
  esqueleto(titulo, () => rota());
  try {
    const c = await api('/api/conversas', { projeto, ...dados });
    guardarFoto(c, true);
    if (minha === vez) location.hash = `#/c/${c.id}`;
  } catch (e) {
    if (e.status === 401) return;
    avisar(e.message);
    if (minha === vez) rota();
  }
}
function esqueleto(titulo, voltar) {
  tela.replaceChildren(h('div', { className: 'TelaConversa' },
    h('header', { className: 'topo' }, botaoIcone('voltar', 'Voltar', voltar), h('div', { className: 'nome' }, h('strong', {}, titulo || 'Conversa'), h('small', {}, 'Abrindo'))),
    h('main', { className: 'Conversa' }, h('div', { className: 'Mensagens Esqueleto', 'aria-hidden': 'true' }, [70, 92, 54, 84, 40, 76].map(() => h('i'))))));
  scrollTo(0, 0);
}
function abrirSessao(projeto, s) {
  if (s.aqui) { location.hash = `#/c/${s.aqui.id}`; return; }
  // Os dois lados na mesma sessão se atropelam. Mexida há pouco pode ser aba do editor ainda aberta.
  if (!s.pc && Date.now() - s.mexida > 15 * 60000) return abrirConversa(projeto, { sessao: s.sessao }, s.titulo);
  abrirFolha(s.pc ? 'Essa sessão está aberta no PC' : 'Essa sessão foi usada há pouco',
    h('p', { className: 'apoio' }, s.pc ? 'Usar nos dois lugares embaralha o histórico.' : 'Se ela estiver aberta no PC, usar nos dois lugares embaralha o histórico.'),
    opcao('Continuar numa cópia', 'Leva tudo o que já foi dito, e a do PC fica como está', () => abrirConversa(projeto, { sessao: s.sessao, copia: true }, s.titulo)),
    opcao('Continuar a mesma', 'Só se você já fechou ela no PC', () => abrirConversa(projeto, { sessao: s.sessao }, s.titulo)));
}

function renomear(projeto, s, depois) {
  const campo = h('input', { className: 'campo', value: s.titulo, maxLength: 80, 'aria-label': 'Nome da sessão', autocomplete: 'off', enterKeyHint: 'done' });
  abrirFolha('Renomear sessão', h('form', {
    onsubmit: tentar(async (e) => {
      e.preventDefault();
      const { nome } = await api('/api/nome', { projeto, sessao: s.sessao, nome: campo.value });
      fecharFolha();
      depois?.(nome);
    }),
  }, campo, h('p', { className: 'apoio nota' }, 'O nome fica gravado na sessão, no PC.'), h('button', { className: 'Botao claro largo' }, 'Salvar nome')));
  campo.focus();
  campo.select();
}

/** Uma sessão na lista. Com "depois", ganha o botão de renomear. */
const linhaSessao = (projeto, s, { apoio, depois } = {}) => h('div', { className: 'Sessao' },
  h('button', { className: 'Linha', type: 'button', onclick: () => abrirSessao(projeto, s) },
    pontoDe(s), h('div', {}, h('strong', {}, s.titulo), h('small', {}, apoio || situacao(s)))),
  depois && s.sessao && botaoIcone('mais', `Renomear ${s.titulo}`, () => renomear(projeto, s, depois)));

/** Mantém a tela de listas em dia sem redesenhar à toa, para não perder a rolagem nem o toque. */
function manterEmDia(caminho, dados, desenhar) {
  let ultimo = JSON.stringify(dados);
  let pedindo = false;
  const eu = {
    atualizar: async (agora) => {
      if (pedindo) return;
      pedindo = true;
      try {
        if (!agora) await new Promise((r) => { setTimeout(r, 300); });
        if (inicio !== eu) return;
        const novo = await api(caminho);
        if (inicio !== eu || JSON.stringify(novo) === ultimo) return;
        ultimo = JSON.stringify(novo);
        desenhar(novo);
      } catch (e) { if (agora) throw e; /* senão, volta no próximo evento */ } finally { pedindo = false; }
    },
  };
  inicio = eu;
}

const SEMANA = 7 * 86400000;
async function telaInicio(valeu) {
  const guardada = listaGuardada;
  if (!guardada) mostrar(h('main', { className: 'Inicio' }, h('header', { className: 'topo' }), h('h1', {}, 'Suas ', h('em', {}, 'pastas')), h('div', { className: 'Esqueleto', 'aria-hidden': 'true' }, Array.from({ length: 7 }, () => h('i')))));
  let d = guardada || await api('/api/inicio');
  if (!valeu()) return;
  if (!guardada) guardarLista(d);
  const lista = h('div');
  const busca = h('input', { className: 'campo', type: 'search', placeholder: 'Buscar pasta ou sessão', 'aria-label': 'Buscar pasta ou sessão', oninput: listar });

  const cabecaPasta = (p, apoio) => h('a', { className: 'Linha', href: `#/p/${p.id}` },
    icone(p.fixa ? 'fixar' : 'pasta'), h('div', {}, h('strong', {}, p.nome), h('small', {}, apoio)), p.sessoes.length > 0 && h('b', { className: 'conta', 'aria-label': plural(p.sessoes.length) }, p.sessoes.length), icone('seta'));

  // Pasta em uso mostra o que está aberto nela e completa até três com as mais recentes.
  function bloco(p) {
    const abertas = p.sessoes.filter(ativa);
    const recentes = p.fixa || Date.now() - p.usado < SEMANA ? p.sessoes.filter((s) => !ativa(s)).slice(0, Math.max(0, 3 - abertas.length)) : [];
    const mostra = [...abertas, ...recentes];
    const resto = p.sessoes.length - mostra.length;
    return h('section', { className: 'Pasta' }, cabecaPasta(p, p.onde),
      mostra.length > 0 && h('div', { className: 'dentroDaPasta' }, mostra.map((s) => linhaSessao(p.id, s)),
        resto > 0 && h('a', { className: 'resto', href: `#/p/${p.id}` }, resto === 1 ? 'Mais 1 sessão salva' : `Mais ${resto} sessões salvas`)));
  }

  function listar() {
    const q = busca.value.trim();
    if (q) {
      const pastas = d.pastas.filter((p) => combina(p.nome, q));
      const sessoes = d.pastas.flatMap((p) => p.sessoes.map((s) => ({ p, s }))).filter(({ p, s }) => combina(`${s.titulo} ${p.nome}`, q) && !combina(p.nome, q)).sort((x, y) => y.s.mexida - x.s.mexida);
      return lista.replaceChildren(...[
        pastas.length > 0 && h('section', {}, h('h2', {}, 'Pastas'), pastas.map((p) => cabecaPasta(p, p.onde))),
        sessoes.length > 0 && h('section', {}, h('h2', {}, 'Sessões'), sessoes.slice(0, 60).map(({ p, s }) => linhaSessao(p.id, s, { apoio: `${p.nome}, ${situacao(s).replace(/^\p{L}/u, (x) => x.toLowerCase())}` }))),
        !pastas.length && !sessoes.length && h('p', { className: 'vazio' }, 'Nenhuma pasta ou sessão com esse nome.'),
      ].filter(Boolean));
    }
    const ordem = (p) => (p.fixa ? 2 : 0) + (p.sessoes.some(ativa) ? 1 : 0);
    const usadas = d.pastas.filter((p) => p.sessoes.length || p.fixa).sort((x, y) => ordem(y) - ordem(x) || y.usado - x.usado);
    const novas = d.pastas.filter((p) => !p.sessoes.length && !p.fixa);
    const emUso = usadas.filter((p) => ordem(p) || Date.now() - p.usado < SEMANA);
    const antigas = usadas.filter((p) => !emUso.includes(p));
    if (!d.pastas.length) return lista.replaceChildren(h('p', { className: 'vazio' }, 'Nenhuma pasta ainda. No PC, ponha as suas em "raizes", no config.json, e abra o Remoto de novo.'));
    lista.replaceChildren(...[
      emUso.map(bloco),
      antigas.length > 0 && h('section', {}, h('h2', {}, 'Mais antigas'), antigas.map((p) => cabecaPasta(p, `${p.onde}, ${quando(p.usado)}`))),
      novas.length > 0 && h('section', {}, h('h2', {}, 'Sem sessão ainda'), novas.map((p) => cabecaPasta(p, p.onde))),
    ].flat().filter(Boolean));
  }
  listar();
  const convite = h('div', { className: 'Convite' });
  const convidar = () => convite.replaceChildren(...[
    podeInstalar() ? opcao('Instalar na tela de início', 'Abre como app e chama com a tela bloqueada', instalar)
      : d.avisos?.chave && podeAvisar() && Notification.permission === 'default' && opcao('Ligar os avisos', 'Chama com a tela bloqueada quando o Claude termina ou precisa de você', tentar(async () => { await ligarAvisos(d); convidar(); })),
  ].filter(Boolean));
  convidar();
  mostrar(h('main', { className: 'Inicio' },
    h('header', { className: 'topo' }, h('p', { className: 'rotulo' }, h('i', { className: 'ponto contato' }), d.pc, h('span', { className: 'semContato' }, 'sem contato')), botaoIcone('menu', 'Menu', () => menu(d))),
    h('h1', {}, 'Suas ', h('em', {}, 'pastas')), convite, busca, lista));
  manterEmDia('/api/inicio', d, (novo) => { d = novo; guardarLista(d); listar(); convidar(); });
  if (guardada) await inicio.atualizar(true);
  if (valeu()) renovarAvisos(d);
}

// ── Instalar e avisar com a tela bloqueada ──────────────────────────────────────────────────
let registro = null;
if ('serviceWorker' in navigator) {
  const tinha = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register('/sw.js').then((r) => { registro = r; }).catch(() => {});
  navigator.serviceWorker.onmessage = (e) => { if (e.data?.caminho) location.hash = e.data.caminho.slice(1); };
  // Versão nova das telas: entra já, ou quando a pessoa parar de escrever.
  navigator.serviceWorker.oncontrollerchange = () => {
    if (!tinha) return;
    const trocar = () => { if (!document.activeElement?.matches('input, textarea') && !document.querySelector('.Anexos img, #folha .campo')) location.reload(); else setTimeout(trocar, 3000); };
    trocar();
  };
}
const podeInstalar = () => iphone && !instalado && pelaInternet;
const podeAvisar = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const instalar = tentar(async () => {
  await api('/api/instalar', {});
  abrirFolha('Instalar na tela de início', h('ol', { className: 'Passos' },
    h('li', {}, 'Toque em Compartilhar, na barra do Safari. Se não aparecer, ele está nos três pontinhos.'),
    h('li', {}, 'Escolha Adicionar à Tela de Início.'),
    h('li', {}, 'Abra pelo ícone novo. Se pedir o e-mail, confirme: ele já entra conectado ao PC.')),
  h('p', { className: 'apoio nota' }, 'A entrada sem código vale uma vez, pelos próximos 30 minutos.'));
});

async function ligarAvisos(d) {
  // O pedido de permissão precisa ser a primeira coisa depois do toque.
  if (await Notification.requestPermission() !== 'granted') throw new Error('O celular bloqueou os avisos. Libere nas notificações, nos ajustes do celular.');
  const r = await navigator.serviceWorker.ready;
  await (await r.pushManager.getSubscription())?.unsubscribe();
  const chave = Uint8Array.from(atob(d.avisos.chave.replace(/-/g, '+').replace(/_/g, '/')), (x) => x.charCodeAt(0));
  const assinatura = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chave });
  await api('/api/avisos', { assinatura: assinatura.toJSON() });
  localStorage.avisos = '1';
  d.avisos.ligado = true;
  avisar('Avisos ligados.');
}
async function desligarAvisos(d) {
  await api('/api/avisos', {});
  delete localStorage.avisos;
  d.avisos.ligado = false;
  await (await registro?.pushManager.getSubscription())?.unsubscribe();
}
/** O PC perdeu o endereço deste celular, mas a permissão continua: manda de novo. */
async function renovarAvisos(d) {
  if (!localStorage.avisos || !d.avisos?.chave || d.avisos.ligado || !podeAvisar() || Notification.permission !== 'granted') return;
  try {
    const assinatura = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (assinatura) await api('/api/avisos', { assinatura: assinatura.toJSON() });
  } catch { /* tenta de novo na próxima abertura */ }
}

function menu(d) {
  const somLigado = !localStorage.somDesligado;
  const comAvisos = d.avisos?.chave && podeAvisar();
  const avisosLigados = Boolean(comAvisos && d.avisos.ligado && localStorage.avisos);
  abrirFolha(NOME,
    podeInstalar() && opcao('Instalar na tela de início', 'Abre como app e chama com a tela bloqueada', instalar),
    comAvisos && opcao(avisosLigados ? 'Avisos ligados' : 'Avisos desligados', 'Chama com a tela bloqueada quando o Claude termina ou precisa de você', tentar(async () => { await (avisosLigados ? desligarAvisos(d) : ligarAvisos(d)); menu(d); })),
    avisosLigados && opcao('Testar o aviso', 'Toque e bloqueie a tela: ele chega em 5 segundos', tentar(async () => { await api('/api/avisos/teste', {}); avisar('Bloqueie a tela agora.'); })),
    opcao(somLigado ? 'Som ligado' : 'Som desligado', 'Avisa quando o Claude termina ou pede aprovação, com o app aberto', () => {
      if (somLigado) localStorage.somDesligado = '1'; else delete localStorage.somDesligado;
      menu(d);
    }),
    opcao('Desconectar este celular', 'Para voltar, será preciso outro código do PC', tentar(async () => { await api('/api/sair', {}); (await registro?.pushManager?.getSubscription())?.unsubscribe(); esquecer(); telaParear(); })),
    opcao('Desligar o acesso', 'Encerra tudo no PC. Só dá para ligar de novo no próprio PC', () => abrirFolha('Desligar o acesso?',
      h('p', { className: 'apoio' }, 'As conversas abertas pelo celular param agora. Para voltar, abra o Ligar Remoto no PC.'),
      h('button', {
        className: 'Botao perigo largo', onclick: tentar(async () => {
          await api('/api/desligar', {});
          fecharFolha(); fonte?.close();
          tela.replaceChildren(h('main', { className: 'Entrar' }, h('h1', {}, 'Acesso ', h('em', {}, 'desligado')), h('p', { className: 'apoio' }, 'Ligue de novo no PC, pelo Ligar Remoto.')));
        }),
      }, 'Desligar agora'))),
    h('p', { className: 'versao' }, `Versão ${d.versao}`));
}

// ── Compositor ──────────────────────────────────────────────────────────────────────────────
function compositor(placeholder, enviar, parar, extra) {
  const chave = `rascunho:${location.hash}`;
  const rascunho = (t) => { if (t) gravar(chave, t); else localStorage.removeItem(chave); };
  const campo = h('textarea', { className: 'campo', rows: 1, placeholder, value: ler(chave) || '', 'aria-label': placeholder, oninput: () => { crescer(); rascunho(campo.value); }, onpaste: (e) => {
    const imagens = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/'));
    if (imagens.length) { e.preventDefault(); anexar(imagens); }
  } });
  let anexos = [];
  const fila = h('div', { className: 'Anexos', hidden: true });
  const arquivo = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: () => { anexar([...arquivo.files]); arquivo.value = ''; } });
  function desenharAnexos() {
    fila.hidden = !anexos.length;
    fila.replaceChildren(...anexos.map((a, i) => h('button', { type: 'button', 'aria-label': `Tirar imagem ${i + 1}`, onclick: () => { anexos.splice(i, 1); desenharAnexos(); } }, h('img', { src: a, alt: '' }), icone('fechar'))));
  }
  const anexar = tentar(async (arquivos) => {
    for (const a of arquivos) {
      if (anexos.length >= 6) return avisar('Vão até 6 imagens por mensagem.');
      anexos.push(await reduzir(a));
      desenharAnexos();
    }
  });
  const b = botaoIcone('enviar', 'Enviar', null, 'enviar');
  b.type = 'submit';
  const p = parar && botaoIcone('parar', 'Parar', parar, 'parar');
  function crescer() { campo.style.height = 'auto'; campo.style.height = `${Math.min(campo.scrollHeight + 2, 160)}px`; }
  let indo = false;
  const form = h('form', {
    className: 'Compositor', onsubmit: async (e) => {
      e.preventDefault();
      const texto = campo.value.trim();
      if ((!texto && !anexos.length) || indo) return;
      indo = true;
      form.classList.add('indo');
      campo.value = ''; crescer();
      try {
        await enviar(texto, anexos.map((a) => a.slice(a.indexOf(',') + 1)));
        rascunho(campo.value);
        anexos = []; desenharAnexos();
      } catch (er) { campo.value = texto; crescer(); if (er.status !== 401) avisar(er.message); } finally { indo = false; form.classList.remove('indo'); }
    },
  }, fila, campo, arquivo, h('div', { className: 'barra' }, botaoIcone('anexo', 'Mandar foto ou print', () => arquivo.click(), 'anexo'), extra || h('span'), p, b));
  if (campo.value) requestAnimationFrame(crescer);
  return form;
}

/** Foto do celular tem vários MB: vai com até 2000 px no lado maior, que é o que o Claude aproveita. */
async function reduzir(arquivo) {
  const url = await new Promise((ok, erro) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = () => erro(new Error('Não consegui ler essa imagem.')); l.readAsDataURL(arquivo); });
  const img = new Image();
  img.src = url;
  try { await img.decode(); } catch { throw new Error('Não consegui abrir essa imagem.'); }
  const escala = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = h('canvas', { width: Math.round(img.naturalWidth * escala), height: Math.round(img.naturalHeight * escala) });
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.86);
}

// ── Projeto ─────────────────────────────────────────────────────────────────────────────────
function periodo(t) {
  const hoje = new Date().setHours(0, 0, 0, 0);
  if (t >= hoje) return 'Hoje';
  if (t >= hoje - 86400000) return 'Ontem';
  if (t >= hoje - 6 * 86400000) return 'Últimos 7 dias';
  const d = new Date(t);
  const mes = d.toLocaleDateString('pt-BR', { month: 'long' });
  return `${mes[0].toUpperCase()}${mes.slice(1)}${d.getFullYear() === new Date().getFullYear() ? '' : ` de ${d.getFullYear()}`}`;
}

async function telaProjeto(id, valeu) {
  const guardado = listaGuardada?.pastas.find((x) => x.id === id);
  let p = guardado || await api(`/api/projetos/${id}`);
  if (!valeu()) return;
  const alfinete = botaoIcone('fixar', 'Fixar no início', tentar(async () => {
    p.fixa = !p.fixa;
    marcar();
    try { await api('/api/fixar', { projeto: id, fixa: p.fixa }); } catch (e) { p.fixa = !p.fixa; marcar(); throw e; }
    if (guardado) { guardado.fixa = p.fixa; guardarLista(listaGuardada); }
    avisar(p.fixa ? 'Fixada no começo da lista.' : 'Saiu das fixadas.');
  }), 'alfinete');
  const marcar = () => alfinete.setAttribute('aria-pressed', String(Boolean(p.fixa)));
  marcar();
  const lista = h('div');
  const busca = h('input', { className: 'campo', type: 'search', placeholder: 'Buscar nesta pasta', 'aria-label': 'Buscar nesta pasta', oninput: listar });
  function listar() {
    const q = busca.value.trim();
    const achadas = p.sessoes.filter((s) => combina(s.titulo, q));
    const grupos = new Map();
    for (const s of [...achadas.filter(ativa), ...achadas.filter((x) => !ativa(x))]) {
      const g = ativa(s) ? 'Abertas agora' : periodo(s.mexida);
      grupos.set(g, [...(grupos.get(g) || []), s]);
    }
    lista.replaceChildren(...[...grupos].map(([g, ss]) => h('section', {}, h('h2', {}, g),
      ss.map((s) => linhaSessao(id, s, { depois: (nome) => { s.titulo = nome; listar(); } })))));
    if (!achadas.length && p.sessoes.length) lista.append(h('p', { className: 'vazio' }, 'Nenhuma sessão com esse nome.'));
  }
  listar();
  mostrar(h('main', { className: 'Projeto' },
    h('header', { className: 'topo' }, botaoIcone('voltar', 'Voltar para as pastas', () => { location.hash = '#/'; }), h('p', { className: 'caminho' }, p.onde), alfinete),
    h('h1', {}, p.nome),
    opcao('Onde este projeto parou?', 'Resume o estado e o próximo passo', () => abrirConversa(id, { texto: 'Onde este projeto parou? Leia o estado em .ai/ (ou o que houver) e me diga em poucas linhas o que está feito, o que falta e o próximo passo. Não altere nada.' }, 'Onde este projeto parou?')),
    p.sessoes.length > 8 && busca, lista),
  h('footer', { className: 'rodape' }, compositor('Sessão nova nesta pasta', async (texto, fotos) => {
    const c = await api('/api/conversas', { projeto: id, texto, fotos });
    guardarFoto(c, true);
    location.hash = `#/c/${c.id}`;
  })));
  manterEmDia(`/api/projetos/${id}`, p, (novo) => { p = novo; marcar(); listar(); });
  if (guardado) await inicio.atualizar(true);
}

// ── Conversa ────────────────────────────────────────────────────────────────────────────────
const MODOS = {
  default: ['Perguntar', 'Pede aprovação para o que ainda não está liberado'],
  acceptEdits: ['Aceitar edições', 'Edita arquivos do projeto sem perguntar'],
  plan: ['Só planejar', 'Lê e propõe, sem alterar nada'],
  auto: ['Automático', 'O Claude decide o que é seguro'],
};

async function telaConversa(id, valeu) {
  const guardada = fotos.get(id);
  if (!guardada) esqueleto('', () => { location.hash = '#/'; });
  const foto = guardada || await api(`/api/conversas/${id}`);
  if (!valeu()) return;
  gravar('onde', { ...ler('onde'), pasta: foto.projeto.id });
  let c;
  let n;
  const nos = new Map();
  let relogio = null;
  let inicioTrabalho = 0;
  let fase = '';
  const mensagens = h('div', { className: 'Mensagens' });
  const alteracoes = h('div', { className: 'Mensagens Alteracoes' });
  const telas = h('div', { className: 'Mensagens Telas' });
  const pedidos = h('div', { className: 'Pedidos' });
  const estado = h('small');
  const titulo = h('strong');
  const bModo = h('button', { className: 'modo', type: 'button', onclick: escolherModo });
  const andamento = h('p', { className: 'Andamento', hidden: true });
  const principal = h('main', { className: 'Conversa' });

  // ── Abas: a conversa, os arquivos que mudaram e as imagens que ele abriu
  const abas = {};
  let aba = 'conversa';
  const barraAbas = h('nav', { className: 'Abas' }, [['conversa', 'Conversa'], ['alteracoes', 'Alterações'], ['telas', 'Telas']].map(([k, nome]) => {
    abas[k] = { conta: h('b', { hidden: true }) };
    abas[k].botao = h('button', { type: 'button', onclick: () => abrirAba(k) }, nome, abas[k].conta);
    return abas[k].botao;
  }));
  const rolagem = {};
  function abrirAba(k) {
    rolagem[aba] = embaixo() ? null : principal.scrollTop;
    aba = k;
    for (const [n, a] of Object.entries(abas)) { a.botao.classList.toggle('ativa', n === k); a.botao.setAttribute('aria-current', n === k ? 'page' : 'false'); }
    if (k !== 'conversa') desenharAbas();
    principal.replaceChildren({ conversa: mensagens, alteracoes, telas }[k]);
    if (k === 'conversa' && rolagem[k] == null) descer(); else principal.scrollTop = rolagem[k] || 0;
  }
  function contar() {
    const itens = [...nos.values()].map((r) => r.item);
    const n = { alteracoes: new Set(itens.filter((x) => x.diff && x.estado !== 'erro').map((x) => x.arquivo)).size, telas: itens.reduce((q, x) => q + (x.tipo === 'acao' ? x.imagens?.length || 0 : 0), 0) };
    for (const k of ['alteracoes', 'telas']) { abas[k].conta.textContent = n[k]; abas[k].conta.hidden = !n[k]; }
  }
  function desenharAbas() {
    const itens = [...nos.values()].map((r) => r.item);
    const arquivos = new Map();
    for (const x of itens) if (x.diff && x.estado !== 'erro') arquivos.set(x.arquivo, [...(arquivos.get(x.arquivo) || []), x]);
    alteracoes.replaceChildren(...(arquivos.size ? [...arquivos.values()].reverse().map((xs) => h('section', { className: 'Arquivo' },
      h('header', {}, h('strong', {}, xs[0].texto), saldo(xs.reduce((q, x) => q + x.mais, 0), xs.reduce((q, x) => q + x.menos, 0))),
      h('small', {}, xs[0].arquivo), xs.map((x) => caixaDiff(x, 400)))) : [h('p', { className: 'vazio' }, 'Nenhum arquivo alterado nesta conversa.')]));
    const vistas = itens.filter((x) => x.tipo === 'acao').flatMap((x) => (x.imagens || []).map((img) => [x, img])).reverse();
    telas.replaceChildren(...(vistas.length ? vistas.map(([x, img]) => h('figure', {}, foto_(img, x.texto), h('figcaption', {}, x.texto))) : [h('p', { className: 'vazio' }, 'As imagens que ele abrir ou capturar aparecem aqui.')]));
  }

  const embaixo = () => principal.scrollHeight - principal.scrollTop - principal.clientHeight < 140;
  const descer = () => { principal.scrollTop = principal.scrollHeight; };
  const mexer = (f) => { const e = aba === 'conversa' && embaixo(); f(); if (e) descer(); };

  function andar() {
    const s = Math.max(0, Math.floor((Date.now() - inicioTrabalho) / 1000));
    andamento.replaceChildren(h('i', { className: 'marca' }), `${c.estado === 'esperando' ? 'Esperando você' : fase || 'Trabalhando'}`, h('span', {}, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`));
  }
  function cabecalho(r) {
    Object.assign(c, r);
    titulo.textContent = c.titulo;
    estado.replaceChildren(h('i', { className: `ponto ${c.estado}` }), c.projeto.nome);
    bModo.textContent = MODOS[c.modo][0];
    const ocupado = c.estado !== 'parada';
    form.classList.toggle('ocupado', ocupado);
    andamento.hidden = !ocupado;
    clearInterval(relogio);
    if (ocupado) {
      inicioTrabalho = Date.now() - (c.ha || 0);
      andar();
      relogio = setInterval(() => (andamento.isConnected ? andar() : clearInterval(relogio)), 1000);
    }
  }

  // ── Passos do trabalho, na linha do tempo
  const saldo = (mais, menos) => h('span', { className: 'saldo' }, mais > 0 && h('ins', {}, `+${mais}`), menos > 0 && h('del', {}, `-${menos}`));
  const foto_ = (img, nome) => h('button', { className: 'foto', type: 'button', 'aria-label': `Ampliar ${nome}`, onclick: () => abrirFolha(nome || 'Imagem', h('img', { src: `/api/conversas/${id}/imagem/${img}`, alt: nome || '' })) },
    h('img', { src: `/api/conversas/${id}/imagem/${img}`, alt: nome || '', loading: 'lazy', onload: () => { if (aba === 'conversa' && principal.scrollHeight - principal.scrollTop - principal.clientHeight < 900 && c.estado !== 'parada') descer(); } }));
  const NOME_SINAL = { '+': 'mais', '-': 'menos', ' ': '' };
  function caixaDiff(x, maximo) {
    const linhas = (q) => x.diff.slice(0, q).map(([s, l]) => h('span', { className: NOME_SINAL[s] }, h('i', {}, s), l || ' '));
    const sobra = x.diff.length + (x.resto || 0) - maximo;
    return h('button', { className: 'Caixa diff', type: 'button', onclick: () => abrirFolha(x.texto, h('small', {}, x.arquivo), h('div', { className: 'Caixa diff solta' }, linhas(999)), x.resto && h('p', { className: 'apoio' }, `Mais ${x.resto} linhas no arquivo.`)) },
      linhas(maximo), sobra > 0 && h('em', {}, `Mais ${sobra} linhas`));
  }
  function caixaTerminal(x) {
    const abrir = () => abrirFolha(x.texto || x.nome, x.comando && h('pre', { className: 'comando' }, x.comando), x.saida && h('pre', {}, x.saida));
    return h('button', { className: 'Caixa', type: 'button', onclick: abrir },
      x.comando && h('code', { className: 'comando' }, x.comando), x.saida && h('code', { className: 'saida' }, x.saida));
  }
  function desenharPasso(no, x) {
    no.className = `Passo ${x.estado || 'feito'}`;
    no.replaceChildren(...[
      h('p', {}, h('strong', {}, x.nome || 'Ação'), ' ', h('span', {}, x.texto), x.diff && saldo(x.mais, x.menos), x.nota && h('small', {}, x.nota)),
      x.diff && x.diff.length > 0 && caixaDiff(x, 12),
      x.tarefas && h('ul', { className: 'Tarefas' }, x.tarefas.map(([st, tx]) => h('li', { className: st }, h('i'), tx))),
      (x.comando || x.saida) && caixaTerminal(x),
      ...(x.imagens || []).map((img) => foto_(img, x.texto)),
    ].filter(Boolean));
  }

  function item(i) {
    const existente = nos.get(i.id);
    if (existente) {
      Object.assign(existente.item, i);
      if (i.tipo === 'acao') desenharPasso(existente.no, existente.item);
      else {
        existente.no.replaceChildren(formatar(i.texto));
        existente.no.classList.toggle('aoVivo', Boolean(i.aoVivo));
      }
    } else {
      const reg = { item: { ...i } };
      nos.set(i.id, reg);
      reg.no = h('div', { className: `Fala ${i.tipo}${i.aoVivo ? ' aoVivo' : ''}` });
      if (i.tipo === 'acao') desenharPasso(reg.no, reg.item);
      else if (i.tipo === 'voce') reg.no.append(i.texto, ...(i.imagens || []).map((img) => foto_(img, 'Imagem enviada')));
      else reg.no.append(formatar(i.texto));
      mensagens.append(reg.no);
    }
    if (i.tipo === 'acao' && !montando) { contar(); if (aba !== 'conversa') desenharAbas(); }
  }
  let montando = false;

  const responder = (p, dados) => tentar(async () => { await api(`/api/conversas/${id}/resposta`, { pedido: p.id, ...dados }); });

  function pedido(p) {
    if (p.tipo === 'pergunta') return pergunta(p);
    const nao = () => {
      const porque = h('textarea', { className: 'campo', rows: 2, placeholder: 'O que ele deve fazer no lugar? (opcional)' });
      abrirFolha('Não autorizar', porque, h('button', { className: 'Botao perigo largo', onclick: async () => { await responder(p, { resposta: 'nao', texto: porque.value })(); fecharFolha(); } }, 'Não autorizar'));
    };
    return h('section', { className: `Pedido${p.motivo ? ' risco' : ''}`, 'data-id': p.id },
      h('p', { className: 'rotulo' }, h('i', { className: 'ponto esperando' }), p.motivo || 'Posso fazer isto?'),
      h('h2', {}, p.titulo),
      p.detalhe && h('pre', { tabIndex: 0 }, p.detalhe),
      h('div', { className: 'botoes' },
        h('button', { className: 'Botao', type: 'button', onclick: nao }, 'Não'),
        h('button', { className: 'Botao claro', type: 'button', onclick: responder(p, { resposta: 'sim' }) }, 'Permitir')),
      p.podeSempre && h('button', { className: 'texto', type: 'button', onclick: responder(p, { resposta: 'sempre' }) }, 'Permitir sempre nesta conversa'));
  }

  function pergunta(p) {
    const escolhas = p.perguntas.map(() => new Set());
    const livres = p.perguntas.map(() => h('input', { className: 'campo', placeholder: 'Ou escreva outra resposta', oninput: conferir }));
    const enviar = h('button', {
      className: 'Botao claro largo', type: 'button', disabled: true, onclick: () => {
        const respostas = {};
        p.perguntas.forEach((q, i) => { respostas[q.question] = livres[i].value.trim() || [...escolhas[i]].join(', '); });
        responder(p, { resposta: 'sim', respostas })();
      },
    }, 'Responder');
    function conferir() { enviar.disabled = !p.perguntas.every((_, i) => livres[i].value.trim() || escolhas[i].size); }
    return h('section', { className: 'Pedido', 'data-id': p.id },
      h('p', { className: 'rotulo' }, h('i', { className: 'ponto esperando' }), 'Pergunta para você'),
      h('div', { className: 'perguntas' }, p.perguntas.map((q, i) => h('fieldset', {}, h('legend', {}, q.question),
        q.options.map((o) => {
          const b = opcao(o.label, o.description, () => {
            const tinha = escolhas[i].has(o.label);
            if (!q.multiSelect) { escolhas[i].clear(); b.parentNode.querySelectorAll('.marcada').forEach((x) => x.classList.remove('marcada')); }
            escolhas[i][tinha ? 'delete' : 'add'](o.label);
            b.classList.toggle('marcada', !tinha);
            conferir();
          });
          return b;
        }), livres[i]))),
      enviar, h('button', { className: 'texto', type: 'button', onclick: responder(p, { resposta: 'nao' }) }, 'Pular'));
  }

  function escolherModo() {
    abrirFolha('Como ele trabalha',
      Object.entries(MODOS).map(([k, [nome, apoio]]) => opcao(nome, apoio, tentar(async () => { await api(`/api/conversas/${id}/modo`, { modo: k }); fecharFolha(); }), k === c.modo)),
      h('p', { className: 'apoio nota' }, 'Em qualquer modo, a trava pergunta antes de apagar, publicar, gastar crédito ou mexer em senha.'),
      h('button', { className: 'Botao largo', type: 'button', onclick: tentar(async () => { await api(`/api/conversas/${id}/fechar`, {}); fecharFolha(); location.hash = `#/p/${c.projeto.id}`; }) }, 'Encerrar esta conversa'));
  }

  const form = compositor('Escreva para o Claude', (texto, fotos) => { if (aba !== 'conversa') abrirAba('conversa'); descer(); return api(`/api/conversas/${id}/mensagem`, { texto, fotos }); }, tentar(() => api(`/api/conversas/${id}/parar`, {})), bModo);

  function repor(f) {
    c = f;
    n = f.n;
    nos.clear();
    mensagens.replaceChildren();
    montando = true;
    if (f.itens.length) f.itens.forEach(item); else mensagens.append(h('p', { className: 'vazio' }, 'Conversa pronta para continuar.'));
    montando = false;
    contar();
    pedidos.replaceChildren(...f.pedidos.map(pedido));
    cabecalho({});
    if (aba === 'conversa') descer(); else desenharAbas();
  }

  tela.replaceChildren(h('div', { className: 'TelaConversa' },
    h('header', { className: 'topo' }, botaoIcone('voltar', 'Voltar para a pasta', () => { location.hash = `#/p/${c.projeto.id}`; }), h('div', { className: 'nome' }, titulo, estado),
      botaoIcone('mais', 'Renomear sessão', () => (c.sessao ? renomear(c.projeto.id, c, (nome) => cabecalho({ titulo: nome })) : avisar('Espere a primeira resposta para renomear.')))), barraAbas,
    principal, h('footer', { className: 'rodape' }, andamento, pedidos, form)));
  repor(foto);
  abrirAba('conversa');
  scrollTo(0, 0);

  const eu = atual = {
    id,
    foto: () => ({ ...c, n, itens: [...nos.values()].map((r) => r.item) }),
    async atualizar() {
      const f = await api(`/api/conversas/${id}`);
      if (atual !== eu) return;
      if (f.n === n) cabecalho({ ha: f.ha }); else repor(f); // nada mudou: não mexe na rolagem
    },
    receber(ev) {
      if (ev.tipo === 'fechada') { location.hash = `#/p/${c.projeto.id}`; return; }
      if (ev.n <= n) return;
      if (ev.n !== n + 1) return void recarregar(); // perdeu algum: pede a foto
      n = ev.n;
      mexer(() => {
        if (ev.resumo) cabecalho(ev.resumo);
        if (ev.tipo === 'item') { mensagens.querySelector('.vazio')?.remove(); item(ev.item); }
        if (ev.tipo === 'fase') { fase = ev.fase; if (c.estado === 'trabalhando') andar(); }
        if (ev.tipo === 'pedaco') {
          const r = nos.get(ev.item);
          if (r) { r.item.texto += ev.texto; r.no.replaceChildren(formatar(r.item.texto)); }
        }
        if (ev.tipo === 'pedido') { document.activeElement?.blur(); c.pedidos.push(ev.pedido); pedidos.append(pedido(ev.pedido)); }
        if (ev.tipo === 'pedido-fim') c.pedidos = c.pedidos.filter((x) => x.id !== ev.pedido);
        if (ev.tipo === 'pedido-fim') pedidos.querySelector(`[data-id="${ev.pedido}"]`)?.remove();
      });
    },
  };
  if (guardada && !guardada.fresca) await atual.atualizar();
}

// ── Rotas ───────────────────────────────────────────────────────────────────────────────────
let vez = 0; // cada tela aberta ganha a vez; resposta atrasada de outra é ignorada
const rolagens = new Map();
let listaNaTela = null;
history.scrollRestoration = 'manual';
/** Põe uma tela de lista no lugar, na altura em que ela estava. */
function mostrar(...nos) {
  tela.replaceChildren(...nos);
  listaNaTela = location.hash || '#/';
  scrollTo(0, rolagens.get(listaNaTela) || 0);
}
/** Antes de sair de uma tela, guarda o que faz ela voltar igual. */
function largar() {
  if (listaNaTela) rolagens.set(listaNaTela, scrollY);
  if (atual) guardarFoto(atual.foto());
  listaNaTela = inicio = atual = null;
}

const rota = tentar(async () => {
  fecharFolha();
  largar();
  const minha = ++vez;
  const valeu = () => minha === vez;
  const parear = location.hash.match(/^#parear=(\w+)/);
  if (parear) { history.replaceState(null, '', '/'); return telaParear(parear[1]); }
  const [, tipo, id] = location.hash.split('/');
  gravar('onde', { ...ler('onde'), hash: location.hash, t: Date.now() });
  try {
    if (tipo === 'c') await telaConversa(id, valeu);
    else if (tipo === 'p') await telaProjeto(id, valeu);
    else await telaInicio(valeu);
    if (valeu()) ligar();
  } catch (e) {
    if (!valeu()) return;
    if (e.status === 404 && tipo) {
      fotos.delete(id);
      const pasta = tipo === 'c' && ler('onde')?.pasta;
      location.replace(pasta ? `#/p/${pasta}` : '#/');
      return;
    }
    if (e.status === 0) {
      // Com a tela guardada já desenhada, ela fica; só o ponto do PC avisa.
      if (!inicio && !atual) return telaSemContato();
      document.body.classList.add('sem-contato');
      ligar();
    }
    throw e;
  }
});
addEventListener('hashchange', rota);
addEventListener('touchstart', () => {}, { passive: true }); // sem isto o iPhone não mostra o toque nas linhas

// Abriu pelo ícone: volta para onde parou, se foi hoje.
const onde = ler('onde');
if (!location.hash && onde?.hash?.length > 2 && Date.now() - onde.t < 12 * 3600_000) history.replaceState(null, '', onde.hash);

// No iPhone o teclado cobre a página: a altura segue a parte visível.
const vv = window.visualViewport;
const altura = () => document.documentElement.style.setProperty('--alto', `${vv.height}px`);
vv?.addEventListener('resize', altura);
if (vv) altura();

rota();
