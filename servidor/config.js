// Ajustes (config.json) e caminhos. Os dados (aparelhos pareados) ficam fora do projeto.
import { readFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
export const VERSAO = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8')).version;
export const DADOS = process.env.REMOTO_DADOS || join(process.env.LOCALAPPDATA || RAIZ, 'Remoto');
mkdirSync(DADOS, { recursive: true });

const PADRAO = {
  nome: 'Remoto',
  cor: '#72ba91',
  porta: 4853,
  rede: 'auto', // 'auto': fecha a rede de casa quando o link está ligado. true deixa sempre aberta, false sempre fechada
  raizes: [],
  ignorar: [],
  modo: 'default',
  maximo_abertas: 4,
  fechar_parada_min: 30,
  esperar_resposta_min: 60,
};

export const cfg = { ...PADRAO, ...JSON.parse(readFileSync(join(RAIZ, 'config.json'), 'utf8')) };
// Entram direto nas telas, então só passa o que é seguro numa página.
cfg.nome = String(cfg.nome).replace(/[<>&"'`\\]/g, '').trim().slice(0, 30) || PADRAO.nome;
if (!/^#[0-9a-f]{6}$/i.test(cfg.cor)) cfg.cor = PADRAO.cor;
if (process.env.REMOTO_PORTA) cfg.porta = Number(process.env.REMOTO_PORTA);

// "bypassPermissions" fica de fora de propósito: pelo celular ninguém pula as aprovações.
export const MODOS = {
  default: 'Perguntar',
  acceptEdits: 'Aceitar edições',
  plan: 'Só planejar',
  auto: 'Automático',
};
if (!MODOS[cfg.modo]) cfg.modo = 'default';

// A documentação da Anthropic pede chave de API para ferramenta de terceiros feita com o Agent SDK.
// A chave fica numa variável só do Remoto, para não mudar o Claude Code que a pessoa já usa no PC.
export const chaveApi = () => (process.env.REMOTO_CHAVE_API || '').trim();
