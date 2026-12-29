import { dataValida } from "./vendas";

export const SECOES = {
  valores: "Valores e turnos",
  produtos: "Produtos",
  delivery: "Delivery",
  salao: "Salão",
  pagamentos: "Pagamentos",
  lancamentos: "Lançamentos",
} as const;
export type Secao = keyof typeof SECOES;
export const MAX_DIAS_RELATORIO = 92;
export const MODALIDADES: Record<number, string> = {
  1: "Entrega",
  2: "Balcão",
  3: "Salão",
  4: "Ficha",
};
export const SEM_CANAL = "sem-canal";

export function periodoRelatorio(de: string, ate: string) {
  if (
    !dataValida(de) ||
    !dataValida(ate) ||
    de > ate ||
    (Date.parse(ate) - Date.parse(de)) / 86400000 >= MAX_DIAS_RELATORIO
  )
    throw new Error(
      `Informe datas válidas, em ordem, com até ${MAX_DIAS_RELATORIO} dias.`,
    );
}

export type LinhaRelatorio = {
  totalCentavos: number;
  cancelada: boolean;
  modalidade: number | null;
  origem: string | null;
  complemento: {
    turnoNome: string | null;
    descontoCentavos: number | null;
    acrescimoCentavos: number | null;
    entregaCentavos: number | null;
    servicoCentavos: number | null;
    entregaPor: string | null;
    bairro: string | null;
    entregadorId: string | null;
    entregadorNome: string | null;
    mesaId: string | null;
    comandaId: string | null;
    clientesMesa: number | null;
    qtdPagamentos: number | null;
    diferencaPagamentos: number | null;
    blocosRecusados: string[];
    pagamentos: { forma: string | null; valorCentavos: number }[];
    transacoes: {
      tipo: string;
      valorCentavos: number;
      aprovada: boolean | null;
      cancelada: boolean | null;
    }[];
  } | null;
};
type Complemento = NonNullable<LinhaRelatorio["complemento"]>;

export type Filtros = { turno?: string; canal?: string; modalidade?: string };
export function filtrar<T extends LinhaRelatorio>(linhas: T[], f: Filtros) {
  return linhas.filter(
    (l) =>
      (!f.turno || l.complemento?.turnoNome === f.turno) &&
      (!f.canal ||
        (f.canal === SEM_CANAL ? !l.origem : l.origem === f.canal)) &&
      (!f.modalidade || String(l.modalidade) === f.modalidade),
  );
}
const ordenados = (valores: (string | null | undefined)[]) =>
  [...new Set(valores.filter((v): v is string => !!v))].sort((a, b) =>
    a.localeCompare(b, "pt-BR"),
  );
export const opcoes = (linhas: LinhaRelatorio[]) => ({
  turnos: ordenados(linhas.map((l) => l.complemento?.turnoNome)),
  canais: ordenados(linhas.map((l) => l.origem)),
});

export type Apurado = { centavos: number; informadas: number };
/** Soma só o que foi informado e conta quantas vendas informaram. */
function apurar(
  linhas: LinhaRelatorio[],
  campo: (c: Complemento) => number | null,
): Apurado {
  const r = { centavos: 0, informadas: 0 };
  for (const l of linhas) {
    const valor = l.complemento && campo(l.complemento);
    if (valor === null || valor === undefined) continue;
    r.centavos += valor;
    r.informadas++;
  }
  return r;
}

export type Grupo = {
  id: string;
  nome: string;
  quantidade: number;
  centavos: number;
  extra: Apurado;
};
function agrupar(
  linhas: LinhaRelatorio[],
  chave: (l: LinhaRelatorio) => { id: string; nome: string },
  extra: (c: Complemento) => number | null,
): Grupo[] {
  const grupos = new Map<string, { nome: string; linhas: LinhaRelatorio[] }>();
  for (const l of linhas) {
    const { id, nome } = chave(l);
    const g = grupos.get(id) ?? { nome, linhas: [] };
    g.linhas.push(l);
    grupos.set(id, g);
  }
  return [...grupos]
    .map(([id, g]) => ({
      id,
      nome: g.nome,
      quantidade: g.linhas.length,
      centavos: g.linhas.reduce((s, l) => s + l.totalCentavos, 0),
      extra: apurar(g.linhas, extra),
    }))
    .sort(
      (a, b) =>
        b.centavos - a.centavos || a.nome.localeCompare(b.nome, "pt-BR"),
    );
}
const porTexto = (valor: string | null | undefined, vazio: string) => ({
  // "Centro" e "CENTRO" são o mesmo bairro digitado por pessoas diferentes.
  id: valor?.toLocaleLowerCase("pt-BR") ?? "",
  nome: valor ?? vazio,
});

export function resumirRelatorio(linhas: LinhaRelatorio[]) {
  const validas = linhas.filter((l) => !l.cancelada),
    canceladas = linhas.filter((l) => l.cancelada);
  const entregas = validas.filter((l) => l.modalidade === 1),
    salao = validas.filter((l) => l.modalidade === 3);
  const soma = (ls: LinhaRelatorio[]) =>
    ls.reduce((s, l) => s + l.totalCentavos, 0);

  const formas = new Map<
    string,
    { nome: string; lancamentos: number; centavos: number }
  >();
  const transacoes = new Map<
    string,
    { tipo: string; situacao: string; quantidade: number; centavos: number }
  >();
  for (const { complemento: c } of validas) {
    for (const p of c?.pagamentos ?? []) {
      const nome = p.forma ?? "Forma não informada";
      const f = formas.get(nome) ?? { nome, lancamentos: 0, centavos: 0 };
      f.lancamentos++;
      f.centavos += p.valorCentavos;
      formas.set(nome, f);
    }
  }
  // Transações de vendas canceladas também importam para a conferência.
  for (const { complemento: c } of linhas)
    for (const t of c?.transacoes ?? []) {
      const situacao = t.cancelada
        ? "Cancelada"
        : t.aprovada === true
          ? "Aprovada"
          : t.aprovada === false
            ? "Não aprovada"
            : "Situação não informada";
      const id = `${t.tipo}:${situacao}`;
      const g = transacoes.get(id) ?? {
        tipo: t.tipo,
        situacao,
        quantidade: 0,
        centavos: 0,
      };
      g.quantidade++;
      g.centavos += t.valorCentavos;
      transacoes.set(id, g);
    }
  const comPagamento = validas.filter((l) => l.complemento?.qtdPagamentos),
    divergentes = comPagamento.filter(
      (l) => l.complemento!.diferencaPagamentos,
    );
  const pessoas = salao.flatMap((l) =>
    l.complemento?.clientesMesa ? [l.complemento.clientesMesa] : [],
  );
  return {
    quantidade: validas.length,
    centavos: soma(validas),
    canceladas: { quantidade: canceladas.length, centavos: soma(canceladas) },
    comComplemento: validas.filter((l) => l.complemento).length,
    blocosRecusados: ordenados(
      linhas.flatMap((l) => l.complemento?.blocosRecusados ?? []),
    ),
    descontos: apurar(validas, (c) => c.descontoCentavos),
    acrescimos: apurar(validas, (c) => c.acrescimoCentavos),
    taxaEntrega: apurar(entregas, (c) => c.entregaCentavos),
    taxaServico: apurar(salao, (c) => c.servicoCentavos),
    turnos: agrupar(
      validas,
      (l) => porTexto(l.complemento?.turnoNome, "Turno não informado"),
      (c) => c.descontoCentavos,
    ),
    entregas: {
      quantidade: entregas.length,
      parceiro: entregas.filter((l) => l.complemento?.entregaPor === "PARTNER")
        .length,
      bairros: agrupar(
        entregas,
        (l) => porTexto(l.complemento?.bairro, "Bairro não informado"),
        (c) => c.entregaCentavos,
      ),
      entregadores: agrupar(
        entregas,
        (l) =>
          l.complemento?.entregaPor === "PARTNER"
            ? { id: "parceiro", nome: "Entrega feita pelo parceiro" }
            : {
                id: l.complemento?.entregadorId ?? "",
                nome:
                  l.complemento?.entregadorNome ??
                  (l.complemento?.entregadorId
                    ? `Entregador ${l.complemento.entregadorId}`
                    : "Entregador não informado"),
              },
        (c) => c.entregaCentavos,
      ),
    },
    salao: {
      quantidade: salao.length,
      centavos: soma(salao),
      pessoas: pessoas.reduce((s, n) => s + n, 0),
      vendasComPessoas: pessoas.length,
      mesas: agrupar(
        salao,
        (l) => {
          const c = l.complemento;
          return c?.mesaId
            ? { id: `m${c.mesaId}`, nome: `Mesa (código ${c.mesaId})` }
            : c?.comandaId
              ? {
                  id: `c${c.comandaId}`,
                  nome: `Comanda (código ${c.comandaId})`,
                }
              : { id: "", nome: "Mesa ou comanda não informada" };
        },
        (c) => c.servicoCentavos,
      ),
    },
    pagamentos: {
      formas: [...formas.values()].sort((a, b) => b.centavos - a.centavos),
      vendasComPagamento: comPagamento.length,
      variasFormas: validas.filter(
        (l) => (l.complemento?.qtdPagamentos ?? 0) > 1,
      ).length,
      divergentes: divergentes.length,
      diferencaCentavos: divergentes.reduce(
        (s, l) => s + l.complemento!.diferencaPagamentos!,
        0,
      ),
      transacoes: [...transacoes.values()].sort(
        (a, b) => a.tipo.localeCompare(b.tipo) || b.centavos - a.centavos,
      ),
    },
  };
}

/* ---- Itens e histórico: JSON gravado e já validado pelo conector ---- */
type Item = {
  id_store_item?: number | null;
  integration_code?: string | null;
  /** Ausente em itens importados antes de a variação ser guardada. */
  id_store_variation?: string | null;
  desc_sale_item: string;
  quantity: number;
  unit_price: number;
  deleted: "Y" | "N";
  id_sale_to?: number | null;
  choices?: { desc_sale_item_choice: string; deleted: "Y" | "N" }[] | null;
};
export function agregarProdutos(
  vendas: { cancelada: boolean; itensSaipos: unknown }[],
) {
  const produtos = new Map<
      string,
      { id: string; nome: string; quantidade: number; centavos: number }
    >(),
    escolhas = new Map<string, { nome: string; quantidade: number }>();
  let comItens = 0,
    vendasSemVariacao = 0;
  for (const v of vendas) {
    if (v.cancelada || !Array.isArray(v.itensSaipos)) continue;
    comItens++;
    let semVariacao = false;
    for (const item of v.itensSaipos as Item[]) {
      // Item transferido reaparece na venda de destino: contar aqui duplicaria.
      if (item.deleted === "Y" || item.id_sale_to) continue;
      const variacao = item.id_store_variation;
      if (variacao === undefined) semVariacao = true;
      // Sem variação gravada, o nome é o que resta para separar os tamanhos.
      const id = `${item.id_store_item ?? item.integration_code ?? item.desc_sale_item}:${
        variacao === undefined ? item.desc_sale_item : (variacao ?? "")
      }`;
      const p = produtos.get(id) ?? {
        id,
        nome: item.desc_sale_item,
        quantidade: 0,
        centavos: 0,
      };
      p.quantidade += item.quantity;
      p.centavos += Math.round(item.unit_price * item.quantity * 100);
      produtos.set(id, p);
      for (const c of item.choices ?? []) {
        if (c.deleted === "Y") continue;
        const nome = c.desc_sale_item_choice.trim();
        const e = escolhas.get(nome.toLocaleLowerCase("pt-BR")) ?? {
          nome,
          quantidade: 0,
        };
        e.quantidade += item.quantity;
        escolhas.set(nome.toLocaleLowerCase("pt-BR"), e);
      }
    }
    if (semVariacao) vendasSemVariacao++;
  }
  return {
    comItens,
    vendasSemVariacao,
    produtos: [...produtos.values()].sort(
      (a, b) => b.quantidade - a.quantidade || b.centavos - a.centavos,
    ),
    escolhas: [...escolhas.values()].sort(
      (a, b) => b.quantidade - a.quantidade,
    ),
  };
}
type Historico = {
  desc_store_sale_status: string;
  duration_time_seconds?: number | null;
  desc_cancellation_reason?: string | null;
};
export function agregarStatus(vendas: { historicoSaipos: unknown }[]) {
  const status = new Map<
      string,
      { nome: string; passagens: number; medidas: number; segundos: number }
    >(),
    motivos = new Map<string, { nome: string; quantidade: number }>();
  let comHistorico = 0;
  for (const v of vendas) {
    if (!Array.isArray(v.historicoSaipos) || !v.historicoSaipos.length)
      continue;
    comHistorico++;
    for (const h of v.historicoSaipos as Historico[]) {
      const nome = h.desc_store_sale_status;
      const s = status.get(nome) ?? {
        nome,
        passagens: 0,
        medidas: 0,
        segundos: 0,
      };
      s.passagens++;
      if (typeof h.duration_time_seconds === "number") {
        s.medidas++;
        s.segundos += h.duration_time_seconds;
      }
      status.set(nome, s);
      const motivo = h.desc_cancellation_reason?.trim();
      if (motivo) {
        const m = motivos.get(motivo) ?? { nome: motivo, quantidade: 0 };
        m.quantidade++;
        motivos.set(motivo, m);
      }
    }
  }
  return {
    comHistorico,
    status: [...status.values()]
      .map((s) => ({
        nome: s.nome,
        passagens: s.passagens,
        mediaMinutos: s.medidas ? s.segundos / s.medidas / 60 : null,
      }))
      .sort((a, b) => b.passagens - a.passagens),
    motivos: [...motivos.values()].sort((a, b) => b.quantidade - a.quantidade),
  };
}
