import QRCode from 'qrcode';
import { cfg, chaveApi, DADOS, VERSAO } from './config.js';
import { enderecoDaRede, redeAberta } from './rede.js';
import { Acesso } from './acesso.js';
import { limparFotos } from './anexos.js';
import { Avisos } from './avisos.js';
import { criarApp } from './app.js';
import { Porteiro, abrirTunel } from './cloudflare.js';
import { appendFileSync, existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const agora = () => new Date().toLocaleTimeString('pt-BR');
// O registro também vai para um arquivo: quando a janela fecha, é ele que conta o motivo.
const arquivoRegistro = join(DADOS, 'remoto.log');
if (existsSync(arquivoRegistro) && statSync(arquivoRegistro).size > 300_000) writeFileSync(arquivoRegistro, '');
const registrar = (t) => {
  console.log(`[${agora()}] ${t}`);
  try { appendFileSync(arquivoRegistro, `[${new Date().toLocaleString('pt-BR')}] ${t}\n`); } catch { /* sem disco, segue só na janela */ }
};

const ip = process.env.REMOTO_IP || enderecoDaRede();
// O link privado só existe com o link.json completo: host, tunel, credenciais, equipe, aud e email.
// Faltou um campo, a entrada do link nem abre.
const arquivoLink = join(DADOS, 'link.json');
const link = existsSync(arquivoLink) ? JSON.parse(readFileSync(arquivoLink, 'utf8')) : null;
const comLink = Boolean(link && ['host', 'tunel', 'credenciais', 'equipe', 'aud', 'email'].every((k) => typeof link[k] === 'string' && link[k]));
const naRede = redeAberta(cfg.rede, comLink);
if (link && !comLink) registrar(`O link.json está incompleto: ${naRede ? 'sigo só na rede de casa' : 'nenhum celular entra'}.`);
if (!naRede) registrar(comLink ? 'Rede de casa fechada: o celular entra só pelo link.' : 'Rede de casa fechada no config.json.');
if (!ip && naRede) {
  console.error('Não achei a rede de casa. Conecte o PC ao Wi-Fi ou ao cabo e abra de novo.');
  process.exit(1);
}

const acesso = new Acesso(DADOS);
let fecharTunel = () => {};
let saindo = false;
// Marca de quem desligou por querer. Parou sem ela, foi queda, e o widget liga de novo.
const marca = join(DADOS, 'desligado');
rmSync(marca, { force: true });
const desligar = () => {
  if (saindo) return;
  saindo = true;
  registrar('Desligando.');
  try { writeFileSync(marca, ''); } catch { /* sem disco, desliga do mesmo jeito */ }
  setTimeout(() => {
    fecharTunel();
    app.fechar();
    setTimeout(() => process.exit(0), 600);
  }, 200);
};
limparFotos(join(DADOS, 'fotos'));
const app = criarApp({
  acesso, ip, desligar, registrar, dados: DADOS, tunel: async () => fecharTunel.conexoes?.() ?? null,
  ...(comLink ? { link: link.host, porteiro: new Porteiro(link), avisos: new Avisos({ pasta: DADOS, acesso, site: `https://${link.host}`, registrar }) } : {}),
});

// Escuta só nestes endereços, nunca em 0.0.0.0. O do link recebe apenas o túnel.
const entradas = [['pc', '127.0.0.1', cfg.porta]];
if (naRede) entradas.push(['rede', ip, cfg.porta]);
if (comLink) entradas.push(['link', '127.0.0.1', cfg.porta + 1]);
for (const [tipo, endereco, porta] of entradas) {
  const s = app.servidor(tipo);
  s.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `A porta ${porta} já está em uso. O Remoto já está aberto?` : e.message);
    fecharTunel();
    process.exit(1);
  });
  s.listen(porta, endereco, () => {
    if (tipo === 'link') fecharTunel = abrirTunel({ ...link, porta, pasta: DADOS, registrar });
  });
}
process.on('exit', () => fecharTunel());

for (const [sinal, motivo] of [['SIGHUP', 'A janela do Remoto foi fechada.'], ['SIGINT', 'Ctrl+C na janela.'], ['SIGTERM', 'O Windows ou outro programa pediu para fechar.']]) {
  process.on(sinal, () => { registrar(motivo); desligar(); });
}
process.on('uncaughtExceptionMonitor', (e) => registrar(`Caiu por erro: ${e.stack || e}`));
registrar(`Ligado, versão ${VERSAO}.`);
if (!chaveApi()) registrar('Falta a chave de API: dá para ver as sessões, mas não para conversar. Veja o passo 2 do README.');

console.log(`\n  ${cfg.nome} ${VERSAO}\n`);
console.log(`  No PC:      http://localhost:${cfg.porta}  (parear e desligar)`);
if (naRede) console.log(`  No celular: http://${ip}:${cfg.porta}  (mesma rede)`);
console.log(comLink ? `  De fora:    https://${link.host}\n` : '');
if (!acesso.aparelhos.length) {
  const { codigo } = acesso.gerarCodigo();
  console.log(await QRCode.toString(`${comLink ? `https://${link.host}` : `http://${ip}:${cfg.porta}`}/#parear=${codigo}`, { type: 'terminal', small: true }));
  console.log(`  Aponte a câmera do celular. Código: ${codigo.slice(0, 4)} ${codigo.slice(4)} (vale 5 minutos)\n`);
}
console.log('  Fechar esta janela desliga o acesso.\n');
