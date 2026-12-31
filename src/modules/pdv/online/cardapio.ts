import type { AreaEntrega } from "../entrega-types";
import type { GrupoComplemento, ProdutoPdv } from "../types";
import { normalizarEntrega } from "../schemas/normalizar-entrega";

/**
 * O CARDÁPIO QUE O CLIENTE VÊ — funções puras.
 *
 * Recebe o catálogo do PDV e devolve só o que pode ir para a internet. Ficha
 * técnica, código e avisos internos não atravessam esta fronteira.
 */
export type CategoriaOnline = { nome: string; visivel: boolean };
export type DestaqueOnline = { produtoId: string; opcaoId: string | null };
export type ItemVitrine = {
  chave: string;
  descricao: string;
  arquivoId: string | null;
};
export type OpcaoPublica = {
  id: string;
  nome: string;
  precoCentavos: number;
  descricao: string;
  foto: string | null;
  emFalta: boolean;
};
export type GrupoPublico = Omit<GrupoComplemento, "opcoes"> & {
  opcoes: OpcaoPublica[];
};
export type ProdutoPublico = {
  id: string;
  nome: string;
  descricao: string;
  foto: string | null;
  /** Preço base mais as escolhas obrigatórias mais baratas. */
  precoCentavos: number;
  baseCentavos: number;
  aPartir: boolean;
  emFalta: boolean;
  grupos: GrupoPublico[];
};
export type DestaquePublico = {
  produtoId: string;
  opcaoId: string | null;
  nome: string;
  detalhe: string;
  descricao: string;
  foto: string | null;
  precoCentavos: number;
};
export type CardapioPublico = {
  categorias: { nome: string; produtos: ProdutoPublico[] }[];
  destaques: DestaquePublico[];
};

export const CHAVE_LOGO = "loja:logo";
export const chaveProduto = (id: string) => `produto:${id}`;
/** O sabor é o mesmo nos três tamanhos: a chave é o nome, não o identificador. */
export const chaveOpcao = (nome: string) =>
  `opcao:${normalizarEntrega(nome).slice(0, 100)}`;

/** "CALABRESA ESPECIAL" grita na tela do celular; nome já misto fica intacto. */
export function nomeBonito(nome: string) {
  const limpo = nome.replace(/\s+/g, " ").trim();
  const base =
    limpo === limpo.toLocaleUpperCase("pt-BR") && /\p{L}{3}/u.test(limpo)
      ? limpo.toLocaleLowerCase("pt-BR")
      : limpo;
  return base.charAt(0).toLocaleUpperCase("pt-BR") + base.slice(1);
}

function minimoDoGrupo(g: GrupoPublico) {
  const precos = g.opcoes
    .filter((o) => !o.emFalta)
    .map((o) => o.precoCentavos)
    .sort((a, b) => a - b);
  if (!g.minimo || !precos.length) return 0;
  return g.calculo === "MEDIA"
    ? precos[0]
    : precos.slice(0, g.minimo).reduce((s, p) => s + p, 0);
}

/** Só o que está no catálogo: primeiro a ordem escolhida, depois o alfabeto. */
export function categoriasDaLoja(
  produtos: Pick<ProdutoPdv, "categoria">[],
  categorias: CategoriaOnline[],
): CategoriaOnline[] {
  const existentes = new Set(produtos.map((p) => p.categoria));
  const escolhidas = categorias.filter((c) => existentes.delete(c.nome));
  return [
    ...escolhidas,
    ...[...existentes]
      .sort((a, b) => a.localeCompare(b, "pt-BR"))
      .map((nome) => ({ nome, visivel: true })),
  ];
}

export function montarCardapio({
  produtos,
  categorias,
  destaques,
  emFalta,
  vitrine,
}: {
  produtos: ProdutoPdv[];
  categorias: CategoriaOnline[];
  destaques: DestaqueOnline[];
  emFalta: string[];
  vitrine: ItemVitrine[];
}): CardapioPublico {
  const falta = new Set(emFalta);
  const cartaz = new Map(vitrine.map((v) => [v.chave, v]));
  const aparencia = (chave: string) => ({
    descricao: cartaz.get(chave)?.descricao ?? "",
    foto: cartaz.get(chave)?.arquivoId ?? null,
  });
  const publico = (p: ProdutoPdv): ProdutoPublico => {
    const grupos = p.grupos.map((g) => ({
      id: g.id,
      nome: nomeBonito(g.nome),
      minimo: g.minimo,
      maximo: g.maximo,
      calculo: g.calculo,
      opcoes: g.opcoes.map((o) => ({
        id: o.id,
        nome: nomeBonito(o.nome),
        precoCentavos: o.precoCentavos,
        ...aparencia(chaveOpcao(o.nome)),
        emFalta: falta.has(chaveOpcao(o.nome)),
      })),
    }));
    return {
      id: p.id,
      nome: nomeBonito(p.nome),
      ...aparencia(chaveProduto(p.id)),
      baseCentavos: p.precoCentavos,
      precoCentavos:
        p.precoCentavos + grupos.reduce((s, g) => s + minimoDoGrupo(g), 0),
      aPartir: grupos.some(
        (g) => new Set(g.opcoes.map((o) => o.precoCentavos)).size > 1,
      ),
      emFalta:
        falta.has(chaveProduto(p.id)) ||
        grupos.some(
          (g) => g.opcoes.filter((o) => !o.emFalta).length < g.minimo,
        ),
      grupos,
    };
  };
  const nomes = categoriasDaLoja(produtos, categorias)
    .filter((c) => c.visivel)
    .map((c) => c.nome);
  const prontas = nomes.map((nome) => ({
    nome,
    produtos: produtos.filter((p) => p.categoria === nome).map(publico),
  }));
  const porId = new Map(
    prontas.flatMap((c) => c.produtos.map((p) => [p.id, p] as const)),
  );
  return {
    categorias: prontas,
    destaques: destaques.flatMap((d): DestaquePublico[] => {
      const p = porId.get(d.produtoId);
      if (!p || p.emFalta) return [];
      if (!d.opcaoId)
        return [
          {
            produtoId: p.id,
            opcaoId: null,
            nome: p.nome,
            detalhe: "",
            descricao: p.descricao,
            foto: p.foto,
            precoCentavos: p.precoCentavos,
          },
        ];
      const grupo = p.grupos.find((g) =>
        g.opcoes.some((o) => o.id === d.opcaoId),
      );
      const opcao = grupo?.opcoes.find((o) => o.id === d.opcaoId);
      if (!grupo || !opcao || opcao.emFalta) return [];
      return [
        {
          produtoId: p.id,
          opcaoId: opcao.id,
          nome: opcao.nome,
          detalhe: p.nome,
          descricao: opcao.descricao,
          foto: opcao.foto ?? p.foto,
          precoCentavos:
            p.precoCentavos - minimoDoGrupo(grupo) + opcao.precoCentavos,
        },
      ];
    }),
  };
}

type AreaDeTaxa = Pick<
  AreaEntrega,
  "id" | "bairros" | "ativa" | "freteCentavos"
>;
/** Área que cita o bairro vence a que cobre a cidade; empate, a mais barata. */
export function areaDoBairro<A extends AreaDeTaxa>(
  areas: A[],
  bairro: string,
): A | null {
  const alvo = normalizarEntrega(bairro);
  const baratas = areas
    .filter((a) => a.ativa)
    .sort((a, b) => a.freteCentavos - b.freteCentavos);
  return (
    baratas.find((a) => a.bairros.some((b) => normalizarEntrega(b) === alvo)) ??
    baratas.find((a) => !a.bairros.length) ??
    null
  );
}
export type TaxaPublica = { freteCentavos: number; prazoMinutos: number };
export type CoberturaPublica = {
  bairros: (TaxaPublica & { nome: string })[];
  /** Taxa do resto da cidade, quando alguma área cobre todos os bairros. */
  outros: (TaxaPublica & { cidade: string }) | null;
};
export function coberturaPublica(areas: AreaEntrega[]): CoberturaPublica {
  const ativas = areas.filter((a) => a.ativa);
  const nomes = new Map(
    ativas.flatMap((a) =>
      a.bairros.map((b) => [normalizarEntrega(b), b.trim()] as const),
    ),
  );
  const resto = ativas
    .filter((a) => !a.bairros.length)
    .sort((a, b) => a.freteCentavos - b.freteCentavos)[0];
  return {
    bairros: [...nomes.values()]
      .sort((a, b) => a.localeCompare(b, "pt-BR"))
      .map((nome) => {
        const a = areaDoBairro(ativas, nome)!;
        return {
          nome,
          freteCentavos: a.freteCentavos,
          prazoMinutos: a.prazoMinutos,
        };
      }),
    outros: resto
      ? {
          cidade: resto.cidade,
          freteCentavos: resto.freteCentavos,
          prazoMinutos: resto.prazoMinutos,
        }
      : null,
  };
}
