/**
 * Indicadores operacionais ("Ao vivo agora").
 *
 * Duas partes separadas:
 *   - calcularMetricas: regra PRÓPRIA para transformar eventos de pedidos em tempos.
 *     Não reproduz fórmula da referência, que não é observável.
 *   - apresentarMetricas: o que aparece na tela e quando, conforme observado na referência.
 */

export type PedidoEvento = {
  id: string;
  tipo: "delivery" | "retirada" | "salao";
  cancelado?: boolean;
  agendado?: boolean;
  criadoEm?: string;
  aceitoEm?: string;
  prontoEm?: string;
  saiuEm?: string;
  entregueEm?: string;
};

export type MetricasDaLoja = {
  /** false = não exibir nada ao cliente. */
  mostrar: boolean;
  motivo?: "sem_dados" | "amostra_insuficiente" | "dados_atrasados";
  /** Acima da meta: avisa que a cozinha está cheia, sem números. */
  todoVapor?: boolean;
  janela?: "hora" | "dia";
  aceitacaoMin?: number;
  cozinhaMin?: number;
  esperaEntregadorMin?: number;
  entregaMin?: number;
  casaMin?: number;
  ultimoMin?: number;
  ultimoEm?: string;
  amostra?: number;
  atualizadoEm?: string;
  /** Origem do número, para o rótulo na tela nunca enganar. */
  natureza?: "medido" | "previsao" | "demonstracao";
};

export type OpcoesDeCalculo = {
  janelaMin?: number; // média móvel, padrão 60
  amostraMinima?: number; // padrão 3
  atrasoMaximoMin?: number; // sem pedido terminado há tanto tempo: não mostra. Padrão 30
  tempoMaximoMin?: number; // tempos acima disso são descartados como discrepantes. Padrão 180
  metaCozinhaMin?: number; // acima da meta: "a todo vapor"
};

const MIN = 60_000;
const dif = (a?: string, b?: string) => {
  if (!a || !b) return null;
  const d = (Date.parse(b) - Date.parse(a)) / MIN;
  return Number.isFinite(d) ? d : null;
};
const media = (v: number[]) =>
  v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
const arred = (v: number | null) =>
  v == null ? undefined : Math.max(1, Math.round(v));

export function calcularMetricas(
  pedidos: PedidoEvento[],
  agora: Date,
  o: OpcoesDeCalculo = {},
): MetricasDaLoja {
  const janela = o.janelaMin ?? 60;
  const amostraMinima = o.amostraMinima ?? 3;
  const atrasoMaximo = o.atrasoMaximoMin ?? 30;
  const tempoMaximo = o.tempoMaximoMin ?? 180;
  const t = agora.getTime();
  const valido = (d: number | null): d is number =>
    d != null && d >= 0 && d <= tempoMaximo;

  // Cancelados e agendados distorcem o tempo.
  const uteis = pedidos.filter(
    (p) => p.tipo === "delivery" && !p.cancelado && !p.agendado,
  );
  // Cada tempo vale pela hora em que terminou: cozinha pelo "pronto", entrega e
  // casa pela chegada. Um lado parado não esconde nem envelhece o outro.
  const terminados = (fim: "prontoEm" | "entregueEm") => {
    const hora = (p: PedidoEvento) => Date.parse(p[fim] ?? "");
    const lista = uteis
      .filter((p) => hora(p) <= t)
      .sort((x, y) => hora(y) - hora(x));
    const parado =
      lista.length > 0 && (t - hora(lista[0])) / MIN > atrasoMaximo;
    return {
      algum: lista.length > 0,
      parado,
      lista: parado ? [] : lista.filter((p) => (t - hora(p)) / MIN <= janela),
    };
  };
  const prontos = terminados("prontoEm");
  const entregues = terminados("entregueEm");
  if (!prontos.algum && !entregues.algum)
    return { mostrar: false, motivo: "sem_dados" };
  if (!prontos.lista.length && !entregues.lista.length)
    return { mostrar: false, motivo: "dados_atrasados" };

  const tempos = (
    lista: PedidoEvento[],
    f: (p: PedidoEvento) => number | null,
  ) => lista.map(f).filter(valido);
  const cozinha = tempos(prontos.lista, (p) =>
    dif(p.aceitoEm ?? p.criadoEm, p.prontoEm),
  );
  const total = tempos(entregues.lista, (p) => dif(p.criadoEm, p.entregueEm));
  if (cozinha.length < amostraMinima && total.length < amostraMinima)
    return {
      mostrar: false,
      motivo: "amostra_insuficiente",
      amostra: Math.max(cozinha.length, total.length),
    };

  const aceitacao = tempos(prontos.lista, (p) => dif(p.criadoEm, p.aceitoEm));
  const espera = tempos(prontos.lista, (p) => dif(p.prontoEm, p.saiuEm));
  const rota = tempos(entregues.lista, (p) => dif(p.saiuEm, p.entregueEm));
  const cozinhaMin =
    cozinha.length >= amostraMinima ? arred(media(cozinha)) : undefined;
  const ultimo = prontos.lista[0];
  const ultimoMin = arred(
    dif(ultimo?.aceitoEm ?? ultimo?.criadoEm, ultimo?.prontoEm),
  );

  return {
    mostrar: true,
    natureza: "medido",
    janela: "hora",
    todoVapor:
      o.metaCozinhaMin != null &&
      cozinhaMin != null &&
      cozinhaMin > o.metaCozinhaMin,
    aceitacaoMin: arred(media(aceitacao)),
    cozinhaMin,
    esperaEntregadorMin: arred(media(espera)),
    // "Entrega" só existe com pedidos que de fato saíram e chegaram
    entregaMin: rota.length >= amostraMinima ? arred(media(rota)) : undefined,
    casaMin: total.length >= amostraMinima ? arred(media(total)) : undefined,
    ultimoMin:
      cozinhaMin != null && ultimoMin != null && valido(ultimoMin)
        ? ultimoMin
        : undefined,
    ultimoEm: ultimo?.prontoEm,
    amostra: cozinhaMin != null ? cozinha.length : total.length,
    atualizadoEm: agora.toISOString(),
  };
}

export type VisaoDasMetricas = {
  /** Faixa do cartão recolhido. */
  faixa: string | null;
  faixaValor?: string;
  /** Quadro do cartão aberto. */
  quadro: null | {
    titulo: string;
    legenda: string;
    colunas: { rotulo: string; valor: string; destaque?: boolean }[];
    rodape?: { texto: string; valor: string };
  };
};

const TITULO: Record<NonNullable<MetricasDaLoja["natureza"]>, string> = {
  medido: "Ao vivo agora",
  previsao: "Previsão da casa",
  demonstracao: "Demonstração",
};

/** Loja fechada, sem dados ou sem nenhum tempo medido: não aparece nada. */
export function apresentarMetricas(
  m: MetricasDaLoja | undefined,
  lojaAberta: boolean,
): VisaoDasMetricas {
  if (
    !m ||
    !m.mostrar ||
    !lojaAberta ||
    !(m.todoVapor || Number(m.cozinhaMin) > 0 || Number(m.casaMin) > 0)
  )
    return { faixa: null, quadro: null };
  const natureza = m.natureza ?? "medido";
  if (m.todoVapor) return { faixa: "Cozinha a todo vapor agora", quadro: null };
  const faixa = m.ultimoMin
    ? "Último pedido pronto em"
    : m.cozinhaMin
      ? "Saindo da cozinha em"
      : "Na sua casa em";
  const faixaValor =
    m.ultimoMin || m.cozinhaMin
      ? `${m.ultimoMin || m.cozinhaMin} min`
      : `~${m.casaMin} min`;
  const colunas: { rotulo: string; valor: string; destaque?: boolean }[] = [];
  if (m.cozinhaMin)
    colunas.push({ rotulo: "Cozinha", valor: `${m.cozinhaMin} min` });
  if (m.entregaMin)
    colunas.push({ rotulo: "Entrega", valor: `${m.entregaMin} min` });
  if (m.casaMin)
    colunas.push({
      rotulo: "Na sua casa",
      valor: `~${m.casaMin} min`,
      destaque: true,
    });
  return {
    faixa,
    faixaValor,
    quadro: {
      titulo: TITULO[natureza],
      legenda:
        natureza === "medido"
          ? m.janela === "dia"
            ? "média de hoje"
            : "média da última hora"
          : "valores configurados",
      colunas,
      rodape: m.ultimoMin
        ? { texto: "Último pedido pronto em", valor: `${m.ultimoMin} min` }
        : undefined,
    },
  };
}
