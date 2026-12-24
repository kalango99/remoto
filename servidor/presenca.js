// Quem está com o app aberto agora, para o widget e as notificações do PC.
const FOLGA = 20_000; // trocar de rede ou de aba derruba a conexão por segundos: não é sair
const NOVA = 5 * 60_000; // voltar antes disso é a mesma visita, não avisa de novo

export class Presenca {
  constructor({ registrar = () => {}, agora = Date.now } = {}) {
    Object.assign(this, { registrar, agora, gente: new Map(), novidades: [] });
  }

  /** O que merece notificação no PC. O horário serve de número: nunca repete nem volta. */
  novidade(titulo, texto) {
    const t = Math.max(this.agora(), (this.novidades.at(-1)?.t || 0) + 1);
    this.novidades = [...this.novidades, { t, titulo, texto }].slice(-20);
  }

  /** Chame ao abrir a conexão ao vivo. Devolve a função que registra a saída. */
  entrar({ id, nome }, tipo) {
    let p = this.gente.get(id);
    if (!p || (!p.abertas && this.agora() - p.saiu > NOVA)) {
      p = { desde: this.agora(), abertas: 0 };
      this.gente.set(id, p);
      const por = tipo === 'link' ? 'pelo link' : 'pela rede de casa';
      this.registrar(`${nome} conectou ${por}.`);
      this.novidade(`${nome} conectou`, `Acesso remoto ${por}.`);
    }
    Object.assign(p, { nome, tipo });
    p.abertas++;
    let saiu = false;
    return () => {
      if (saiu) return;
      saiu = true;
      p.abertas--;
      p.saiu = this.agora();
    };
  }

  esquecer(id) { this.gente.delete(id); }

  listar() {
    return [...this.gente.values()]
      .filter((p) => p.abertas || this.agora() - p.saiu < FOLGA)
      .map(({ nome, tipo, desde }) => ({ nome, tipo, desde }));
  }
}
