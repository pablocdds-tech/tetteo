import { pontosBase, valorDaQuantidade } from "@/lib/exato";

import { conversaoSuspeita, type Apresentacao } from "./conversao";

/**
 * A CONFERÊNCIA — o que o gerente precisa olhar, na ordem em que importa.
 *
 * Uma contagem de oitenta itens tem, num dia normal, setenta e cinco linhas
 * que batem e cinco que não. Mostrar as oitenta em ordem alfabética obriga
 * quem confere a procurar a agulha; esta função entrega as cinco primeiro, e
 * a de maior DINHEIRO no topo — "300 guardanapos" não pode ficar acima de
 * "6 kg de mussarela".
 *
 * ---------------------------------------------------------------------------
 * DIVERGÊNCIA NÃO É PERDA.
 *
 * A diferença entre o contado e o esperado pode ser sumiço — e pode ser
 * consumo que ninguém baixou, nota que entrou atrasada, embalagem convertida
 * errado ou contagem em unidade trocada. Esta função mede e ordena; não
 * acusa. Quem decide o que a diferença foi é quem confere, e por isso cada
 * linha sai com os MOTIVOS para olhar, não com um veredito.
 * ---------------------------------------------------------------------------
 *
 * Função pura, em inteiros (milésimos e centavos). Ver `lib/exato.ts`.
 */

export type MarcacaoDeItem = "NAO_LOCALIZADO" | "A_CONFIRMAR" | null;

export type ItemParaConferir = {
  insumoId: string;
  nome: string;
  categoria: string | null;
  unidade: string;
  /** O saldo do sistema no instante do corte. `null` = sem referência. */
  esperadoMilesimos: number | null;
  /** `null` = ninguém contou. Zero é "acabou". */
  contadoMilesimos: number | null;
  /** Encontrado avariado — fora da quantidade boa. */
  avariadoMilesimos: number;
  /** Custo unitário em décimos de milésimo. `null` ou zero = sem custo. */
  custoExato: number | null;
  marcacao: MarcacaoDeItem;
  /** O gerente já pediu recontagem deste item. */
  recontar: boolean;
  /** Já há uma justificativa escrita para a divergência. */
  justificado: boolean;
  /** As embalagens do insumo, para detectar unidade trocada. */
  apresentacoes: Apresentacao[];
};

/**
 * Uma tolerância: em %, em R$ e em quantidade. Todos nulos = não definida.
 *
 * `milesimos` é opcional no tipo porque a tolerância da contagem e da rotina
 * só tem % e R$; a quantidade existe nas tolerâncias de insumo e categoria.
 */
export type Tolerancia = {
  bps: number | null;
  centavos: number | null;
  /** Na unidade-base do insumo: 500 = 0,5 kg. */
  milesimos?: number | null;
};

export const temRegra = (t: Tolerancia | null | undefined): t is Tolerancia =>
  !!t &&
  (t.bps !== null || t.centavos !== null || (t.milesimos ?? null) !== null);

/** De onde veio a régua aplicada a um item. `null` = nenhuma definida. */
export type OrigemDaTolerancia = "INSUMO" | "CATEGORIA" | "CONTAGEM" | null;

export const ROTULO_DA_ORIGEM: Record<
  Exclude<OrigemDaTolerancia, null>,
  string
> = {
  INSUMO: "do insumo",
  CATEGORIA: "da categoria",
  CONTAGEM: "da contagem",
};

/**
 * As tolerâncias cadastradas fora da contagem: por insumo e por categoria.
 * Objetos simples (e não `Map`) para atravessarem do servidor à tela.
 */
export type ToleranciasProprias = {
  porInsumo: Record<string, Tolerancia>;
  porCategoria: Record<string, Tolerancia>;
};

export const SEM_TOLERANCIAS_PROPRIAS: ToleranciasProprias = {
  porInsumo: {},
  porCategoria: {},
};

/** A categoria como chave: sem diferença de maiúscula nem de espaço sobrando. */
export const chaveDaCategoria = (categoria: string) =>
  categoria.trim().toLocaleLowerCase("pt-BR");

/**
 * A RÉGUA DE UM ITEM — insumo > categoria > contagem.
 *
 * A mais específica que EXISTIR vale inteira. Não se misturam campos de
 * níveis diferentes: se a mussarela tem "0,5 kg" cadastrado, ela não herda o
 * "R$ 20" da rotina — quem cadastrou a regra do insumo disse tudo o que
 * queria dizer sobre ele. Um nível sem nenhum campo preenchido não existe, e
 * a busca segue para o próximo.
 *
 * Esta função é a ÚNICA que decide a precedência: a tela de conferência e a
 * aprovação no servidor passam por ela (dentro de `conferir`).
 */
export function toleranciaDoItem(
  item: { insumoId: string; categoria: string | null },
  daContagem: Tolerancia,
  proprias: ToleranciasProprias = SEM_TOLERANCIAS_PROPRIAS,
): { tolerancia: Tolerancia; origem: OrigemDaTolerancia } {
  const doInsumo = proprias.porInsumo[item.insumoId];
  if (temRegra(doInsumo)) return { tolerancia: doInsumo, origem: "INSUMO" };

  const daCategoria = item.categoria
    ? proprias.porCategoria[chaveDaCategoria(item.categoria)]
    : undefined;
  if (temRegra(daCategoria)) {
    return { tolerancia: daCategoria, origem: "CATEGORIA" };
  }

  if (temRegra(daContagem))
    return { tolerancia: daContagem, origem: "CONTAGEM" };
  return {
    tolerancia: { bps: null, centavos: null, milesimos: null },
    origem: null,
  };
}

export type MotivoParaOlhar =
  | "NAO_CONTADO"
  | "NAO_LOCALIZADO"
  | "A_CONFIRMAR"
  | "RECONTAR"
  | "FORA_DA_TOLERANCIA"
  | "CONVERSAO_SUSPEITA"
  | "SEM_CUSTO"
  | "SEM_REFERENCIA"
  | "AVARIADO";

export const ROTULO_DO_MOTIVO: Record<MotivoParaOlhar, string> = {
  NAO_CONTADO: "Não contado",
  NAO_LOCALIZADO: "Não localizado",
  A_CONFIRMAR: "Contado com dúvida",
  RECONTAR: "Recontagem pedida",
  FORA_DA_TOLERANCIA: "Fora da tolerância",
  CONVERSAO_SUSPEITA: "Unidade suspeita",
  SEM_CUSTO: "Sem custo cadastrado",
  SEM_REFERENCIA: "Sem saldo de referência",
  AVARIADO: "Tem avariado",
};

export type LinhaDeConferencia = ItemParaConferir & {
  /** Contado + avariado − esperado. Negativo é falta. `null` sem um dos dois. */
  diferencaMilesimos: number | null;
  /** A diferença sobre o esperado, em pontos-base. `null` se o esperado é zero. */
  diferencaBps: number | null;
  /** A diferença em dinheiro. `null` sem custo — nunca zero. */
  impactoCentavos: number | null;
  /** Dentro da tolerância que vale para ESTE item. */
  dentroDaTolerancia: boolean;
  /** A régua aplicada a este item, e de que nível ela veio. */
  tolerancia: Tolerancia;
  origemDaTolerancia: OrigemDaTolerancia;
  motivos: MotivoParaOlhar[];
  /** Por que a unidade parece trocada, quando parece. */
  avisoDeConversao: string | null;
  /** Precisa de uma decisão antes de aprovar. */
  pedeDecisao: boolean;
};

export type ResumoDaConferencia = {
  itens: number;
  contados: number;
  naoContados: number;
  naoLocalizados: number;
  /** Quantos batem exatamente. */
  semDiferenca: number;
  /** Com diferença, dentro da tolerância. */
  dentroDaTolerancia: number;
  /** Com diferença, fora da tolerância. */
  foraDaTolerancia: number;
  /** Ainda aguardam uma decisão de quem confere. */
  pedemDecisao: number;
  /** Em centavos, só das linhas com custo. Positivos. */
  valorFaltando: number;
  valorSobrando: number;
  /** Sobra menos falta. Negativo = a loja tem menos do que o sistema achava. */
  liquido: number;
  /** Linhas com diferença e sem custo: ficaram de fora dos valores acima. */
  semCusto: number;
};

function avaliarTolerancia(
  diferencaBps: number | null,
  impactoCentavos: number | null,
  diferencaMilesimos: number,
  tolerancia: Tolerancia,
) {
  if (diferencaMilesimos === 0) return true;
  // Sem tolerância definida, nenhuma diferença é "pequena o bastante":
  // todas aparecem. Mas nenhuma TRAVA a aprovação — ver `pedeDecisao`.
  if (!temRegra(tolerancia)) return false;

  // Vale a regra mais apertada: passar numa e estourar na outra é estourar.
  if (tolerancia.bps !== null) {
    // Esperado zero com contado diferente não tem percentual — e algo que
    // apareceu do nada não está "dentro de 5%".
    if (diferencaBps === null) return false;
    // No limite exato ainda está dentro.
    if (Math.abs(diferencaBps) > tolerancia.bps) return false;
  }
  if (tolerancia.centavos !== null) {
    if (impactoCentavos === null) return false;
    if (Math.abs(impactoCentavos) > tolerancia.centavos) return false;
  }
  if (tolerancia.milesimos != null) {
    if (Math.abs(diferencaMilesimos) > tolerancia.milesimos) return false;
  }
  return true;
}

/**
 * Monta a conferência: cada linha com a diferença, o impacto e os motivos,
 * na ordem em que o gerente deve olhar.
 */
export function conferir(
  itens: ItemParaConferir[],
  toleranciaDaContagem: Tolerancia = { bps: null, centavos: null },
  proprias: ToleranciasProprias = SEM_TOLERANCIAS_PROPRIAS,
): { linhas: LinhaDeConferencia[]; resumo: ResumoDaConferencia } {
  const linhas = itens.map((item): LinhaDeConferencia => {
    // A régua é POR ITEM: a do insumo, senão a da categoria, senão a da
    // contagem. Um item pode estar travado e o vizinho não.
    const { tolerancia, origem } = toleranciaDoItem(
      item,
      toleranciaDaContagem,
      proprias,
    );
    const temTolerancia = origem !== null;
    const motivos: MotivoParaOlhar[] = [];
    const custo =
      item.custoExato && item.custoExato > 0 ? item.custoExato : null;

    if (item.recontar) motivos.push("RECONTAR");
    if (item.marcacao === "NAO_LOCALIZADO") motivos.push("NAO_LOCALIZADO");
    else if (item.contadoMilesimos === null) motivos.push("NAO_CONTADO");
    if (item.marcacao === "A_CONFIRMAR") motivos.push("A_CONFIRMAR");
    if (item.avariadoMilesimos > 0) motivos.push("AVARIADO");

    let diferencaMilesimos: number | null = null;
    let diferencaBps: number | null = null;
    let impactoCentavos: number | null = null;
    let dentroDaTolerancia = false;
    let avisoDeConversao: string | null = null;

    if (item.contadoMilesimos !== null) {
      if (item.esperadoMilesimos === null) {
        motivos.push("SEM_REFERENCIA");
      } else {
        // O avariado ESTAVA na prateleira: conta para achar a diferença. Ele
        // só não conta como estoque bom.
        const encontrado = item.contadoMilesimos + item.avariadoMilesimos;
        diferencaMilesimos = encontrado - item.esperadoMilesimos;

        const bps = pontosBase(
          Math.abs(diferencaMilesimos),
          Math.abs(item.esperadoMilesimos),
        );
        diferencaBps =
          bps === null ? null : diferencaMilesimos < 0 ? -bps : bps;

        impactoCentavos =
          custo === null ? null : valorDaQuantidade(diferencaMilesimos, custo);

        dentroDaTolerancia = avaliarTolerancia(
          diferencaBps,
          impactoCentavos,
          diferencaMilesimos,
          tolerancia,
        );

        if (diferencaMilesimos !== 0) {
          if (custo === null) motivos.push("SEM_CUSTO");
          if (temTolerancia && !dentroDaTolerancia) {
            motivos.push("FORA_DA_TOLERANCIA");
          }
          avisoDeConversao = conversaoSuspeita(
            item.esperadoMilesimos,
            encontrado,
            item.apresentacoes,
          );
          if (avisoDeConversao) motivos.push("CONVERSAO_SUSPEITA");
        }
      }
    }

    // O QUE TRAVA A APROVAÇÃO.
    //
    // Recontagem pedida e ainda não refeita, sempre. Fora isso, só o que
    // estourou uma tolerância DEFINIDA e não tem justificativa. Sem
    // tolerância cadastrada, nada trava — a loja que nunca configurou a
    // tolerância aprova como sempre aprovou, só que vendo as diferenças.
    const pedeDecisao =
      item.recontar ||
      (temTolerancia &&
        diferencaMilesimos !== null &&
        diferencaMilesimos !== 0 &&
        !dentroDaTolerancia &&
        !item.justificado);

    return {
      ...item,
      diferencaMilesimos,
      diferencaBps,
      impactoCentavos,
      dentroDaTolerancia,
      tolerancia,
      origemDaTolerancia: origem,
      motivos,
      avisoDeConversao,
      pedeDecisao,
    };
  });

  linhas.sort((a, b) => {
    // 1. O que pede decisão vem antes de tudo.
    if (a.pedeDecisao !== b.pedeDecisao) return a.pedeDecisao ? -1 : 1;
    // 2. Depois, quem tem algum motivo para olhar.
    const am = a.motivos.length > 0;
    const bm = b.motivos.length > 0;
    if (am !== bm) return am ? -1 : 1;
    // 3. Dentro de cada grupo, o maior dinheiro primeiro. Sem custo não há
    //    como ordenar por dinheiro: vai pelo tamanho relativo da diferença.
    const ai = Math.abs(a.impactoCentavos ?? 0);
    const bi = Math.abs(b.impactoCentavos ?? 0);
    if (ai !== bi) return bi - ai;
    const ab = Math.abs(a.diferencaBps ?? 0);
    const bb = Math.abs(b.diferencaBps ?? 0);
    if (ab !== bb) return bb - ab;
    return a.nome.localeCompare(b.nome, "pt-BR");
  });

  const comDiferenca = linhas.filter(
    (l) => l.diferencaMilesimos !== null && l.diferencaMilesimos !== 0,
  );
  const valorFaltando = comDiferenca
    .filter((l) => (l.impactoCentavos ?? 0) < 0)
    .reduce((s, l) => s - l.impactoCentavos!, 0);
  const valorSobrando = comDiferenca
    .filter((l) => (l.impactoCentavos ?? 0) > 0)
    .reduce((s, l) => s + l.impactoCentavos!, 0);

  return {
    linhas,
    resumo: {
      itens: linhas.length,
      contados: linhas.filter((l) => l.contadoMilesimos !== null).length,
      naoContados: linhas.filter(
        (l) => l.contadoMilesimos === null && l.marcacao !== "NAO_LOCALIZADO",
      ).length,
      naoLocalizados: linhas.filter((l) => l.marcacao === "NAO_LOCALIZADO")
        .length,
      semDiferenca: linhas.filter((l) => l.diferencaMilesimos === 0).length,
      dentroDaTolerancia: comDiferenca.filter((l) => l.dentroDaTolerancia)
        .length,
      foraDaTolerancia: comDiferenca.filter((l) => !l.dentroDaTolerancia)
        .length,
      pedemDecisao: linhas.filter((l) => l.pedeDecisao).length,
      valorFaltando,
      valorSobrando,
      liquido: valorSobrando - valorFaltando,
      semCusto: comDiferenca.filter((l) => l.impactoCentavos === null).length,
    },
  };
}
