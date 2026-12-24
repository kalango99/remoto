// Uma conversa viva: um claude.exe do SDK, com os pedidos de aprovação indo para o celular.
import { randomBytes } from 'node:crypto';
import { query as consultar } from '@anthropic-ai/claude-agent-sdk';
import { cfg, chaveApi, MODOS, VERSAO } from './config.js';
import { risco } from './risco.js';
import { pedido as descrever } from './textos.js';
import { passo, resultado } from './passos.js';
import { nomeDaSessao } from './projetos.js';

const novoId = () => randomBytes(6).toString('hex');
const MAX_ITENS = 400;
const MAX_IMAGENS = 24;

const INSTRUCOES = `
Esta conversa acontece pelo ${cfg.nome}: a pessoa acompanha pelo celular, longe do PC. O app já mostra ao vivo cada
comando, a saída, a diferença dos arquivos e as imagens que você abre.
- Trabalhe sem narrar. Não anuncie o que vai fazer nem descreva passo que ela já viu na tela.
- Termine com uma ou duas frases: o que ficou pronto e, se houver, o que falhou ou depende dela. Sem lista nem relatório.
- Se ela pedir explicação, plano ou opinião, aí sim responda por extenso, no tamanho que a pergunta pede.
- Mudou algo visual? Tire um print e abra a imagem com Read, para ela ver o resultado na tela dela.
- Escreva em português a descrição de cada comando (campo description): é o que aparece na tela e no pedido de aprovação.
- Se uma ação for negada, não tente por outro caminho; diga em uma frase o que ficou sem fazer.
`.trim();

/** O ambiente do claude.exe: sem o que vazaria de outra sessão do Claude Code, e com a chave do Remoto. */
export function ambiente(base = process.env) {
  const env = {};
  for (const [k, v] of Object.entries(base)) {
    if (/^(CLAUDECODE|CLAUDE_CODE_|CLAUDE_AGENT_|ANTHROPIC_|REMOTO_)/i.test(k)) continue;
    env[k] = v;
  }
  env.ANTHROPIC_API_KEY = chaveApi();
  env.CLAUDE_AGENT_SDK_CLIENT_APP = `remoto/${VERSAO}`;
  return env;
}

export class Conversa {
  constructor({ projeto, sessao = null, copia = false, titulo = '', modo = cfg.modo, itens = [], imagens = new Map(), emitir, query = consultar }) {
    Object.assign(this, { projeto, sessao, copia, titulo, modo, emitir, consultar: query });
    this.id = novoId();
    this.n = 0;
    this.estado = 'parada';
    this.itens = itens.map((i) => ({ id: novoId(), ...i }));
    this.pedidos = new Map();
    this.imagens = imagens;
    this.desde = 0; // início do trabalho atual, para o relógio da tela
    this.fila = [];
    this.acordar = null;
    this.q = null;
    this.vivo = null;
    this.interrompida = false;
    this.usada = false; // vira verdadeira no primeiro pedido feito pelo celular
    this.mexida = Date.now();
  }

  resumo() {
    return {
      id: this.id,
      projeto: { id: this.projeto.id, nome: this.projeto.nome },
      sessao: this.sessao,
      titulo: this.titulo || 'Conversa nova',
      modo: this.modo,
      estado: this.estado,
      mexida: this.mexida,
      ha: this.estado === 'parada' ? 0 : Date.now() - this.desde,
      esperando: this.pedidos.size,
    };
  }

  foto() {
    return { ...this.resumo(), n: this.n, itens: this.itens, pedidos: [...this.pedidos.values()].map((p) => p.publico) };
  }

  avisar(tipo, dados = {}) {
    this.mexida = Date.now();
    this.emitir({ tipo, conversa: this.id, n: ++this.n, ...dados });
  }

  mudarEstado(estado) {
    if (this.estado === estado) return;
    if (this.estado === 'parada') this.desde = Date.now();
    this.estado = estado;
    this.avisar('estado', { resumo: this.resumo() });
  }

  por(item) {
    const novo = { id: novoId(), ...item };
    this.itens.push(novo);
    if (this.itens.length > MAX_ITENS) this.itens.splice(0, this.itens.length - MAX_ITENS);
    this.avisar('item', { item: novo });
    return novo;
  }

  mudar(item, dados) {
    Object.assign(item, dados);
    this.avisar('item', { item });
  }

  guardarImagem(tipo, dados) {
    const id = novoId();
    this.imagens.set(id, { tipo, dados });
    if (this.imagens.size > MAX_IMAGENS) this.imagens.delete(this.imagens.keys().next().value);
    return id;
  }

  // ── Falar com o Claude ──────────────────────────────────────────────────────────────────────
  enviar(texto, fotos = []) {
    if (!this.titulo) this.titulo = texto.replace(/\s+/g, ' ').slice(0, 80) || 'Foto do celular';
    this.usada = true;
    const imagens = fotos.map((f) => this.guardarImagem(f.tipo, f.dados));
    this.por({ tipo: 'voce', texto, ...(imagens.length ? { imagens } : {}) });
    this.interrompida = false;
    const salvas = fotos.map((f) => f.arquivo).filter(Boolean);
    const nota = salvas.length ? `\n\n<remoto-anexos>As imagens desta mensagem estão salvas no PC, caso precise do arquivo:\n${salvas.join('\n')}</remoto-anexos>` : '';
    this.fila.push(fotos.length ? [
      ...fotos.map((f) => ({ type: 'image', source: { type: 'base64', media_type: f.tipo, data: f.dados.toString('base64') } })),
      { type: 'text', text: `${texto || 'Veja a imagem.'}${nota}` },
    ] : texto);
    if (!this.q) this.abrir();
    this.acordar?.();
    this.mudarEstado('trabalhando');
  }

  async *entrada(aberta) {
    while (!aberta.fim) {
      const conteudo = this.fila.shift();
      if (conteudo !== undefined) {
        yield { type: 'user', message: { role: 'user', content: conteudo }, parent_tool_use_id: null };
      } else {
        await new Promise((r) => { this.acordar = r; });
        this.acordar = null;
      }
    }
  }

  abrir() {
    const aberta = { fim: false };
    this.aberta = aberta;
    const q = this.consultar({
      prompt: this.entrada(aberta),
      options: {
        cwd: this.projeto.pasta,
        permissionMode: this.modo,
        settingSources: ['user', 'project', 'local'],
        systemPrompt: { type: 'preset', preset: 'claude_code', append: INSTRUCOES },
        includePartialMessages: true,
        env: ambiente(),
        canUseTool: (nome, dados, o) => this.podeUsar(nome, dados, o),
        // A trava responde sozinha antes do prazo do gancho: prazo vencido no gancho deixaria passar.
        hooks: { PreToolUse: [{ timeout: cfg.esperar_resposta_min * 60 + 120, hooks: [(i, _id, o) => this.travar(i, o)] }] },
        ...(this.sessao ? { resume: this.sessao, forkSession: this.copia } : {}),
      },
    });
    this.q = q;
    this.ler(q, aberta);
  }

  async ler(q, aberta) {
    try {
      for await (const m of q) this.receber(m);
    } catch (e) {
      if (!aberta.fim && !this.interrompida) {
        this.por({ tipo: 'aviso', texto: `A sessão caiu: ${String(e?.message || e).slice(0, 300)}` });
        this.avisar('terminou', { resumo: this.resumo() });
      }
    } finally {
      if (this.q === q) {
        this.q = null;
        aberta.fim = true;
        this.negarTudo('A sessão terminou.');
        this.mudarEstado('parada');
      }
    }
  }

  receber(m) {
    if (m.type === 'system') {
      if (m.subtype === 'init') {
        this.sessao = m.session_id;
        this.copia = false; // a cópia já tem identidade própria
        setTimeout(() => this.buscarNome(1), 8000).unref(); // tarefa longa não espera o fim para ter nome
      }
      if (m.permissionMode && MODOS[m.permissionMode] && m.permissionMode !== this.modo) {
        this.modo = m.permissionMode;
        this.avisar('estado', { resumo: this.resumo() });
      }
      return;
    }
    if (m.parent_tool_use_id) return; // trabalho de subagente não polui a tela
    if (m.type === 'stream_event') return this.receberPedaco(m.event);
    if (m.type === 'assistant') {
      if (!this.pedidos.size) this.mudarEstado('trabalhando');
      for (const b of m.message.content) {
        if (b.type === 'text' && b.text.trim()) {
          if (this.vivo) this.mudar(this.vivo, { texto: b.text.trim(), aoVivo: false });
          else this.por({ tipo: 'claude', texto: b.text.trim() });
          this.vivo = null;
        } else if (b.type === 'tool_use') {
          this.por({ ...passo(b.name, b.input), uso: b.id });
        }
      }
      return;
    }
    if (m.type === 'user' && Array.isArray(m.message?.content)) {
      for (const b of m.message.content) {
        if (b.type !== 'tool_result') continue;
        const item = this.itens.findLast((i) => i.uso === b.tool_use_id);
        if (item) this.mudar(item, resultado(item, b, (f) => this.guardarImagem(f.media_type, Buffer.from(f.data, 'base64'))));
      }
      return;
    }
    if (m.type === 'result') {
      this.fecharSoltos();
      if (this.interrompida) this.por({ tipo: 'aviso', texto: 'Parado por você.' });
      else if (m.is_error || m.subtype !== 'success') {
        const texto = m.result || m.errors?.join(' ') || 'O Claude não conseguiu terminar.';
        this.por({ tipo: 'aviso', texto: String(texto).slice(0, 400) });
      }
      this.interrompida = false;
      if (!this.fila.length) {
        this.mudarEstado('parada');
        this.avisar('terminou', { resumo: this.resumo() });
        this.buscarNome();
      }
    }
  }

  /** Troca a primeira mensagem pelo título que o Claude dá à sessão, que às vezes sai um pouco depois. */
  async buscarNome(tentativas = 3) {
    const nome = this.sessao && await nomeDaSessao(this.sessao, this.projeto.pasta);
    if (nome) return this.chamar(nome);
    if (tentativas > 1) setTimeout(() => this.buscarNome(tentativas - 1), 4000).unref();
  }

  chamar(nome) {
    if (nome === this.titulo) return;
    this.titulo = nome;
    this.avisar('estado', { resumo: this.resumo() });
  }

  receberPedaco(ev) {
    if (ev.type === 'content_block_start') this.avisar('fase', { fase: { thinking: 'Pensando', text: 'Escrevendo', tool_use: 'Preparando a ação' }[ev.content_block?.type] || 'Trabalhando' });
    if (ev.type === 'content_block_start' && ev.content_block?.type === 'text') this.vivo = null;
    if (ev.type !== 'content_block_delta' || ev.delta?.type !== 'text_delta') return;
    if (!this.vivo) this.vivo = this.por({ tipo: 'claude', texto: '', aoVivo: true });
    this.vivo.texto += ev.delta.text;
    this.avisar('pedaco', { item: this.vivo.id, texto: ev.delta.text });
  }

  fecharSoltos() {
    if (this.vivo) this.mudar(this.vivo, { aoVivo: false });
    this.vivo = null;
    for (const i of this.itens) if (i.estado === 'rodando') this.mudar(i, { estado: 'feito' });
  }

  // ── Aprovações ──────────────────────────────────────────────────────────────────────────────
  perguntar(publico, sinal) {
    const id = novoId();
    return new Promise((resolver) => {
      const fim = (r) => {
        if (!this.pedidos.delete(id)) return;
        clearTimeout(prazo);
        sinal?.removeEventListener('abort', cancelar);
        this.avisar('pedido-fim', { pedido: id });
        this.mudarEstado(this.pedidos.size ? 'esperando' : 'trabalhando');
        resolver(r);
      };
      const cancelar = () => fim({ resposta: 'nao', motivo: 'O pedido foi cancelado.' });
      const prazo = setTimeout(() => fim({ resposta: 'nao', motivo: 'Ninguém respondeu a tempo.' }), cfg.esperar_resposta_min * 60_000);
      this.pedidos.set(id, { publico: { id, ...publico }, fim });
      if (sinal?.aborted) return cancelar();
      sinal?.addEventListener('abort', cancelar);
      this.estado = 'esperando';
      this.avisar('pedido', { pedido: { id, ...publico }, resumo: this.resumo() });
    });
  }

  responder(id, resposta) {
    const p = this.pedidos.get(id);
    if (!p) return false;
    p.fim(resposta);
    return true;
  }

  negarTudo(motivo) {
    for (const p of [...this.pedidos.values()]) p.fim({ resposta: 'nao', motivo });
  }

  frase(r) {
    return r.texto ? `Não autorizado. Orientação da pessoa: ${r.texto}` : `Não autorizado. ${r.motivo || 'A pessoa disse não.'} Não tente por outro caminho.`;
  }

  /** Gancho PreToolUse: roda em todo modo e também dentro dos subagentes. */
  async travar(i, { signal } = {}) {
    const decidir = (d, motivo) => ({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: d, permissionDecisionReason: motivo },
    });
    try {
      const motivo = risco(i.tool_name, i.tool_input, this.projeto.pasta);
      if (!motivo) return {};
      const r = await this.perguntar({ tipo: 'permissao', motivo, ...descrever(i.tool_name, i.tool_input) }, signal);
      return r.resposta === 'nao' ? decidir('deny', this.frase(r)) : decidir('allow', 'Autorizado no celular.');
    } catch {
      return decidir('deny', 'A trava do Remoto falhou, então a ação não foi feita.');
    }
  }

  async podeUsar(nome, dados, { signal, suggestions } = {}) {
    if (nome === 'AskUserQuestion') {
      const r = await this.perguntar({ tipo: 'pergunta', perguntas: dados.questions }, signal);
      if (r.resposta === 'nao') return { behavior: 'deny', message: 'A pessoa preferiu não responder agora.' };
      return { behavior: 'allow', updatedInput: { questions: dados.questions, answers: r.respostas || {} } };
    }
    // "Nesta conversa" vale só para a sessão: nada é gravado nas configurações do PC.
    const daSessao = (suggestions || []).map((s) => ({ ...s, destination: 'session' }));
    const r = await this.perguntar({ tipo: 'permissao', podeSempre: daSessao.length > 0, ...descrever(nome, dados) }, signal);
    if (r.resposta === 'nao') return { behavior: 'deny', message: this.frase(r) };
    return { behavior: 'allow', updatedInput: dados, ...(r.resposta === 'sempre' ? { updatedPermissions: daSessao } : {}) };
  }

  // ── Controle ────────────────────────────────────────────────────────────────────────────────
  async parar() {
    this.fila.length = 0;
    if (!this.q || this.estado === 'parada') return;
    this.interrompida = true;
    this.negarTudo('A pessoa mandou parar.');
    await this.q?.interrupt().catch(() => {});
  }

  async trocarModo(modo) {
    if (!MODOS[modo]) return false;
    if (this.q) await this.q.setPermissionMode(modo);
    this.modo = modo;
    this.avisar('estado', { resumo: this.resumo() });
    return true;
  }

  /** Solta o claude.exe. A conversa continua na lista e reabre no próximo pedido. */
  soltar() {
    const q = this.q;
    if (!q) return;
    this.q = null;
    this.aberta.fim = true;
    this.negarTudo('A sessão foi encerrada.');
    this.acordar?.();
    q.close();
    this.fecharSoltos();
    this.mudarEstado('parada');
  }
}
