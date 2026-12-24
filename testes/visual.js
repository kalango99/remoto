// Abre o app com um Claude e pastas de mentira, sem chave e sem gastar: npm run demo
// Com REMOTO_IP=127.0.0.1 o navegador trata como endereço seguro, e valem o modo app e os avisos.
// Imprime o endereço já com um código de pareamento. Fecha sozinho em 20 minutos.
import { casa, criarPasta, criarSessao } from './casa.js';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import QRCode from 'qrcode';
import { Acesso } from '../servidor/acesso.js';
import { Avisos } from '../servidor/avisos.js';
import { criarApp } from '../servidor/app.js';
import { enderecoDaRede } from '../servidor/rede.js';
import { falso } from './falso.js';

const loja = criarPasta('Seu PC', 'Documentos', 'Projetos', 'Loja de skate');
const s = ['Banner da página inicial', 'Erro no carrinho', 'Fotos dos produtos', 'Texto da entrega'].map((t) => criarSessao(loja, t));
const cafe = criarPasta('Seu PC', 'Documentos', 'Projetos', 'Site do café');
for (const t of ['Cardápio em duas colunas', 'Mapa e horário']) criarSessao(cafe, t);
criarPasta('Seu PC', 'Documentos', 'Projetos', 'Portfólio');
criarSessao(criarPasta('Seu PC', 'Documentos', 'Projetos', 'Portfólio'), 'Página de contato');
for (const [n, status] of [[0, 'busy'], [1, 'idle']]) writeFileSync(join(casa, 'sessions', `${n}.json`), JSON.stringify({ pid: process.pid, sessionId: s[n], status }));

const porta = 48532;
const ip = process.env.REMOTO_IP || enderecoDaRede();
const dados = process.env.REMOTO_DADOS || mkdtempSync(join(tmpdir(), 'remoto-')); // com pasta fixa, religar mantém o pareamento
const acesso = new Acesso(dados);
const avisos = new Avisos({ pasta: dados, acesso, site: 'https://exemplo.com', enviar: async (_a, corpo) => console.log('aviso', corpo) });
const app = criarApp({ acesso, ip, porta, avisos, dados, query: falso, desligar: () => process.exit(0), registrar: console.log });
if (ip !== '127.0.0.1') app.servidor('pc').listen(porta, '127.0.0.1');
app.servidor('rede').listen(porta, ip);
const site = `http://${ip}:${porta}/#parear=${acesso.gerarCodigo().codigo}`;
console.log(await QRCode.toString(site, { type: 'terminal', small: true }));
console.log(`  Demonstração, com um Claude de mentira. Aponte a câmera do celular (mesmo Wi-Fi) ou abra no PC:\n  ${site}\n\n  Experimente pedir "muda o botão", "apaga a pasta" ou "faz uma pergunta". Ctrl+C fecha.\n`);
setTimeout(() => process.exit(0), 20 * 60_000);
