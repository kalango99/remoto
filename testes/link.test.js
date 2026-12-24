import './casa.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { redeAberta } from '../servidor/rede.js';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { configurar, lerLogin, protegerPasta } from '../servidor/configurar-link.js';

const AUD = 'a'.repeat(64);
const login = `https://equipe.cloudflareaccess.com/cdn-cgi/access/login/remoto.exemplo.com?kid=${AUD}&redirect_url=%2F`;
const responde = (location) => async () => ({ headers: new Headers(location ? { location } : {}) });

test('só aceita o login da Cloudflare, para este endereço', () => {
  assert.deepEqual(lerLogin(login, 'remoto.exemplo.com'), { equipe: 'equipe.cloudflareaccess.com', aud: AUD });
  assert.equal(lerLogin(login, 'outro.exemplo.com'), null);
  assert.equal(lerLogin(login.replace('cloudflareaccess.com', 'cloudflareaccess.com.golpe.com'), 'remoto.exemplo.com'), null);
  assert.equal(lerLogin(null, 'remoto.exemplo.com'), null);
});

test('sem login na frente, não grava o link', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'remoto-'));
  await assert.rejects(configurar('remoto.exemplo.com', 'eu@exemplo.com', { pasta, buscar: responde(login) }), /Falta a chave do túnel/);
  writeFileSync(join(pasta, 'tunel.json'), JSON.stringify({ TunnelID: 't1' }));
  await assert.rejects(configurar('remoto.exemplo.com', 'eu@exemplo.com', { pasta, buscar: responde(null) }), /sem pedir login/);
  await assert.rejects(configurar('remoto', 'eu', { pasta, buscar: responde(login) }), /Use assim/);
  assert.equal(existsSync(join(pasta, 'link.json')), false);
  await configurar('https://Remoto.exemplo.com/', 'eu@exemplo.com', { pasta, buscar: responde(login) });
  const link = JSON.parse(readFileSync(join(pasta, 'link.json'), 'utf8'));
  assert.deepEqual([link.host, link.tunel, link.aud, link.email], ['remoto.exemplo.com', 't1', AUD, 'eu@exemplo.com']);
});

test('com o link ligado, a rede de casa fecha, a não ser que a pessoa peça', () => {
  assert.equal(redeAberta('auto', false), true);
  assert.equal(redeAberta('auto', true), false);
  assert.equal(redeAberta(undefined, true), false);
  assert.equal(redeAberta(true, true), true);
  assert.equal(redeAberta(false, false), false);
});

test('a pasta da chave fica só para a pessoa, e continua gravável', { skip: process.platform !== 'win32' }, () => {
  const pasta = mkdtempSync(join(tmpdir(), 'remoto-'));
  writeFileSync(join(pasta, 'antes.json'), '1');
  assert.equal(protegerPasta(pasta), true);
  writeFileSync(join(pasta, 'depois.json'), '2');
  for (const f of ['antes.json', 'depois.json']) {
    assert.ok(readFileSync(join(pasta, f), 'utf8'));
    const linhas = execFileSync('icacls', [join(pasta, f)], { encoding: 'latin1' }).split('\n').filter((l) => /:\(/.test(l));
    assert.equal(linhas.length, 3, f);
  }
});
