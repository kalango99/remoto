// Quem pode entrar: o PC gera um código de uso único, o celular troca o código por uma chave própria.
// No disco fica só o resumo (SHA-256) da chave, nunca a chave.
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sem I, L, O, 0 e 1, que se confundem
const VALIDADE = 5 * 60 * 1000;
const TENTATIVAS = 5;
const INSTALACAO = 30 * 60 * 1000;
export const DIAS = 90;

const resumo = (t) => createHash('sha256').update(t).digest('hex');
const iguais = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export class Acesso {
  constructor(pasta, agora = Date.now) {
    this.arquivo = join(pasta, 'aparelhos.json');
    this.agora = agora;
    this.codigo = null;
    this.aparelhos = existsSync(this.arquivo) ? JSON.parse(readFileSync(this.arquivo, 'utf8')) : [];
  }

  salvar() {
    writeFileSync(this.arquivo + '.novo', JSON.stringify(this.aparelhos, null, 2));
    renameSync(this.arquivo + '.novo', this.arquivo);
  }

  gerarCodigo() {
    let v = '';
    for (let i = 0; i < 8; i++) v += LETRAS[randomInt(LETRAS.length)];
    this.codigo = { valor: v, vence: this.agora() + VALIDADE, erros: 0 };
    return { codigo: v, vence: this.codigo.vence };
  }

  parear(codigo, nome) {
    const c = this.codigo;
    if (!c || this.agora() > c.vence) {
      this.codigo = null;
      return null;
    }
    const dado = String(codigo || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!iguais(resumo(dado), resumo(c.valor))) {
      if (++c.erros >= TENTATIVAS) this.codigo = null;
      return null;
    }
    this.codigo = null; // vale uma vez só
    return this.registrar(nome);
  }

  /** Um aparelho já pareado abre a vaga; o app instalado na tela de início entra por ela, uma vez. */
  abrirInstalacao() {
    this.instalacao = this.agora() + INSTALACAO;
    return { vence: this.instalacao };
  }

  instalar(nome) {
    if (!this.instalacao || this.agora() > this.instalacao) return null;
    this.instalacao = 0;
    return this.registrar(nome);
  }

  registrar(nome) {
    const chave = randomBytes(32).toString('base64url');
    const aparelho = {
      id: randomBytes(6).toString('hex'),
      nome: String(nome || 'Celular').slice(0, 40),
      resumo: resumo(chave),
      criado: this.agora(),
      visto: this.agora(),
    };
    this.aparelhos.push(aparelho);
    this.salvar();
    return { chave, aparelho };
  }

  reconhecer(chave) {
    if (!chave) return null;
    const r = resumo(chave);
    const a = this.aparelhos.find((x) => iguais(x.resumo, r));
    if (!a || this.agora() - a.visto > DIAS * 864e5) return null; // vence só o aparelho parado
    if (this.agora() - a.visto > 60_000) {
      a.visto = this.agora();
      this.salvar();
    }
    return a;
  }

  remover(id) {
    const antes = this.aparelhos.length;
    this.aparelhos = this.aparelhos.filter((a) => a.id !== id);
    if (this.aparelhos.length !== antes) this.salvar();
    return this.aparelhos.length !== antes;
  }

  guardarAviso(id, aviso) {
    const a = this.aparelhos.find((x) => x.id === id);
    if (!a) return;
    if (aviso) a.aviso = aviso; else delete a.aviso;
    this.salvar();
  }

  listar() {
    return this.aparelhos.map(({ id, nome, criado, visto }) => ({ id, nome, criado, visto }));
  }
}
