const $ = (s) => document.querySelector(s);
let relogio = null;

async function api(caminho, dados) {
  const r = await fetch(caminho, dados ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dados) } : {});
  const j = await r.json();
  if (!r.ok) throw new Error(j.erro);
  return j;
}

const data = (t) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function mostrar(aparelhos) {
  const ul = $('#aparelhos');
  ul.replaceChildren(...aparelhos.map((a) => {
    const li = document.createElement('li');
    const texto = document.createElement('div');
    const nome = document.createElement('strong');
    nome.textContent = a.nome;
    const visto = document.createElement('small');
    visto.textContent = `Último uso em ${data(a.visto)}`;
    texto.append(nome, visto);
    const b = document.createElement('button');
    b.className = 'Botao';
    b.textContent = 'Remover';
    b.onclick = async () => mostrar((await api('/api/pc/remover', { id: a.id })).aparelhos);
    li.append(texto, b);
    return li;
  }));
  if (!aparelhos.length) {
    const li = document.createElement('li');
    li.className = 'vazio';
    li.textContent = 'Nenhum celular pareado ainda.';
    ul.append(li);
  }
}

async function atualizar() {
  const d = await api('/api/pc');
  $('#endereco').textContent = d.endereco.replace(/^https?:\/\//, '');
  if (d.link) $('#como').textContent = 'Aponte a câmera do celular para o código. O link funciona de qualquer lugar e pede o seu e-mail na primeira vez.';
  mostrar(d.aparelhos);
  return d.aparelhos.length;
}

$('#gerar').onclick = async () => {
  const antes = await atualizar();
  const { codigo, vence, qr } = await api('/api/pc/codigo', {});
  $('#qr').src = qr;
  $('#qr').hidden = false;
  $('#codigo').textContent = `${codigo.slice(0, 4)} ${codigo.slice(4)}`;
  $('#gerar').textContent = 'Gerar outro código';
  clearInterval(relogio);
  const limpar = (texto) => {
    clearInterval(relogio);
    $('#qr').hidden = true;
    $('#codigo').textContent = texto;
    $('#prazo').textContent = '';
  };
  relogio = setInterval(async () => {
    const s = Math.round((vence - Date.now()) / 1000);
    if (s <= 0) return limpar('Código vencido');
    $('#prazo').textContent = `Vale por mais ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (s % 2 === 0 && (await atualizar()) > antes) limpar('Celular conectado');
  }, 1000);
};

$('#desligar').onclick = async () => {
  await api('/api/pc/desligar', {});
  clearInterval(relogio);
  document.querySelector('.PC').innerHTML = '<h1>Acesso desligado</h1><p class="apoio">Para ligar de novo, abra o arquivo Ligar Remoto na pasta do projeto.</p>';
};

atualizar();
