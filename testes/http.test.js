import { criarPasta, criarSessao } from './casa.js';
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Acesso } from '../servidor/acesso.js';
import { criarApp } from '../servidor/app.js';
import { enderecoDaRede } from '../servidor/rede.js';
import { listarProjetos } from '../servidor/projetos.js';
import { falso } from './falso.js';
import { Porteiro } from '../servidor/cloudflare.js';
import { generateKeyPairSync, sign } from 'node:crypto';

const porta = 48541;
const ip = enderecoDaRede();
const acesso = new Acesso(mkdtempSync(join(tmpdir(), 'remoto-')));
let desligou = 0;
const chaves = generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (dados = {}, chave = chaves.privateKey, cab = {}) => {
  const c = `${b64({ alg: 'RS256', kid: 'k1', ...cab })}.${b64({ iss: 'https://eu.cloudflareaccess.com', aud: ['app'], email: 'Dono@x.com', exp: Date.now() / 1000 + 60, ...dados })}`;
  return `${c}.${sign('RSA-SHA256', Buffer.from(c), chave).toString('base64url')}`;
};
const porteiro = new Porteiro({ equipe: 'eu.cloudflareaccess.com', aud: 'app', email: 'dono@x.com' },
  async () => ({ json: async () => ({ keys: [{ ...chaves.publicKey.export({ format: 'jwk' }), kid: 'k1' }] }) }));
const LINK = 'remoto.exemplo.com';
const app = criarApp({ acesso, ip, porta, link: LINK, porteiro, query: falso, desligar: () => { desligou++; }, registrar: console.error });
const servidores = [];
let cookie = '';
let projeto;

before(async () => {
  for (const [tipo, e, p] of [['pc', '127.0.0.1', porta], ['rede', ip, porta], ['link', '127.0.0.1', porta + 1]]) {
    const s = app.servidor(tipo);
    await new Promise((r, falha) => s.on('error', falha).listen(p, e, r));
    servidores.push(s);
  }
  criarSessao(criarPasta('Loja'), 'Banner da home');
  projeto = (await listarProjetos())[0].id;
});
after(() => { app.fechar(); servidores.forEach((s) => { s.closeAllConnections(); s.close(); }); });

function pedir(onde, metodo, caminho, dados, cab = {}, p = porta) {
  const corpo = dados && JSON.stringify(dados);
  return new Promise((ok, erro) => {
    const r = http.request({ host: onde, port: p, method: metodo, path: caminho, headers: { ...(dados ? { 'content-type': 'application/json', origin: `http://${onde}:${porta}` } : {}), cookie, ...cab } }, (res) => {
      let t = '';
      res.on('data', (d) => { t += d; }).on('end', () => ok({ s: res.statusCode, h: res.headers, j: /json/.test(res.headers['content-type']) ? JSON.parse(t) : t }));
    });
    r.on('error', erro);
    r.end(corpo);
  });
}
const cel = (...a) => pedir(ip, ...a);
const pc = (...a) => pedir('127.0.0.1', ...a);
const fora = (m, c, d, passe, cab = {}) => pedir('127.0.0.1', m, c, d, { host: LINK, ...(d ? { origin: `https://${LINK}` } : {}), ...(passe ? { 'cf-access-jwt-assertion': passe } : {}), ...cab }, porta + 1);
const ate = async (f) => { for (let i = 0; i < 200; i++) { const v = await f(); if (v) return v; await new Promise((r) => setTimeout(r, 20)); } throw new Error('não chegou'); };

test('sem parear, nada abre; a tela do PC não existe pela rede', async () => {
  for (const c of ['/api/inicio', '/api/eventos', `/api/projetos/${projeto}`]) assert.equal((await cel('GET', c)).s, 401, c);
  assert.equal((await cel('POST', '/api/conversas', { projeto, texto: 'oi' })).s, 401);
  assert.equal((await cel('POST', '/api/desligar', {})).s, 401);
  for (const [m, c] of [['GET', '/api/pc'], ['POST', '/api/pc/codigo'], ['POST', '/api/pc/desligar']]) assert.equal((await cel(m, c, m === 'POST' ? {} : undefined)).s, 401, c);
  assert.equal(desligou, 0);
  assert.equal((await cel('GET', '/../config.json')).s, 401);
  assert.equal((await cel('GET', '/%2e%2e/config.json')).s, 401);
});
test('Host e origem estranhos são recusados', async () => {
  assert.equal((await pc('GET', '/api/pc', undefined, { host: `mal.exemplo:${porta}` })).s, 421);
  assert.equal((await cel('GET', '/', undefined, { host: `localhost:${porta}` })).s, 421);
  assert.equal((await pc('POST', '/api/pc/codigo', {}, { origin: 'http://mal.exemplo' })).s, 403);
  assert.equal((await pc('POST', '/api/pc/desligar', {}, { origin: '' })).s, 403);
});
test('pelo link, sem a identidade certa não chega nem na tela de parear', async () => {
  const outra = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  const ruins = [undefined, 'a.b.c', jwt({ email: 'outro@x.com' }), jwt({ aud: ['outro'] }), jwt({ iss: 'https://mal.com' }), jwt({ exp: 1 }), jwt({}, outra), jwt({}, undefined, { alg: 'none' }), jwt({}, undefined, { kid: 'k9' })];
  for (const r of ruins) for (const c of ['/', '/app.js', '/api/inicio']) assert.equal((await fora('GET', c, undefined, r)).s, 403);
  assert.equal((await fora('GET', '/', undefined, jwt())).s, 200);
  assert.equal((await fora('GET', '/api/inicio', undefined, jwt())).s, 401);
  assert.equal((await fora('GET', '/api/pc', undefined, jwt())).s, 401, 'a tela do PC não existe pelo link');
  assert.equal((await fora('GET', '/', undefined, jwt(), { host: `localhost:${porta}` })).s, 421);
  assert.equal((await fora('POST', '/api/parear', { codigo: 'x' }, jwt(), { origin: 'https://mal.com' })).s, 403);
});
test('pareia com o código do PC', async () => {
  const { j } = await pc('POST', '/api/pc/codigo', {});
  assert.match(j.qr, /^data:image\/png/);
  assert.equal((await cel('POST', '/api/parear', { codigo: 'ERRADO22' })).s, 403);
  const r = await cel('POST', '/api/parear', { codigo: j.codigo, nome: 'Teste' });
  assert.equal(r.s, 200);
  assert.match(r.h['set-cookie'][0], /HttpOnly; SameSite=Strict/);
  cookie = r.h['set-cookie'][0].split(';')[0];
  const i = await cel('GET', '/api/inicio');
  assert.equal(i.s, 200);
  assert.equal(i.j.pastas.length, 1);
  assert.ok(!('pasta' in i.j.pastas[0]));
});
test('conversa inteira, com ações, trava negando e pergunta', async () => {
  const c = (await cel('POST', '/api/conversas', { projeto, texto: 'como está?' })).j;
  const foto = async () => (await cel('GET', `/api/conversas/${c.id}`)).j;
  let f = await ate(async () => { const x = await foto(); return x.estado === 'parada' && x; });
  assert.deepEqual(f.itens.map((i) => i.tipo), ['voce', 'acao', 'acao', 'acao', 'claude']);
  assert.match(f.itens.at(-1).texto, /formulário/);

  // Aberta pelo celular, aparece dentro da pasta dela, com o link para a conversa viva.
  const pasta = (await cel('GET', '/api/inicio')).j.pastas.find((p) => p.id === projeto);
  assert.deepEqual(pasta.sessoes[0].aqui, { id: c.id, estado: 'parada' });
  assert.equal(pasta.pasta, undefined);
  assert.equal((await cel('GET', `/api/projetos/${projeto}`)).j.sessoes[0].aqui.id, c.id);
  assert.equal((await cel('POST', '/api/nome', { projeto, sessao: 'nova', nome: '  ' })).s, 400);
  assert.equal((await cel('POST', '/api/nome', { projeto, sessao: '../../outra', nome: 'x' })).s, 404);
  assert.equal((await cel('POST', '/api/nome', { projeto: 'nada', sessao: 'nova', nome: 'x' })).s, 404);

  await cel('POST', `/api/conversas/${c.id}/mensagem`, { texto: 'apaga o dist' });
  f = await ate(async () => { const x = await foto(); return x.pedidos.length && x; });
  assert.equal(f.estado, 'esperando');
  assert.equal(f.pedidos[0].motivo, 'Apaga arquivos');
  assert.equal(f.pedidos[0].detalhe, 'rm -rf dist');
  await cel('POST', `/api/conversas/${c.id}/resposta`, { pedido: f.pedidos[0].id, resposta: 'nao', texto: 'só limpe o cache' });
  assert.equal((await cel('POST', `/api/conversas/${c.id}/resposta`, { pedido: f.pedidos[0].id, resposta: 'sim' })).s, 409);
  f = await ate(async () => { const x = await foto(); return x.estado === 'parada' && x; });
  assert.match(f.itens.at(-1).texto, /deny.*só limpe o cache/);

  await cel('POST', `/api/conversas/${c.id}/mensagem`, { texto: 'faz uma pergunta' });
  f = await ate(async () => { const x = await foto(); return x.pedidos.length && x; });
  await cel('POST', `/api/conversas/${c.id}/resposta`, { pedido: f.pedidos[0].id, resposta: 'sim', respostas: { 'Qual cor para o botão?': 'Verde' } });
  f = await ate(async () => { const x = await foto(); return x.estado === 'parada' && x; });
  assert.match(f.itens.at(-1).texto, /Verde/);

  await cel('POST', `/api/conversas/${c.id}/mensagem`, { texto: 'devagar' });
  await ate(async () => (await foto()).itens.at(-1).aoVivo);
  await cel('POST', `/api/conversas/${c.id}/parar`, {});
  f = await ate(async () => { const x = await foto(); return x.estado === 'parada' && x; });
  assert.equal(f.itens.at(-1).texto, 'Parado por você.');

  assert.equal((await cel('POST', `/api/conversas/${c.id}/modo`, { modo: 'bypassPermissions' })).s, 400);
  assert.equal((await cel('POST', `/api/conversas/${c.id}/fechar`, {})).s, 200);
  assert.equal((await cel('GET', `/api/conversas/${c.id}`)).s, 404);
});
test('o PC vê quem está conectado; o celular não vê essa rota', async () => {
  assert.equal((await cel('GET', '/api/pc/presenca')).s, 404);
  const r = http.get({ host: ip, port: porta, path: '/api/eventos', headers: { cookie } });
  r.on('error', () => {});
  const v = await ate(async () => { const { j } = await pc('GET', '/api/pc/presenca'); return j.conectados.length && j; });
  assert.equal(v.conectados[0].tipo, 'rede');
  assert.ok(v.novidades.some((x) => /conectou/.test(x.titulo)));
  assert.ok(!JSON.stringify(v).includes('resumo'));
  r.destroy();
});
test('remover o aparelho no PC corta o acesso na hora', async () => {
  const { aparelhos } = (await pc('GET', '/api/pc')).j;
  await pc('POST', '/api/pc/remover', { id: aparelhos[0].id });
  assert.equal((await cel('GET', '/api/inicio')).s, 401);
});
