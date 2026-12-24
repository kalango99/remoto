# Remoto: monte o seu app para usar o Claude do PC pelo celular

Este repositório é um ponto de partida. Você baixa, liga no seu PC, põe o seu nome e a sua cor e muda o que quiser, com a
ajuda de um agente. No fim, o app é seu.

<p>
  <img src="docs/pastas.png" width="250" alt="Tela inicial com as pastas e as sessões dentro de cada uma">
  <img src="docs/conversa.png" width="250" alt="Conversa com uma foto enviada e as mudanças nos arquivos">
  <img src="docs/aprovar.png" width="250" alt="Pedido de aprovação antes de apagar uma pasta">
</p>

O que já vem pronto:

- Você manda o pedido pelo celular e o Claude trabalha nas pastas do seu PC, mostrando comandos, mudanças e imagens.
- Antes de apagar, publicar, commitar ou mexer em senha, ele pergunta no celular.
- As pastas aparecem com as sessões dentro. Dá para buscar, fixar, renomear e continuar de onde parou.
- Foto e print vão junto com o pedido.
- Com o link, vira app na tela de início e avisa com a tela bloqueada.
- Se quiser, um widget no PC mostra se o acesso está ativo e quem está conectado.

Roda no seu PC, sem servidor de terceiros guardando as conversas. Com o PC desligado, não funciona.

**Por onde começar:** [veja funcionando](#veja-funcionando-antes), [monte o seu](#monte-com-um-agente) e
[deixe com a sua cara](#deixe-com-a-sua-cara).

> [!WARNING]
> Quem entra no Remoto manda no seu PC. Leia a parte de [segurança](#segurança) antes de ligar o link, e nunca abra a
> porta 4853 no roteador.

## Veja funcionando antes

Dá para experimentar sem chave de API e sem gastar. Com [Node](https://nodejs.org) e [Git](https://git-scm.com/download/win)
instalados, rode no PowerShell, uma linha por vez:

```powershell
git clone https://github.com/kalango99/remoto.git
cd remoto
npm.cmd ci
npm.cmd run demo
```

Aponte a câmera do celular para o QR, no mesmo Wi-Fi. As pastas e o Claude são de mentira, então pode tocar em tudo. Se o
Windows perguntar sobre o firewall, libere só **redes privadas**.

## O que precisa para o de verdade

- Windows 10 ou 11.
- [Node](https://nodejs.org) 22 ou mais novo e [Git](https://git-scm.com/download/win).
- Uma chave de API da Anthropic, do [Claude Console](https://platform.claude.com). O uso é cobrado por lá, à parte do plano do Claude.
- Para usar fora de casa: um domínio seu na [Cloudflare](https://dash.cloudflare.com).

## Monte com um agente

Cola este pedido inteiro no Claude Code, no Codex ou em outro agente que mexa no seu PC:

```text
Quero construir o meu app para falar com o Claude pelo celular, neste PC com Windows, partindo deste projeto:
https://github.com/kalango99/remoto

Regras:
1. Clone o repositório, leia o AGENTS.md, o README.md e os arquivos da pasta servidor, e me diga em poucas
   frases o que ele faz. Só depois instale.
2. Antes de instalar qualquer programa (Node, Git, cloudflared), me diga o que falta e espere o meu ok.
3. Rode npm ci, npm test e a demonstração (npm run demo), para eu ver no celular antes de configurar qualquer coisa.
4. Pergunte que nome e que cor eu quero no meu app e ponha no config.json.
5. Não peça, não leia e não escreva a minha chave de API. Me explique como criar a variável REMOTO_CHAVE_API e espere eu
   dizer que está pronto.
6. Pergunte em quais pastas ficam os meus projetos e ponha em "raizes", no config.json.
7. Se algo falhar, pare e me mostre.
8. Não abra porta no roteador, não mexa no firewall e não faça nada abrir sozinho com o Windows.
9. Faça primeiro funcionar na rede de casa e espere eu confirmar no celular.
10. Pergunte se eu quero o link para usar fora de casa. Se sim, siga o README na ordem: primeiro o login na frente (Access),
   depois o túnel. Senha, código e aceite de termos sou eu que faço.
11. Crie um atalho para o "Ligar Remoto.cmd" na minha Área de Trabalho e me explique como ligar e desligar.
12. No fim, pergunte o que eu quero mudar ou acrescentar, e construa uma coisa por vez comigo.
```

## Monte à mão

### 1. Baixe

Se já rodou a demonstração, use a mesma pasta. Se não, no PowerShell:

```powershell
git clone https://github.com/kalango99/remoto.git
cd remoto
```

### 2. Guarde a chave de API

No menu Iniciar, procure por **Editar as variáveis de ambiente para a sua conta**. Crie uma nova, com o nome
`REMOTO_CHAVE_API` e a sua chave no valor. Vale pôr um limite de gasto no Claude Console.

A variável é só do Remoto: o Claude Code que você já usa no PC continua como está.

### 3. Diga onde ficam as suas pastas

No `config.json`, em `raizes`, ponha as pastas que guardam os seus projetos. Use a barra normal:

```json
"raizes": ["C:/Users/voce/Projetos"]
```

Cada pasta de dentro vira um projeto na tela. As que já têm sessão do Claude Code aparecem sozinhas.

### 4. Ligue

Abra o **Ligar Remoto.cmd**. Na primeira vez ele instala o que falta. Se o Windows perguntar sobre o firewall, libere só
**redes privadas**.

Na página que abrir, clique em **Gerar código** e aponte a câmera do celular, que precisa estar no mesmo Wi-Fi. O código vale
5 minutos, para um aparelho.

Deixe a janela preta aberta: fechar desliga tudo.

## Usar fora de casa, com o seu link

São duas barreiras: a Cloudflare só deixa passar o seu e-mail, e o Remoto só atende o celular que você pareou. O login vem
**antes** do túnel, para o endereço nunca ficar aberto. Troque `remoto.seudominio.com` e o e-mail pelos seus.

### 1. Ponha o login na frente

No [painel da Cloudflare](https://dash.cloudflare.com), abra **Zero Trust** e escolha o plano Free, se ainda não usa.

1. Em **Integrations > Identity providers**, adicione **One-time PIN**. É o código que chega por e-mail.
2. Em **Access controls > Applications**, crie uma aplicação **Self-hosted**, com destino **Public DNS**.
3. No destino, ponha o subdomínio `remoto` e o seu domínio.
4. Crie uma política com a ação **Allow** e, em **Include**, **Emails** com o seu e-mail, e só ele.
5. Escolha a duração da sessão. Mais curta pede o código mais vezes; mais longa deixa um celular perdido com acesso por
   mais tempo.

### 2. Crie o túnel

```powershell
winget install Cloudflare.cloudflared
```

Abra outro PowerShell e rode uma linha por vez. A primeira abre o navegador para você autorizar o seu domínio:

```powershell
cloudflared tunnel login
cloudflared tunnel create --credentials-file "$env:LOCALAPPDATA\Remoto\tunel.json" remoto
cloudflared tunnel route dns remoto remoto.seudominio.com
```

### 3. Ligue o link

Na pasta do Remoto:

```powershell
npm.cmd run link -- remoto.seudominio.com voce@exemplo.com
```

Ele confere se o login está mesmo na frente. Se não estiver, avisa e não liga nada. Deu certo, feche e abra o **Ligar
Remoto**: o QR passa a apontar para o link, que funciona no 4G.

Com o link ligado, a entrada pela rede de casa fecha sozinha, porque ela não tem criptografia. Pareie o celular de novo, agora
pelo link. Se precisar das duas, ponha `"rede": true` no `config.json`.

### 4. Ponha na tela de início

No iPhone, abra o link no Safari, pareie e toque em **Instalar na tela de início**. O app do ícone entra sozinho no PC, uma
vez, nos 30 minutos seguintes. Dentro dele, toque em **Ligar os avisos**.

No Android, os avisos ligam direto no Chrome, e o menu do navegador instala o app.

O aviso chega quando o Claude termina ou precisa de você, só com o nome da sessão e da pasta. Vale para as conversas abertas
pelo celular.

## Rode sem janela, com um widget (opcional)

O normal é a janela preta: aberta, o acesso está ligado; fechada, desligado. Se preferir que ele ligue com o Windows, sem
janela, feche o Remoto e rode na pasta do projeto:

```powershell
npm.cmd run widget
```

Aparece um cartão no canto da área de trabalho, com o seu nome e a sua cor, que mostra se o acesso está ativo e quem está
conectado. O Windows também avisa quando alguém entra ou quando um aparelho novo é pareado. Clique no cartão para abrir o
painel; o botão direito liga e desliga. Se o Remoto cair, ele volta sozinho.

Para tirar: `npm.cmd run widget -- -Remover`. Pense antes de instalar: com ele, o PC fica acessível sempre que estiver ligado.

## Deixe com a sua cara

No `config.json`, mude o nome e a cor. Os outros tons saem dela:

```json
"nome": "Meu Claude",
"cor": "#6aa8ff"
```

O ícone são dois arquivos em `web/`: `icone.png`, de 512 x 512, e `icone.svg`. Troque antes de instalar na tela de início,
porque o celular guarda o ícone. Depois feche e abra o **Ligar Remoto**.

## Continue construindo

Abra a pasta do projeto no seu agente. O [`AGENTS.md`](AGENTS.md) já explica a ele onde fica cada coisa e o que não pode
afrouxar. Alguns pedidos para começar:

| Ideia | Pedido para colar |
|---|---|
| Pedidos prontos | Crie botões com os pedidos que eu mais repito em cada pasta. Pergunte quais são. |
| Do seu jeito | Mude como o Claude me responde no celular: quero respostas mais curtas e em tópicos. |
| Suas regras | Quero que ele também pergunte antes de mexer nestas pastas. Pergunte quais, ajuste o risco.js e crie os testes. |
| Aviso do PC | Avise no celular também quando terminar uma sessão que eu abri no próprio PC. |
| Resumo do dia | Crie uma tela com o que foi feito hoje em cada pasta, a partir das sessões salvas. |
| Outro sistema | Adapte para o meu Mac ou Linux. Hoje só foi feito e testado no Windows. |

## Segurança

- **A trava não é um isolamento.** Ela reconhece o texto do comando e pergunta antes. Um script do projeto que apague algo por
  dentro passa. As regras estão em [`servidor/risco.js`](servidor/risco.js), e você pode acrescentar as suas.
- **Não existe modo sem aprovação** pelo celular, de propósito.
- **Perdeu o celular?** Abra `http://localhost:4853` no PC e remova o aparelho.
- **Não compartilhe** a pasta `%LOCALAPPDATA%\Remoto`: ela tem a chave do túnel e a lista de aparelhos. O `npm run link` já deixa
  a pasta só para o seu usuário, os administradores e o Windows.
- **Na rede de casa, sem o link, a conexão não é criptografada.** Use só em Wi-Fi seu. Com o link, essa entrada fecha.
- **Veja quem entrou:** cada conexão e cada aparelho novo ficam em `%LOCALAPPDATA%\Remoto\remoto.log`.
- **As conversas vão para a Anthropic**, como em qualquer uso do Claude, e o link passa pela Cloudflare. O aviso passa cifrado
  pela Apple, pelo Google ou pela Mozilla.
- **As fotos mandadas do celular** ficam no PC por 30 dias, em `%LOCALAPPDATA%\Remoto\fotos`.

## Deu problema

| O que acontece | O que fazer |
|---|---|
| O celular não abre o endereço do QR | Confira se está no mesmo Wi-Fi, e não no 4G. Em **Configurações > Rede**, a rede precisa ser **Privada** |
| O login passa e depois dá erro | O Remoto está fechado no PC. Abra o **Ligar Remoto.cmd** |
| "Falta a chave de API" | Crie a `REMOTO_CHAVE_API`, feche a janela preta e abra de novo |
| O aviso não chega | No iPhone, só funciona pelo app da tela de início. Desligue e ligue os avisos no menu |
| O endereço da rede de casa parou de abrir | É o esperado com o link ligado. Use o link, ou `"rede": true` no `config.json` |
| Fechou sozinho | O motivo fica em `%LOCALAPPDATA%\Remoto\remoto.log` |

## Créditos

Feito por [Marcos Kalango](https://marcoskalango.com), sobre o Claude Agent SDK. Não é um produto da Anthropic nem da
Cloudflare. A licença [MIT](LICENSE) deixa usar, mudar e publicar a sua versão, mantendo o aviso de autoria do arquivo; as fontes Manrope e DM Sans são OFL, com as licenças em `web/fontes/`.
