// Markdown mínimo, montado nó por nó: nada do que o Claude escreve vira HTML.
const el = (tag, classe, filhos = []) => {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  e.append(...[].concat(filhos));
  return e;
};

function linha(texto) {
  const saida = [];
  const re = /(`+)([\s\S]+?)\1|\*\*([\s\S]+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s)<>\]]+)|(?<![\w*])\*([^*\s][^*]*?)\*(?!\w)/g;
  let fim = 0;
  for (const m of texto.matchAll(re)) {
    if (m.index > fim) saida.push(texto.slice(fim, m.index));
    if (m[2]) saida.push(el('code', '', m[2]));
    else if (m[3]) saida.push(el('strong', '', linha(m[3])));
    else if (m[4] || m[6]) {
      const url = m[5] || m[6];
      if (/^https?:\/\//.test(url)) {
        const a = el('a', '', m[4] || url);
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        saida.push(a);
      } else saida.push(el('code', '', m[4])); // caminho de arquivo do PC: não abre no celular
    } else if (m[7]) saida.push(el('em', '', m[7]));
    fim = m.index + m[0].length;
  }
  if (fim < texto.length) saida.push(texto.slice(fim));
  return saida;
}

const celulas = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim());

export function formatar(texto) {
  const raiz = document.createDocumentFragment();
  const linhas = texto.split('\n');
  let i = 0;
  while (i < linhas.length) {
    const l = linhas[i];
    if (!l.trim()) { i++; continue; }
    const cerca = l.match(/^\s*(```+|~~~+)/);
    if (cerca) {
      const dentro = [];
      for (i++; i < linhas.length && !linhas[i].trim().startsWith(cerca[1]); i++) dentro.push(linhas[i]);
      i++;
      raiz.append(el('pre', '', el('code', '', dentro.join('\n'))));
      continue;
    }
    const titulo = l.match(/^(#{1,6})\s+(.*)/);
    if (titulo) { raiz.append(el('h3', '', linha(titulo[2]))); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { raiz.append(el('hr')); i++; continue; }
    if (/\|/.test(l) && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(linhas[i + 1] || '')) {
      const tabela = el('table', '', el('tr', '', celulas(l).map((c) => el('th', '', linha(c)))));
      for (i += 2; i < linhas.length && /\|/.test(linhas[i]); i++) tabela.append(el('tr', '', celulas(linhas[i]).map((c) => el('td', '', linha(c)))));
      raiz.append(el('div', 'tabela', tabela));
      continue;
    }
    const item = /^(\s*)([-*+]|\d+[.)])\s+(.*)/;
    if (item.test(l)) {
      const lista = el(/^\s*\d/.test(l) ? 'ol' : 'ul');
      if (lista.tagName === 'OL') lista.start = parseInt(l, 10) || 1;
      for (; i < linhas.length; i++) {
        const m = linhas[i].match(item);
        if (m) lista.append(el('li', m[1].length > 1 ? 'dentro' : '', linha(m[3])));
        else if (linhas[i].trim() && /^\s{2,}/.test(linhas[i]) && lista.lastChild) lista.lastChild.append(' ', ...linha(linhas[i].trim()));
        else break;
      }
      raiz.append(lista);
      continue;
    }
    const citacao = /^\s*>\s?/;
    const junto = [];
    const cita = citacao.test(l);
    for (; i < linhas.length && linhas[i].trim() && !/^\s*(```|~~~|#{1,6}\s|[-*+]\s|\d+[.)]\s)/.test(linhas[i]) && citacao.test(linhas[i]) === cita; i++) junto.push(linhas[i].replace(citacao, ''));
    if (!junto.length) junto.push(linhas[i++]);
    raiz.append(el(cita ? 'blockquote' : 'p', '', linha(junto.join('\n'))));
  }
  return raiz;
}
