# Guia para o agente que vai mexer aqui

Este repositório é um ponto de partida: a pessoa clona, liga no PC dela e transforma no app dela. Seu trabalho é ajudar nisso.
Fale português simples, porque muita gente que chega aqui não programa.

## O que é

Um servidor Node que roda no PC da pessoa e um app web que abre no celular dela. O servidor conversa com o Claude pelo Claude
Agent SDK, nas pastas do PC. Não há framework nem etapa de build: mudou um arquivo de `web/` ou `servidor/`, feche e abra o
`Ligar Remoto.cmd`.

## Comandos

| Comando | Para quê |
|---|---|
| `npm ci` | Instalar as dependências, nas versões travadas |
| `npm run demo` | Ver o app com um Claude e pastas de mentira. Não pede chave e não gasta |
| `npm test` | Testar tudo com um `~/.claude` de mentira. Rode antes e depois de cada mudança |
| `npm start` | Ligar de verdade, igual ao `Ligar Remoto.cmd` |
| `npm run link -- remoto.dominio.com email` | Ligar o link para fora de casa, depois do login na Cloudflare |
| `npm run widget` | Opcional: ligar com o Windows, sem janela, com o widget. `npm run widget -- -Remover` desfaz |

## Onde fica cada coisa

| Quer mudar | Arquivo |
|---|---|
| Nome, cor, pastas, modo inicial | `config.json` |
| Ícone do celular | `web/icone.png` (512 x 512, sem transparência) e `web/icone.svg` |
| Aparência | `web/app.css`: a cor sai de `--cor`, que vem do `config.json` |
| Telas e botões do app | `web/app.js`: `telaInicio`, `telaProjeto`, `telaConversa`, `menu`, `compositor` |
| Página que abre no PC | `web/pc.html` e `web/pc.js` |
| Como o Claude responde no celular | `INSTRUCOES`, em `servidor/conversa.js` |
| O que ele precisa perguntar antes de fazer | `servidor/risco.js` |
| Texto dos passos e dos pedidos de aprovação | `servidor/textos.js` e `servidor/passos.js` |
| Rotas entre o celular e o PC | `servidor/app.js`, em `rotaCelular` |
| Aviso com a tela bloqueada | `servidor/avisos.js` e `web/sw.js` |
| Quem está conectado | `servidor/presenca.js` |
| Widget e notificação do PC | `pc/widget.ps1`; o instalador é `pc/instalar.ps1` (salve os dois em UTF-8 com BOM) |
| Fotos mandadas do celular | `servidor/anexos.js` |
| Pastas e sessões salvas | `servidor/projetos.js` |

Uma função nova costuma ter três partes: rota em `servidor/app.js`, tela em `web/app.js` e teste em `testes/`. O Claude de
mentira dos testes está em `testes/falso.js`.

## O que não se afrouxa

Quem entra neste app manda no PC da pessoa. Se ela pedir algo que esbarre nestas regras, explique o risco antes e proponha
outro caminho:

- O servidor escuta só em `127.0.0.1` e no IP da rede de casa, nunca em `0.0.0.0`. Não abra porta no roteador.
- Com o link ligado, a rede de casa fecha (`"rede": "auto"`). Ela não tem criptografia: só reabra se a pessoa pedir, sabendo disso.
- Quem está conectado só aparece para o PC (`/api/pc/presenca`), nunca para o celular.
- Não instale o widget nem a inicialização com o Windows sem a pessoa pedir.
- Toda rota do celular exige aparelho pareado. Rota nova entra depois dessa conferência, em `rotaCelular`.
- O link só liga com o login da Cloudflare na frente, conferido em `servidor/cloudflare.js`.
- Host e origem de cada pedido são conferidos. A página não carrega nada de outros sites.
- A trava de `servidor/risco.js` vale em todo modo. Não existe modo sem aprovação.
- Chave de API, túnel e aparelhos ficam fora da pasta do projeto. Não peça a chave, não leia, não escreva em arquivo.

## Como trabalhar

1. Rode `npm test` antes de mexer. Se já falhar, conte e pare.
2. Faça uma mudança por vez e mostre o resultado na demonstração.
3. Dependência nova só com o ok da pessoa e versão exata.
4. Antes de publicar a versão dela no GitHub, confira se não vai junto caminho pessoal, e-mail, domínio ou chave.
