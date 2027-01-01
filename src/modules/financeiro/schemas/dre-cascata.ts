import type { Dre, GrupoDre } from "./dre";

/**
 * A CASCATA DO RESULTADO — as linhas da DRE, na ordem em que se lê, prontas
 * para a tela.
 *
 * O CMV vem de FORA (do Estoque). Enquanto ele não chega, as linhas que
 * dependem dele — lucro bruto, resultado operacional e resultado — ficam
 * `null`. Calcular "como se o CMV fosse zero" mostraria um lucro que não
 * existe, com cara de número de verdade.
 */

export type CmvDaDre = {
  centavos: number | null;
  tipo: "REAL" | "ESTIMADO" | "INDISPONIVEL";
  rotulo: string;
} | null;

export type LinhaDaCascata = {
  chave: string;
  rotulo: string;
  /** "soma" abre ou fecha um bloco; "menos" é subtraída; "cmv" vem do Estoque. */
  tipo: "soma" | "menos" | "cmv";
  /** Em reais. `null` = não dá para calcular (falta o CMV). */
  valor: number | null;
  /** Sobre a receita bruta. */
  percentual: number | null;
  /** O mesmo valor no período anterior; `null` quando não há como comparar. */
  anterior: number | null;
  /** O grupo do resultado que forma a linha, para o link dos lançamentos. */
  grupoDre?: GrupoDre;
  filhos?: {
    categoria: string;
    valor: number;
    percentual: number | null;
    anterior: number | null;
  }[];
};

const arredondar = (v: number) => Math.round(v * 100) / 100;
const pct = (v: number | null, receita: number) =>
  v === null || receita <= 0 ? null : Math.round((v / receita) * 1000) / 10;

/**
 * @param atual    DRE do período, montada com CMV zero
 * @param anterior DRE do período anterior, idem
 * @param cmv      o CMV do período, do Estoque; `null` = ainda não ligado
 */
export function montarCascata(
  atual: Dre,
  anterior: Dre,
  cmv: CmvDaDre,
): LinhaDaCascata[] {
  const receita = atual.receitaBruta;
  const cmvReais =
    cmv && cmv.centavos !== null && cmv.tipo !== "INDISPONIVEL"
      ? cmv.centavos / 100
      : null;
  const menosCmv = (v: number) =>
    cmvReais === null ? null : arredondar(v - cmvReais);
  const linha = (
    chave: string,
    rotulo: string,
    tipo: LinhaDaCascata["tipo"],
    valor: number | null,
    antes: number | null,
    extra: Partial<LinhaDaCascata> = {},
  ): LinhaDaCascata => ({
    chave,
    rotulo,
    tipo,
    valor,
    percentual: pct(valor, receita),
    anterior: antes,
    ...extra,
  });
  const filhos = (
    linhas: Dre["blocoReceita"]["linhas"],
    antes: Dre["blocoReceita"]["linhas"],
  ) =>
    linhas.map((l) => ({
      ...l,
      anterior: antes.find((a) => a.categoria === l.categoria)?.valor ?? null,
    }));

  return [
    linha("receita", "Receita bruta", "soma", receita, anterior.receitaBruta, {
      grupoDre: "RECEITA",
      filhos: filhos(atual.blocoReceita.linhas, anterior.blocoReceita.linhas),
    }),
    linha(
      "deducoes",
      "Deduções sobre a venda",
      "menos",
      atual.deducoes,
      anterior.deducoes,
      {
        grupoDre: "DEDUCAO",
        filhos: filhos(
          atual.blocoDeducoes.linhas,
          anterior.blocoDeducoes.linhas,
        ),
      },
    ),
    linha(
      "receita-liquida",
      "Receita líquida",
      "soma",
      atual.receitaLiquida,
      anterior.receitaLiquida,
    ),
    // O CMV do período anterior não chega por aqui: sem comparação.
    linha("cmv", "CMV", "cmv", cmvReais, null),
    linha(
      "lucro-bruto",
      "Lucro bruto",
      "soma",
      menosCmv(atual.lucroBruto),
      null,
    ),
    ...atual.despesas.map((bloco) => {
      const antes = anterior.despesas.find((b) => b.grupo === bloco.grupo);
      return linha(
        bloco.grupo.toLowerCase(),
        bloco.rotulo,
        "menos",
        bloco.total,
        antes?.total ?? null,
        {
          grupoDre: bloco.grupo,
          filhos: filhos(bloco.linhas, antes?.linhas ?? []),
        },
      );
    }),
    linha(
      "resultado-operacional",
      "Resultado operacional",
      "soma",
      menosCmv(atual.resultadoOperacional),
      null,
    ),
    linha(
      "financeiras",
      "Financeiras",
      "menos",
      atual.financeiras,
      anterior.financeiras,
      { grupoDre: "FINANCEIRA" },
    ),
    linha(
      "resultado",
      "Resultado do período",
      "soma",
      menosCmv(atual.resultado),
      null,
    ),
  ];
}

/** O mês de um dia: primeiro e último dia, "AAAA-MM-DD". */
export function mesDe(dia: string): { de: string; ate: string } {
  const [ano, mes] = dia.split("-").map(Number);
  const fim = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
  return { de: `${dia.slice(0, 7)}-01`, ate: fim };
}

/**
 * O período de comparação: mês cheio compara com o mês anterior cheio;
 * qualquer outro intervalo, com o intervalo de mesmo tamanho logo antes.
 */
export function periodoAnterior(de: string, ate: string) {
  const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  const mes = mesDe(de);
  if (mes.de === de && mes.ate === ate) return mesDe(iso(ms(de) - 86400000));
  const dias = Math.round((ms(ate) - ms(de)) / 86400000) + 1;
  return { de: iso(ms(de) - dias * 86400000), ate: iso(ms(de) - 86400000) };
}
