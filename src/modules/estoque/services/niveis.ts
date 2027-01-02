import { pode, type ContextoSessao } from "@/core/sessao/contexto";
import { SemPermissao } from "@/lib/erros";
import { emCustoExato, emMilesimos, valorDaQuantidade } from "@/lib/exato";
import { lerNumeroBr } from "@/lib/numero";
import { sigla } from "@/lib/unidades";
import { db } from "@/server/db";

import {
  classificarNivel,
  faltaParaOMinimo,
  sobraDoMaximo,
  type Nivel,
} from "../schemas/niveis";

import { exigirUnidade } from "./contagens";
import { saldoOcultoPara } from "./despensa";

/**
 * OS NÍVEIS DA LOJA — o que está acabando e o que está sobrando.
 *
 * O saldo é a soma dos lugares, como na Despensa e na sugestão de compra. O
 * mínimo é o do cadastro do insumo; o máximo é desta loja
 * (`ParametroDeCompra.estoqueMaximo`).
 *
 * Quem conta e não confere vê o NÍVEL, que é o que faz a cozinha pedir, e não
 * vê saldo, falta nem sobra. O dinheiro exige `estoque.custos`.
 */

export type LinhaDeNivel = {
  insumoId: string;
  nome: string;
  categoria: string | null;
  unidade: string;
  nivel: Nivel;
  minimoMilesimos: number | null;
  maximoMilesimos: number | null;
  /** `null` sem saldo conhecido ou para quem não vê saldo. */
  saldoMilesimos: number | null;
  faltaMilesimos: number | null;
  sobraMilesimos: number | null;
  /** Repor o que falta, ou o que está parado no excesso. `null` sem custo. */
  valorCentavos: number | null;
};

export type NiveisDaLoja = {
  linhas: LinhaDeNivel[];
  saldoVisivel: boolean;
  resumo: Record<Nivel, number>;
  /** `null` para quem não vê custo ou saldo. */
  dinheiro: {
    reporCentavos: number;
    /** Itens a repor sem custo cadastrado: ficaram fora da soma. */
    reporSemCusto: number;
    excessoCentavos: number;
  } | null;
};

const PESO: Record<Nivel, number> = {
  CRITICO: 0,
  BAIXO: 1,
  EXCESSO: 2,
  SEM_SALDO: 3,
  SEM_REGRA: 4,
  ADEQUADO: 5,
};

export async function niveisDaLoja(
  contexto: ContextoSessao,
): Promise<NiveisDaLoja> {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");
  const unidade = exigirUnidade(contexto);
  const saldoVisivel = !saldoOcultoPara(contexto);
  const verDinheiro = saldoVisivel && pode(contexto, "estoque.custos");

  const [insumos, posicoes, parametros] = await Promise.all([
    db.insumo.findMany({
      where: {
        organizacaoId: contexto.organizacao.id,
        excluidoEm: null,
        ativo: true,
      },
      select: {
        id: true,
        nome: true,
        categoria: true,
        unidadeMedida: true,
        unidadeRotulo: true,
        estoqueMinimo: true,
        custoMedio: true,
        custoUltimo: true,
      },
    }),
    db.posicaoEstoque.findMany({
      where: { unidadeId: unidade.id },
      select: { insumoId: true, quantidade: true },
    }),
    db.parametroDeCompra.findMany({
      where: { unidadeId: unidade.id, estoqueMaximo: { not: null } },
      select: { insumoId: true, estoqueMaximo: true },
    }),
  ]);

  const saldos = new Map<string, number>();
  for (const p of posicoes) {
    saldos.set(
      p.insumoId,
      (saldos.get(p.insumoId) ?? 0) + emMilesimos(p.quantidade),
    );
  }
  const maximos = new Map(
    parametros.map((p) => [p.insumoId, emMilesimos(p.estoqueMaximo ?? 0)]),
  );

  const resumo: NiveisDaLoja["resumo"] = {
    CRITICO: 0,
    BAIXO: 0,
    EXCESSO: 0,
    ADEQUADO: 0,
    SEM_REGRA: 0,
    SEM_SALDO: 0,
  };
  let reporCentavos = 0;
  let reporSemCusto = 0;
  let excessoCentavos = 0;

  const linhas = insumos.map((insumo): LinhaDeNivel => {
    const minimo = emMilesimos(insumo.estoqueMinimo);
    const medida = {
      saldoMilesimos: saldos.get(insumo.id) ?? null,
      minimoMilesimos: minimo > 0 ? minimo : null,
      maximoMilesimos: maximos.get(insumo.id) ?? null,
    };
    const nivel = classificarNivel(medida);
    resumo[nivel] += 1;

    const falta = faltaParaOMinimo(medida);
    const sobra = sobraDoMaximo(medida);
    const medio = emCustoExato(insumo.custoMedio);
    // Repor se paga pelo preço de hoje; o que está parado custou a média.
    const custoDeRepor = emCustoExato(insumo.custoUltimo) || medio;
    let valor: number | null = null;
    if (nivel === "CRITICO" || nivel === "BAIXO") {
      if (custoDeRepor > 0) {
        valor = valorDaQuantidade(falta, custoDeRepor);
        reporCentavos += valor;
      } else reporSemCusto += 1;
    } else if (nivel === "EXCESSO" && medio > 0) {
      valor = valorDaQuantidade(sobra, medio);
      excessoCentavos += valor;
    }

    return {
      insumoId: insumo.id,
      nome: insumo.nome,
      categoria: insumo.categoria,
      unidade: sigla(insumo.unidadeRotulo ?? insumo.unidadeMedida),
      nivel,
      minimoMilesimos: medida.minimoMilesimos,
      maximoMilesimos: medida.maximoMilesimos,
      saldoMilesimos: saldoVisivel ? medida.saldoMilesimos : null,
      faltaMilesimos: saldoVisivel && falta > 0 ? falta : null,
      sobraMilesimos: saldoVisivel && sobra > 0 ? sobra : null,
      valorCentavos: verDinheiro ? valor : null,
    };
  });

  linhas.sort(
    (a, b) =>
      PESO[a.nivel] - PESO[b.nivel] || a.nome.localeCompare(b.nome, "pt-BR"),
  );

  return {
    linhas,
    saldoVisivel,
    resumo,
    dinheiro: verDinheiro
      ? { reporCentavos, reporSemCusto, excessoCentavos }
      : null,
  };
}

export type FaixaDoInsumo = {
  /** Texto decimal do cadastro; `null` sem mínimo. */
  minimoMilesimos: number | null;
  maximoMilesimos: number | null;
  nivel: Nivel;
};

/** O mínimo, o máximo e o nível de um insumo nesta loja. */
export async function faixaDoInsumo(
  contexto: ContextoSessao,
  insumoId: string,
): Promise<FaixaDoInsumo | null> {
  if (!pode(contexto, "estoque.ver")) throw new SemPermissao("ver o estoque");
  const unidade = exigirUnidade(contexto);

  const [insumo, parametro, posicoes] = await Promise.all([
    db.insumo.findFirst({
      where: {
        id: insumoId,
        organizacaoId: contexto.organizacao.id,
        excluidoEm: null,
      },
      select: { estoqueMinimo: true },
    }),
    db.parametroDeCompra.findUnique({
      where: { unidadeId_insumoId: { unidadeId: unidade.id, insumoId } },
      select: { estoqueMaximo: true },
    }),
    db.posicaoEstoque.findMany({
      where: { unidadeId: unidade.id, insumoId },
      select: { quantidade: true },
    }),
  ]);
  if (!insumo) return null;

  const minimo = emMilesimos(insumo.estoqueMinimo);
  const faixa = {
    minimoMilesimos: minimo > 0 ? minimo : null,
    maximoMilesimos: parametro?.estoqueMaximo
      ? emMilesimos(parametro.estoqueMaximo)
      : null,
  };
  return {
    ...faixa,
    nivel: classificarNivel({
      ...faixa,
      saldoMilesimos:
        posicoes.length === 0
          ? null
          : posicoes.reduce((s, p) => s + emMilesimos(p.quantidade), 0),
    }),
  };
}

/** O maior valor que cabe na coluna sem virar engano de digitação. */
const MAXIMO_ACEITO = 1_000_000;

/**
 * Grava o estoque máximo de um insumo NESTA loja. Em branco, tira.
 *
 * Exige `estoque.lancar`, como o prazo e a cobertura, que moram na mesma
 * linha.
 */
export async function salvarEstoqueMaximo(
  contexto: ContextoSessao,
  insumoId: string,
  digitado: string,
) {
  if (!pode(contexto, "estoque.lancar")) {
    throw new SemPermissao("definir o estoque máximo");
  }
  const unidade = exigirUnidade(contexto);

  const texto = digitado.trim();
  const numero = texto === "" ? null : lerNumeroBr(texto);
  if (numero === undefined) {
    throw new Error("Use só números, com vírgula nos decimais.");
  }
  if (numero !== null) {
    if (numero <= 0) {
      throw new Error("O máximo precisa ser maior que zero. Em branco, tira.");
    }
    if (numero > MAXIMO_ACEITO) {
      throw new Error("Quantidade grande demais. Confira o número.");
    }
    const decimais = /[.,](\d+)$/.exec(texto)?.[1] ?? "";
    if (decimais.replace(/0+$/, "").length > 3) {
      throw new Error("Use no máximo três casas depois da vírgula.");
    }
  }

  const insumo = await db.insumo.findFirst({
    where: {
      id: insumoId,
      organizacaoId: contexto.organizacao.id,
      excluidoEm: null,
    },
    select: { estoqueMinimo: true },
  });
  if (!insumo) throw new Error("Insumo não encontrado.");

  const milesimos = numero === null ? null : emMilesimos(numero);
  if (milesimos !== null && milesimos < emMilesimos(insumo.estoqueMinimo)) {
    throw new Error("O máximo não pode ser menor que o mínimo do insumo.");
  }

  const chave = { unidadeId_insumoId: { unidadeId: unidade.id, insumoId } };
  const estoqueMaximo = numero === null ? null : numero.toFixed(3);
  await db.$transaction(async (tx) => {
    const antes = await tx.parametroDeCompra.findUnique({
      where: chave,
      select: { estoqueMaximo: true },
    });
    if (estoqueMaximo === null && !antes) return;

    await tx.parametroDeCompra.upsert({
      where: chave,
      update: { estoqueMaximo, atualizadoPorId: contexto.usuario.id },
      create: {
        unidadeId: unidade.id,
        insumoId,
        estoqueMaximo,
        atualizadoPorId: contexto.usuario.id,
      },
    });
    await tx.auditoria.create({
      data: {
        organizacaoId: contexto.organizacao.id,
        unidadeId: unidade.id,
        usuarioId: contexto.usuario.id,
        entidade: "ParametroDeCompra",
        entidadeId: insumoId,
        acao: "ALTEROU",
        valoresAntes: {
          estoqueMaximo: antes?.estoqueMaximo?.toString() ?? null,
        },
        valoresDepois: { estoqueMaximo },
      },
    });
  });
}
