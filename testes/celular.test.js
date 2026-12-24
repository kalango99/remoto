// O que é do celular: avisos com a tela bloqueada, fotos, instalação na tela de início e login que se renova.
import { criarPasta, criarSessao } from './casa.js';
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createECDH, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Acesso, DIAS } from '../servidor/acesso.js';
import { lerFotos, limparFotos } from '../servidor/anexos.js';
import { Avisos, assinaturaValida } from '../servidor/avisos.js';
import { criarApp } from '../servidor/app.js';
import { cfg } from '../servidor/config.js';
import { limparFala } from '../servidor/textos.js';
import { listarProjetos } from '../servidor/projetos.js';
import { falso } from './falso.js';

const porta = 48545;
const LINK = 'remoto.exemplo.com';
const dados = mkdtempSync(join(tmpdir(), 'remoto-'));
const acesso = new Acesso(dados);
const mandados = [];
let falha = null;
const avisos = new Avisos({ pasta: dados, acesso, site: `https://${LINK}`, enviar: async (...a) => { if (falha) throw falha; mandados.push(a); } });
const recebidos = [];
const espiao = (o) => falso({ ...o, prompt: (async function* () { for await (const m of o.prompt) { recebidos.push(m.message.content); yield { ...m, message: { ...m.message, content: 'como está?' } }; } }()) });
const app = criarApp({ acesso, ip: '127.0.0.9', porta, link: LINK, porteiro: { conferir: async () => true }, avisos, dados, query: espiao, desligar() {} });
const s = app.servidor('link');
const chaveDoAparelho = () => { const e = createECDH('prime256v1'); e.generateKeys(); return e.getPublicKey('base64url'); };
const assinatura = (endpoint = 'https://web.push.apple.com/abc') => ({ endpoint, keys: { p256dh: chaveDoAparelho(), auth: randomBytes(16).toString('base64url') } });
const PNG = readFileSync(new URL('../web/icone.png', import.meta.url)).toString('base64');
let projeto;

before(async () => { criarSessao(criarPasta('Loja'), 'Banner da home'); await new Promise((r) => s.listen(porta, '127.0.0.1', r)); projeto = (await listarProjetos())[0].id; });
after(() => { app.fechar(); s.closeAllConnections(); s.close(); });

function pedir(metodo, caminho, corpo, cookie = '') {
  return new Promise((ok, erro) => {
    const r = http.request({ host: '127.0.0.1', port: porta, method: metodo, path: caminho, headers: { host: LINK, cookie, ...(corpo ? { origin: `https://${LINK}`, 'content-type': 'application/json' } : {}) } }, (res) => {
      if (/event-stream/.test(res.headers['content-type'])) return ok({ s: res.statusCode, fechou: new Promise((f) => res.on('close', f)), fechar: () => r.destroy(), res: res.resume() });
      let t = '';
      res.on('data', (d) => { t += d; }).on('end', () => ok({ s: res.statusCode, h: res.headers, j: /json/.test(res.headers['content-type']) ? JSON.parse(t) : t }));
    });
    r.on('error', erro);
    r.end(corpo && JSON.stringify(corpo));
  });
}
const ate = async (f) => { for (let i = 0; i < 200; i++) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 20)); } throw new Error('não chegou'); };
const cookieDe = (r) => r.h['set-cookie'][0].split(';')[0];

let safari;
let icone;
test('o app da tela de início só entra sem código com a vaga aberta, e uma vez', async () => {
  assert.equal((await pedir('POST', '/api/parear', { instalar: true })).s, 403, 'ninguém abriu a vaga');
  assert.equal((await pedir('POST', '/api/instalar', {})).s, 401, 'só aparelho pareado abre a vaga');
  safari = cookieDe(await pedir('POST', '/api/parear', { codigo: acesso.gerarCodigo().codigo, nome: 'iPhone' }));
  assert.equal((await pedir('POST', '/api/instalar', {}, safari)).s, 200);
  const r = await pedir('POST', '/api/parear', { instalar: true, nome: 'iPhone, app' });
  assert.equal(r.s, 200);
  icone = cookieDe(r);
  assert.equal((await pedir('POST', '/api/parear', { instalar: true })).s, 403, 'a vaga já foi usada');
  assert.equal((await pedir('GET', '/api/inicio', null, icone)).s, 200);

  let agora = 1000;
  const a = new Acesso(mkdtempSync(join(tmpdir(), 'remoto-')), () => agora);
  a.abrirInstalacao();
  agora += 31 * 60_000;
  assert.equal(a.instalar('x'), null, 'a vaga vence em 30 minutos');
});
test('usar renova a chave do aparelho; parado, ela vence', async () => {
  assert.match((await pedir('GET', '/api/inicio', null, icone)).h['set-cookie'][0], new RegExp(`Max-Age=${DIAS * 86400}`));
  let agora = 0;
  const a = new Acesso(mkdtempSync(join(tmpdir(), 'remoto-')), () => agora);
  const { chave } = a.registrar('x');
  for (let i = 0; i < 4; i++) { agora += 60 * 864e5; assert.ok(a.reconhecer(chave)); }
  agora += (DIAS + 1) * 864e5;
  assert.equal(a.reconhecer(chave), null);
});
test('/entrar volta para o app, e o sw.js leva a marca da versão', async () => {
  const r = await pedir('GET', '/entrar');
  assert.deepEqual([r.s, r.h.location], [302, '/']);
  assert.match((await pedir('GET', '/sw.js')).j, /remoto-[0-9a-f]{10}'/);
});
test('assinatura de aviso só de serviço conhecido', () => {
  assert.ok(assinaturaValida(assinatura()));
  assert.ok(assinaturaValida(assinatura('https://fcm.googleapis.com/fcm/send/x')));
  for (const e of ['http://web.push.apple.com/x', 'https://mal.com/x', 'https://web.push.apple.com.mal.com/x', 'https://127.0.0.1/x', 'https://a@web.push.apple.com/x', 'https://web.push.apple.com:8443/x', 'x']) assert.ok(!assinaturaValida(assinatura(e)), e);
  for (const a of [null, {}, { endpoint: 'https://web.push.apple.com/x' }]) assert.ok(!assinaturaValida(a));
});
test('avisa quem saiu, não quem está olhando, e sem o conteúdo da conversa', async () => {
  assert.equal((await pedir('POST', '/api/avisos', { assinatura: assinatura('https://mal.com/x') }, icone)).s, 400);
  assert.equal((await pedir('POST', '/api/avisos', { assinatura: assinatura() }, icone)).s, 200);
  assert.equal((await pedir('GET', '/api/inicio', null, icone)).j.avisos.ligado, true);

  const olhando = await pedir('GET', '/api/eventos', null, icone);
  const c = (await pedir('POST', '/api/conversas', { projeto, texto: 'como está?' }, icone)).j;
  const parada = () => ate(async () => (await pedir('GET', `/api/conversas/${c.id}`, null, icone)).j.estado === 'parada');
  await parada();
  assert.equal(mandados.length, 0, 'com o app na tela não avisa');

  await pedir('POST', '/api/saiu', {}, icone);
  await olhando.fechou; // a tela bloqueada solta a conexão na hora
  await pedir('POST', `/api/conversas/${c.id}/mensagem`, { texto: 'de novo' }, icone);
  await ate(() => mandados.length);
  const [para, corpo, opcoes] = mandados[0];
  assert.equal(para.endpoint, 'https://web.push.apple.com/abc');
  const a = JSON.parse(corpo);
  assert.deepEqual([a.titulo, a.caminho], ['Terminou', `/#/c/${c.id}`]);
  assert.ok(!/formulário/.test(corpo));
  assert.equal(opcoes.vapidDetails.subject, `https://${LINK}`);

  falha = Object.assign(new Error('sumiu'), { statusCode: 410 });
  await parada();
  await pedir('POST', `/api/conversas/${c.id}/mensagem`, { texto: 'mais uma' }, icone);
  await ate(async () => (await pedir('GET', '/api/inicio', null, icone)).j.avisos.ligado === false);
  falha = null;
});
test('foto vai como imagem para o Claude, com a cópia no PC', async () => {
  recebidos.length = 0;
  assert.equal((await pedir('POST', '/api/conversas', { projeto, texto: '', fotos: [] }, icone)).s, 400);
  assert.equal((await pedir('POST', '/api/conversas', { projeto, texto: 'x', fotos: [Buffer.from('<svg onload=alert(1)>').toString('base64')] }, icone)).s, 400);
  const c = (await pedir('POST', '/api/conversas', { projeto, texto: '', fotos: [PNG] }, icone)).j;
  await ate(() => recebidos.length);
  const [img, txt] = recebidos[0];
  assert.deepEqual([img.type, img.source.media_type, img.source.data], ['image', 'image/png', PNG]);
  const [nome] = readdirSync(join(dados, 'fotos'));
  assert.ok(txt.text.includes(join(dados, 'fotos', nome)));
  assert.equal(limparFala(txt.text), 'Veja a imagem.', 'o caminho do arquivo não aparece na conversa');
  const { itens } = (await pedir('GET', `/api/conversas/${c.id}`, null, icone)).j;
  assert.equal(itens[0].imagens.length, 1);
  assert.equal((await pedir('GET', `/api/conversas/${c.id}/imagem/${itens[0].imagens[0]}`, null, icone)).h['content-type'], 'image/png');
  assert.equal(lerFotos(Array(7).fill(PNG)), null);
});
test('cópia velha some, arquivo alheio fica', () => {
  const pasta = join(dados, 'fotos');
  const velha = new Date(Date.now() - 40 * 864e5);
  for (const n of ['2026-01-01-0a1b2c3d.jpg', 'ferias.jpg']) { writeFileSync(join(pasta, n), 'x'); utimesSync(join(pasta, n), velha, velha); }
  limparFotos(pasta);
  assert.ok(!existsSync(join(pasta, '2026-01-01-0a1b2c3d.jpg')));
  assert.ok(existsSync(join(pasta, 'ferias.jpg')));
  assert.equal(readdirSync(pasta).length, 2);
});
test('pasta fixada fica gravada', async () => {
  assert.equal((await pedir('POST', '/api/fixar', { projeto: 'nada', fixa: true }, icone)).s, 404);
  await pedir('POST', '/api/fixar', { projeto, fixa: true }, icone);
  assert.equal((await pedir('GET', '/api/inicio', null, icone)).j.pastas.find((p) => p.id === projeto).fixa, true);
  assert.deepEqual(JSON.parse(readFileSync(join(dados, 'fixadas.json'), 'utf8')), [projeto]);
});
test('nome e cor do config.json chegam às telas', async () => {
  for (const c of ['/', '/app.css', '/icone.svg', '/app.webmanifest']) assert.ok(!/__(NOME|COR)__/.test(JSON.stringify((await pedir('GET', c)).j)), c);
  assert.match((await pedir('GET', '/')).j, new RegExp(`<title>${cfg.nome}</title>`));
  assert.ok((await pedir('GET', '/app.css')).j.includes(`--cor: ${cfg.cor}`));
});
