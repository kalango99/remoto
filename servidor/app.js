// Servidor HTTP, com três entradas separadas. O tipo vem de quem escuta, nunca do pedido.
//   pc    127.0.0.1:porta    tela do PC (parear, ver aparelhos, desligar)
//   rede  IP da rede:porta   o app, com a chave do aparelho
//   link  127.0.0.1:porta+1  o app pelo túnel da Cloudflare, com a identidade da Access e a chave do aparelho
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { hostname } from 'node:os';
import QRCode from 'qrcode';
import { cfg, chaveApi, MODOS, RAIZ, VERSAO } from './config.js';
import { ehLocal, ehPrivado } from './rede.js';
import { DIAS } from './acesso.js';
import { guardarFotos, lerFotos } from './anexos.js';
import { Conversa } from './conversa.js';
import { Presenca } from './presenca.js';
import { abertasNoPC, acharProjeto, historico, listarProjetos, renomear } from './projetos.js';

const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json',
};
const ARQUIVOS = new Set([
  'app.css', 'app.js', 'texto.js', 'pc.js', 'sw.js', 'icone.svg', 'icone.png', 'app.webmanifest',
  'fontes/manrope-latin.woff2', 'fontes/dm-sans-latin.woff2',
]);
const SEGURANCA = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};
const COM_NOME_E_COR = new Set(['.html', '.css', '.svg', '.webmanifest']);
const MAX_CORPO = 256 * 1024;
const MAX_COM_FOTO = 16 * 1024 * 1024;
// Marca das telas: muda quando um arquivo de web/ muda, e aí o celular troca a cópia que guarda.
const MARCA = (() => {
  const s = createHash('sha256');
  for (const n of readdirSync(join(RAIZ, 'web')).sort()) if (extname(n)) s.update(readFileSync(join(RAIZ, 'web', n)));
  return s.update(cfg.nome + cfg.cor).digest('hex').slice(0, 10);
})();

class Erro extends Error {
  constructor(status, texto) { super(texto); this.status = status; }
}

export function criarApp({ acesso, ip, desligar, query, porta = cfg.porta, link = null, porteiro = null, avisos = null, dados = null, registrar = () => {}, tunel = async () => null }) {
  const conversas = new Map();
  const presenca = new Presenca({ registrar });
  const ouvintes = new Set();
  const hostsPC = new Set([`localhost:${porta}`, `127.0.0.1:${porta}`]);
  const hostCelular = `${ip}:${porta}`;
  const endereco = link ? `https://${link}` : `http://${hostCelular}`;

  const emitir = (ev) => {
    const linha = `data: ${JSON.stringify(ev)}\n\n`;
    for (const o of ouvintes) o.res.write(linha);
    if (ev.tipo === 'pedido' || ev.tipo === 'terminou') avisarQuemSaiu(ev);
  };
  /** Quem está com o app na tela já vê. O aviso é para quem bloqueou o celular ou saiu. */
  function avisarQuemSaiu({ tipo, resumo }) {
    if (!avisos) return;
    const olhando = new Set([...ouvintes].map((o) => o.aparelho));
    const aviso = {
      titulo: tipo === 'pedido' ? 'Esperando você' : 'Terminou',
      texto: `${resumo.titulo}\n${resumo.projeto.nome}`,
      caminho: `/#/c/${resumo.id}`,
      assunto: resumo.id,
    };
    for (const a of acesso.aparelhos) if (a.aviso && !olhando.has(a.id)) avisos.mandar(a, aviso);
  }

  // Pastas fixadas valem para todos os aparelhos.
  const arquivoFixas = dados && join(dados, 'fixadas.json');
  const fixas = new Set(arquivoFixas && existsSync(arquivoFixas) ? JSON.parse(readFileSync(arquivoFixas, 'utf8')) : []);

  const faxina = setInterval(() => {
    for (const o of ouvintes) o.res.write(': vivo\n\n');
    for (const c of conversas.values()) {
      if (c.q && c.estado === 'parada' && Date.now() - c.mexida > cfg.fechar_parada_min * 60_000) c.soltar();
      if (!c.usada && Date.now() - c.mexida > 60 * 60_000) conversas.delete(c.id); // só foi lida
    }
  }, 20_000);
  faxina.unref();

  const responder = (res, status, corpo, extra = {}) => {
    res.writeHead(status, { ...SEGURANCA, 'Content-Type': 'application/json; charset=utf-8', ...extra });
    res.end(JSON.stringify(corpo));
  };

  async function corpo(req, maximo = MAX_CORPO) {
    if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new Erro(415, 'Formato inválido.');
    const partes = [];
    let total = 0;
    for await (const p of req) {
      if ((total += p.length) > maximo) throw new Erro(413, 'Mensagem grande demais.');
      partes.push(p);
    }
    try { return JSON.parse(Buffer.concat(partes).toString('utf8') || '{}'); } catch { throw new Erro(400, 'Formato inválido.'); }
  }

  async function arquivo(res, nome) {
    let dados = await readFile(join(RAIZ, 'web', nome));
    if (COM_NOME_E_COR.has(extname(nome))) dados = dados.toString('utf8').replaceAll('__NOME__', cfg.nome).replaceAll('__COR__', cfg.cor);
    if (nome === 'sw.js') dados = dados.toString('utf8').replace('__MARCA__', MARCA);
    res.writeHead(200, { ...SEGURANCA, 'Content-Type': TIPOS[extname(nome)] || 'application/octet-stream' });
    res.end(dados);
  }

  const daVez = (id) => {
    const c = conversas.get(id);
    if (!c) throw new Erro(404, 'Essa conversa não está mais aberta.');
    return c;
  };
  const textoDe = (v, comFoto) => {
    const t = String(v || '').trim();
    if (!t && !comFoto) throw new Erro(400, 'Escreva alguma coisa.');
    return t;
  };
  const fotosDe = (lista) => {
    const fotos = lerFotos(lista);
    if (!fotos) throw new Erro(400, 'Não consegui ler essa imagem.');
    return fotos;
  };
  const guardar = (fotos) => guardarFotos(fotos, dados && join(dados, 'fotos'));
  const vagas = () => {
    if (!query && !chaveApi()) throw new Erro(409, 'Falta a chave de API no PC. Veja o passo 2 do README.');
    const vivas = [...conversas.values()].filter((c) => c.q);
    if (vivas.length < cfg.maximo_abertas) return;
    const velha = vivas.filter((c) => c.estado === 'parada').sort((a, b) => a.mexida - b.mexida)[0];
    if (!velha) throw new Erro(409, `Já há ${vivas.length} conversas trabalhando. Espere uma terminar.`);
    velha.soltar();
  };

  /** A sessão que a conversa ocupa. Cópia que ainda não começou não tem a dela: o id é o da original. */
  const sessaoDe = (c) => (c.copia ? null : c.sessao);

  /** Junta às sessões salvas de uma pasta o que está aberto agora, no celular e no PC. */
  function comVivas(p, noPC) {
    const daqui = [...conversas.values()].filter((c) => c.usada && c.projeto.id === p.id);
    const aqui = (c) => ({ titulo: c.resumo().titulo, aqui: { id: c.id, estado: c.estado } });
    const salvas = new Set(p.sessoes.map((s) => s.sessao));
    // A que acabou de nascer ainda não está no disco.
    const novas = daqui.filter((c) => !salvas.has(sessaoDe(c))).map((c) => ({ sessao: sessaoDe(c), mexida: c.mexida, ...aqui(c) }));
    const sessoes = [...novas, ...p.sessoes.map((s) => {
      const c = daqui.find((x) => x.q && sessaoDe(x) === s.sessao);
      if (c) return { ...s, ...aqui(c) };
      return noPC.has(s.sessao) ? { ...s, pc: noPC.get(s.sessao) } : s;
    })];
    return { ...p, fixa: fixas.has(p.id), usado: Math.max(p.usado, ...novas.map((s) => s.mexida)), sessoes };
  }

  // ── Tela do PC ──────────────────────────────────────────────────────────────────────────────
  async function rotaPC(req, res, caminho) {
    if (req.method === 'GET' && caminho === '/') return arquivo(res, 'pc.html');
    if (req.method === 'GET' && caminho === '/api/pc') {
      return responder(res, 200, { endereco, link: Boolean(link), aparelhos: acesso.listar(), abertas: [...conversas.values()].filter((c) => c.q).length });
    }
    if (req.method === 'GET' && caminho === '/api/pc/presenca') {
      return responder(res, 200, {
        processo: process.pid, link: Boolean(link), conexoes: await tunel(), conectados: presenca.listar(), novidades: presenca.novidades,
        trabalhando: [...conversas.values()].filter((c) => c.q && c.estado !== 'parada').length, semChave: !query && !chaveApi(),
      });
    }
    if (req.method === 'POST' && caminho === '/api/pc/codigo') {
      await corpo(req);
      const c = acesso.gerarCodigo();
      const qr = await QRCode.toDataURL(`${endereco}/#parear=${c.codigo}`, { margin: 2, width: 480, errorCorrectionLevel: 'M' });
      return responder(res, 200, { ...c, qr });
    }
    if (req.method === 'POST' && caminho === '/api/pc/remover') {
      const { id } = await corpo(req);
      acesso.remover(String(id));
      expulsar(id);
      presenca.esquecer(String(id));
      return responder(res, 200, { aparelhos: acesso.listar() });
    }
    if (req.method === 'POST' && caminho === '/api/pc/desligar') {
      await corpo(req);
      responder(res, 200, { ok: true });
      return desligar();
    }
    throw new Erro(404, 'Não existe.');
  }

  const expulsar = (id) => {
    for (const o of ouvintes) if (o.aparelho === id) { o.res.end(); ouvintes.delete(o); }
  };

  // ── App do celular ──────────────────────────────────────────────────────────────────────────
  async function rotaCelular(req, res, caminho, tipo) {
    const cofre = `HttpOnly; SameSite=Strict; Path=/${tipo === 'link' ? '; Secure' : ''}`;
    if (req.method === 'GET' && caminho === '/') return arquivo(res, 'index.html');
    // Passa pela Access e volta: é por aqui que o app guardado no celular renova o login.
    if (req.method === 'GET' && caminho === '/entrar') {
      res.writeHead(302, { ...SEGURANCA, Location: '/' });
      return res.end();
    }
    if (req.method === 'POST' && caminho === '/api/parear') {
      const { codigo, nome, instalar } = await corpo(req);
      // Sem código só pelo link, onde a Access já conferiu o e-mail, e só com a vaga aberta por um aparelho pareado.
      if (instalar && tipo !== 'link') throw new Erro(403, 'Instale pelo link.');
      const r = instalar ? acesso.instalar(nome) : acesso.parear(codigo, nome);
      if (!r) throw new Erro(403, 'Código errado ou vencido. Gere outro no PC.');
      registrar(`Aparelho pareado: ${r.aparelho.nome}`);
      presenca.novidade('Novo aparelho pareado', `${r.aparelho.nome} agora pode entrar no PC. Não foi você? Remova no painel.`);
      return responder(res, 200, { ok: true }, {
        'Set-Cookie': `remoto=${r.chave}; ${cofre}; Max-Age=${DIAS * 86400}`,
      });
    }

    const chave = /(?:^|;\s*)remoto=([\w-]+)/.exec(req.headers.cookie || '')?.[1];
    const aparelho = acesso.reconhecer(chave);
    if (!aparelho) throw new Erro(401, 'Este aparelho não está pareado.');

    if (req.method === 'GET') {
      if (caminho === '/api/inicio') {
        const noPC = abertasNoPC();
        return responder(res, 200, {
          pc: hostname(), versao: VERSAO, avisos: { chave: avisos?.chave || null, ligado: Boolean(aparelho.aviso) },
          pastas: (await listarProjetos()).map(({ pasta, ...p }) => comVivas(p, noPC)),
        }, { 'Set-Cookie': `remoto=${chave}; ${cofre}; Max-Age=${DIAS * 86400}` }); // usar renova o prazo da chave
      }
      if (caminho === '/api/vivo') return responder(res, 200, { ok: true });
      if (caminho === '/api/eventos') {
        res.writeHead(200, { ...SEGURANCA, 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive' });
        res.write('retry: 2000\n\n');
        const o = { res, aparelho: aparelho.id };
        ouvintes.add(o);
        const sair = presenca.entrar(aparelho, tipo);
        res.on('close', () => { ouvintes.delete(o); sair(); });
        return;
      }
      let m = caminho.match(/^\/api\/projetos\/(\w+)$/);
      if (m) {
        const p = await acharProjeto(m[1]);
        if (!p) throw new Erro(404, 'Projeto não encontrado.');
        return responder(res, 200, comVivas(p, abertasNoPC()));
      }
      m = caminho.match(/^\/api\/conversas\/(\w+)$/);
      if (m) return responder(res, 200, daVez(m[1]).foto());
      m = caminho.match(/^\/api\/conversas\/(\w+)\/imagem\/(\w+)$/);
      if (m) {
        const img = daVez(m[1]).imagens.get(m[2]);
        if (!img || !/^image\/(png|jpeg|gif|webp)$/.test(img.tipo)) throw new Erro(404, 'Imagem não encontrada.');
        res.writeHead(200, { ...SEGURANCA, 'Content-Type': img.tipo, 'Cache-Control': 'private, max-age=86400, immutable' });
        return res.end(img.dados);
      }
    }

    if (req.method === 'POST') {
      const d = await corpo(req, /^\/api\/conversas(\/\w+\/mensagem)?$/.test(caminho) ? MAX_COM_FOTO : MAX_CORPO);
      if (caminho === '/api/saiu') {
        // Tela bloqueada: a conexão pode ficar pendurada no túnel, e ele pareceria estar olhando.
        expulsar(aparelho.id);
        return responder(res, 200, { ok: true });
      }
      if (caminho === '/api/instalar') {
        if (tipo !== 'link') throw new Erro(409, 'Instale pelo link, não pelo endereço da rede.');
        registrar(`Instalação na tela de início liberada por 30 minutos pelo aparelho ${aparelho.nome}`);
        return responder(res, 200, acesso.abrirInstalacao());
      }
      if (caminho === '/api/avisos') {
        if (!avisos) throw new Erro(409, 'Os avisos só funcionam pelo link.');
        if (!avisos.assinar(aparelho.id, d.assinatura || null)) throw new Erro(400, 'Este aparelho não aceita avisos.');
        return responder(res, 200, { ligado: Boolean(d.assinatura) });
      }
      if (caminho === '/api/avisos/teste') {
        if (!avisos || !aparelho.aviso) throw new Erro(409, 'Ligue os avisos primeiro.');
        // Dá tempo de bloquear a tela.
        setTimeout(() => avisos.mandar(aparelho, { titulo: 'Avisos ligados', texto: 'É assim que eu chamo quando termino ou preciso de você.' }), 5000).unref();
        return responder(res, 200, { ok: true });
      }
      if (caminho === '/api/fixar') {
        const p = await acharProjeto(String(d.projeto));
        if (!p) throw new Erro(404, 'Projeto não encontrado.');
        fixas[d.fixa ? 'add' : 'delete'](p.id);
        if (arquivoFixas) writeFileSync(arquivoFixas, JSON.stringify([...fixas]));
        return responder(res, 200, { fixa: fixas.has(p.id) });
      }
      if (caminho === '/api/desligar') {
        registrar(`Desligado pelo aparelho ${aparelho.nome}`);
        responder(res, 200, { ok: true });
        return desligar();
      }
      if (caminho === '/api/sair') {
        acesso.remover(aparelho.id);
        expulsar(aparelho.id);
        presenca.esquecer(aparelho.id);
        return responder(res, 200, { ok: true }, { 'Set-Cookie': `remoto=; ${cofre}; Max-Age=0` });
      }
      if (caminho === '/api/nome') {
        const projeto = await acharProjeto(String(d.projeto));
        const nome = String(d.nome || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (!nome) throw new Erro(400, 'Escreva um nome.');
        const viva = [...conversas.values()].find((c) => sessaoDe(c) === d.sessao && c.projeto.id === projeto?.id);
        if (!projeto || !d.sessao || !(viva || projeto.sessoes.some((s) => s.sessao === d.sessao))) throw new Erro(404, 'Sessão não encontrada.');
        await renomear(String(d.sessao), nome, projeto.pasta);
        viva?.chamar(nome);
        return responder(res, 200, { nome });
      }
      if (caminho === '/api/conversas') {
        const projeto = await acharProjeto(String(d.projeto));
        if (!projeto) throw new Erro(404, 'Projeto não encontrado.');
        const modo = MODOS[d.modo] ? d.modo : cfg.modo;
        let c;
        if (d.sessao) {
          c = !d.copia && [...conversas.values()].find((x) => sessaoDe(x) === d.sessao);
          // Já solta: a sessão pode ter andado no PC, então relê o histórico.
          if (c && !c.q) { conversas.delete(c.id); c = null; }
          if (!c) {
            const salva = projeto.sessoes.find((s) => s.sessao === d.sessao);
            if (!salva) throw new Erro(404, 'Conversa não encontrada.');
            c = new Conversa({
              projeto, sessao: salva.sessao, copia: Boolean(d.copia), titulo: salva.titulo, modo, emitir, query,
              ...(await historico(salva.sessao, projeto.pasta)),
            });
          }
        } else {
          const fotos = fotosDe(d.fotos);
          const texto = textoDe(d.texto, fotos.length);
          vagas();
          c = new Conversa({ projeto, modo, emitir, query });
          conversas.set(c.id, c);
          c.enviar(texto, guardar(fotos));
        }
        conversas.set(c.id, c);
        return responder(res, 200, c.foto());
      }
      const m = caminho.match(/^\/api\/conversas\/(\w+)\/(mensagem|parar|modo|resposta|fechar)$/);
      if (m) {
        const c = daVez(m[1]);
        if (m[2] === 'mensagem') {
          const fotos = fotosDe(d.fotos);
          const texto = textoDe(d.texto, fotos.length);
          if (!c.q) vagas();
          c.enviar(texto, guardar(fotos));
        } else if (m[2] === 'parar') await c.parar();
        else if (m[2] === 'modo') {
          if (!(await c.trocarModo(d.modo))) throw new Erro(400, 'Modo desconhecido.');
        } else if (m[2] === 'resposta') {
          if (!['sim', 'sempre', 'nao'].includes(d.resposta)) throw new Erro(400, 'Resposta inválida.');
          const respostas = d.respostas && typeof d.respostas === 'object'
            ? Object.fromEntries(Object.entries(d.respostas).map(([k, v]) => [k, String(v)])) : undefined;
          if (!c.responder(String(d.pedido), { resposta: d.resposta, texto: String(d.texto || '').trim().slice(0, 2000), respostas })) {
            throw new Erro(409, 'Esse pedido já foi respondido.');
          }
        } else {
          c.soltar();
          conversas.delete(c.id);
          emitir({ tipo: 'fechada', conversa: c.id });
        }
        return responder(res, 200, { ok: true });
      }
    }
    throw new Erro(404, 'Não existe.');
  }

  async function atender(req, res, tipo) {
    try {
      const caminho = new URL(req.url, 'http://x').pathname;
      const de = req.socket.remoteAddress;
      if (tipo === 'rede' ? !ehPrivado(de) : !ehLocal(de)) throw new Erro(403, 'Só pela rede de casa.');
      const host = req.headers.host;
      // Confere o Host (evita DNS rebinding) e a origem (evita que outro site mande ordens).
      const esperado = { pc: hostsPC.has(host), rede: host === hostCelular, link: Boolean(link) && host === link }[tipo];
      if (!esperado) throw new Erro(421, 'Endereço inesperado.');
      if (tipo === 'link' && !(await porteiro.conferir(req.headers['cf-access-jwt-assertion']))) throw new Erro(403, 'Entre com o seu e-mail.');
      if (req.method !== 'GET' && req.headers.origin !== `${tipo === 'link' ? 'https' : 'http'}://${host}`) throw new Erro(403, 'Origem inesperada.');
      if (req.method === 'GET' && ARQUIVOS.has(caminho.slice(1))) return await arquivo(res, caminho.slice(1));
      await (tipo === 'pc' ? rotaPC : rotaCelular)(req, res, caminho, tipo);
    } catch (e) {
      if (!e.status) registrar(`Erro em ${req.method} ${req.url}: ${e.stack || e}`);
      if (!res.headersSent) responder(res, e.status || 500, { erro: e.status ? e.message : 'Algo falhou no PC. Veja a janela do Remoto.' });
      else res.end();
    }
  }

  return {
    conversas,
    servidor: (tipo) => createServer({ requestTimeout: 120_000 }, (req, res) => atender(req, res, tipo)),
    fechar() {
      clearInterval(faxina);
      for (const c of conversas.values()) c.soltar();
      for (const o of ouvintes) o.res.end();
    },
  };
}
