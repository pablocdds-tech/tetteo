import {
  PREFIXO_EXTERNO,
  type GrupoExterno,
  type ProdutoExterno,
} from "@/lib/catalogo-externo";
import type { GrupoComplemento } from "../types";

/** O que o Tetteo já tem, do ponto de vista de quem vai importar. */
export type ProdutoAtual = {
  fichaId: string;
  nome: string;
  prato: boolean;
  ativo: boolean;
  excluido: boolean;
  precoCentavos: number | null;
  origem: string | null;
  grupos: GrupoComplemento[];
};

export type ItemImportacao = {
  origem: string;
  nome: string;
  categoria: string;
  situacao: "NOVO" | "MUDOU" | "IGUAL" | "FORA";
  motivo: string | null;
  mudancas: string[];
  fichaId: string | null;
  precoAntesCentavos: number | null;
  precoCentavos: number;
  grupos: GrupoComplemento[];
};

export type PlanoImportacao = {
  itens: ItemImportacao[];
  /** Importados antes e que a origem não vende mais. O Tetteo não desliga sozinho. */
  sairam: string[];
};

const moeda = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
const chaveDoNome = (nome: string) =>
  nome.replace(/\s+/g, " ").trim().toLocaleLowerCase("pt-BR");
const daOrigem = (grupo: { id: string }) =>
  grupo.id.startsWith(PREFIXO_EXTERNO);

/** Traz nomes, limites e preços da origem e guarda o que é do Tetteo. */
function juntarGrupos(
  externos: GrupoExterno[],
  atuais: GrupoComplemento[],
): GrupoComplemento[] {
  const receitas = new Map(
    atuais.flatMap((g) => g.opcoes.map((o) => [o.id, o.fichaId] as const)),
  );
  return [
    ...externos.map((g) => ({
      ...g,
      opcoes: g.opcoes.map((o) => {
        const fichaId = receitas.get(o.id);
        return fichaId ? { ...o, fichaId } : o;
      }),
    })),
    ...atuais.filter((g) => !daOrigem(g)),
  ];
}

function descreverGrupos(
  antes: GrupoComplemento[],
  depois: GrupoComplemento[],
): string[] {
  const mudancas: string[] = [];
  const anteriores = new Map(antes.map((g) => [g.id, g]));
  for (const grupo of depois) {
    const anterior = anteriores.get(grupo.id);
    if (!anterior) {
      mudancas.push(
        `Entra “${grupo.nome}”, com ${grupo.opcoes.length} ${grupo.opcoes.length === 1 ? "opção" : "opções"}`,
      );
      continue;
    }
    if (
      anterior.nome !== grupo.nome ||
      anterior.minimo !== grupo.minimo ||
      anterior.maximo !== grupo.maximo ||
      anterior.calculo !== grupo.calculo
    )
      mudancas.push(`Mudam as regras de escolha de “${grupo.nome}”`);
    const opcoes = new Map(anterior.opcoes.map((o) => [o.id, o]));
    for (const opcao of grupo.opcoes) {
      const velha = opcoes.get(opcao.id);
      if (!velha)
        mudancas.push(`Entra ${opcao.nome}, ${moeda(opcao.precoCentavos)}`);
      else {
        if (velha.precoCentavos !== opcao.precoCentavos)
          mudancas.push(
            `${opcao.nome}: ${moeda(velha.precoCentavos)} → ${moeda(opcao.precoCentavos)}`,
          );
        if (velha.nome !== opcao.nome)
          mudancas.push(`${velha.nome} passa a se chamar ${opcao.nome}`);
      }
    }
    const novas = new Set(grupo.opcoes.map((o) => o.id));
    for (const opcao of anterior.opcoes)
      if (!novas.has(opcao.id)) mudancas.push(`Sai ${opcao.nome}`);
  }
  const mantidos = new Set(depois.map((g) => g.id));
  for (const grupo of antes)
    if (!mantidos.has(grupo.id)) mudancas.push(`Sai “${grupo.nome}”`);
  return mudancas;
}

/**
 * Compara o cardápio de fora com o cadastro e diz o que cada item causaria.
 *
 * Não grava nada. A tela mostra este plano, e a gravação recalcula o mesmo
 * plano no servidor antes de escrever.
 */
export function planejarImportacao(
  externos: ProdutoExterno[],
  atuais: ProdutoAtual[],
): PlanoImportacao {
  const porOrigem = new Map(
    atuais.flatMap((a) => (a.origem ? [[a.origem, a] as const] : [])),
  );
  const porNome = new Map(atuais.map((a) => [chaveDoNome(a.nome), a]));
  const nomesUsados = new Set<string>();
  const itens = externos.map((externo): ItemImportacao => {
    const vinculado = porOrigem.get(externo.origem);
    const chave = chaveDoNome(externo.nome);
    const homonimo = porNome.get(chave);
    const atual = vinculado ?? homonimo;
    const fora = (motivo: string): ItemImportacao => ({
      origem: externo.origem,
      nome: externo.nome,
      categoria: externo.categoria,
      situacao: "FORA",
      motivo,
      mudancas: [],
      fichaId: null,
      precoAntesCentavos: null,
      precoCentavos: externo.precoCentavos,
      grupos: externo.grupos,
    });
    if (externo.impedimento) return fora(externo.impedimento);
    if (nomesUsados.has(chave) || (!vinculado && homonimo?.origem))
      return fora("Há outro produto com este mesmo nome.");
    if (atual?.excluido)
      return fora("Foi excluído do Tetteo. Restaure a ficha para trazer.");
    if (atual && !atual.prato)
      return fora("O Tetteo já tem um preparo com este nome.");
    if (atual && !atual.ativo)
      return fora("Está desativado no Tetteo. Reative a ficha para atualizar.");
    nomesUsados.add(chave);
    const grupos = juntarGrupos(externo.grupos, atual?.grupos ?? []);
    const mudancas = atual
      ? [
          ...(vinculado
            ? []
            : ["Aproveita o produto que já existe com este nome"]),
          ...(atual.precoCentavos === externo.precoCentavos
            ? []
            : [
                `Preço: ${atual.precoCentavos === null ? "sem preço" : moeda(atual.precoCentavos)} → ${moeda(externo.precoCentavos)}`,
              ]),
          ...descreverGrupos(atual.grupos, grupos),
        ]
      : [];
    return {
      origem: externo.origem,
      nome: atual?.nome ?? externo.nome,
      categoria: externo.categoria,
      situacao: !atual ? "NOVO" : mudancas.length ? "MUDOU" : "IGUAL",
      motivo: null,
      mudancas,
      fichaId: atual?.fichaId ?? null,
      precoAntesCentavos: atual?.precoCentavos ?? null,
      precoCentavos: externo.precoCentavos,
      grupos,
    };
  });
  const aVenda = new Set(externos.map((e) => e.origem));
  return {
    itens,
    sairam: atuais
      .filter(
        (a) => a.origem && a.ativo && !a.excluido && !aVenda.has(a.origem),
      )
      .map((a) => a.nome),
  };
}
