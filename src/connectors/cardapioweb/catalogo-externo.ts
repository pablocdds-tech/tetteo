import {
  PREFIXO_EXTERNO,
  type GrupoExterno,
  type ProdutoExterno,
} from "@/lib/catalogo-externo";
import type { CatalogoCw } from "./schemas";

type ItemCw = CatalogoCw["categories"][number]["items"][number];
type GrupoCw = ItemCw["option_groups"][number];

const ATIVO = "ACTIVE";
const REPETE = "SUMMABLE";
const limpo = (texto: string, limite: number) =>
  texto.replace(/\s+/g, " ").trim().slice(0, limite);

/** O PDV não reproduz este ponto do cardápio; a mensagem vai para a tela. */
class Impedimento extends Error {}

/**
 * Um grupo do Cardápio Web nas regras do PDV, ou um motivo para não trazer.
 *
 * No PDV a mesma opção não entra duas vezes no item. Onde o Cardápio Web deixa
 * repetir, a repetição só é traduzida quando o preço continua exato:
 *
 *   média de até 2 sabores     → média de 1 a 2 (um sabor só já é "2 iguais")
 *   2 metades somadas (n = 2)  → média de 1 a 2, com o preço inteiro
 *                                (½A + ½B = média de A e B; ½A + ½A = A)
 */
function traduzirGrupo(grupo: GrupoCw): GrupoExterno | null {
  if (grupo.status !== ATIVO) return null;
  const nome = limpo(grupo.name, 100) || "Opções";
  const opcoes = grupo.options.filter((o) => o.status === ATIVO);
  if (!opcoes.length) {
    if (grupo.minimum_quantity === 0) return null;
    throw new Impedimento(
      `“${nome}” é obrigatório e está sem opção à venda no Cardápio Web.`,
    );
  }
  if (!["SUM", "MEAN"].includes(grupo.price_calculation_type))
    throw new Impedimento(
      `“${nome}” usa um cálculo de preço que o PDV ainda não faz.`,
    );
  let { minimum_quantity: minimo, maximum_quantity: maximo } = grupo;
  let calculo: GrupoExterno["calculo"] =
    grupo.price_calculation_type === "MEAN" ? "MEDIA" : "SOMA";
  let fator = 1;
  if (grupo.choice_type === REPETE && maximo > 1) {
    const metades = calculo === "SOMA" && minimo === 2 && maximo === 2;
    if (!metades && !(calculo === "MEDIA" && maximo === 2))
      throw new Impedimento(
        `“${nome}” deixa repetir a mesma opção, o que o PDV ainda não faz.`,
      );
    if (metades) fator = 2;
    calculo = "MEDIA";
    minimo = Math.min(minimo, 1);
  }
  maximo = Math.min(maximo, opcoes.length);
  if (maximo < 1 || minimo > maximo || maximo > 20 || opcoes.length > 100)
    throw new Impedimento(
      `Os limites de escolha de “${nome}” não cabem nas opções à venda.`,
    );
  const id = `${PREFIXO_EXTERNO}${grupo.id}`;
  return {
    id,
    nome,
    minimo,
    maximo,
    calculo,
    opcoes: opcoes.map((o) => ({
      id: `${id}:${o.id}`,
      nome: limpo(o.name, 100) || "Opção sem nome",
      precoCentavos: o.price * fator,
    })),
  };
}

function traduzirItem(categoria: string, item: ItemCw): ProdutoExterno {
  const produto: ProdutoExterno = {
    origem: `cardapioweb:${item.id}`,
    nome: limpo(item.name, 120),
    categoria: limpo(categoria, 60),
    precoCentavos: item.price,
    grupos: [],
    impedimento: null,
  };
  try {
    if (item.kind !== "regular_item" || item.combo_steps.length)
      throw new Impedimento("É um combo em etapas, que o PDV ainda não monta.");
    if (item.promotional_price_active)
      throw new Impedimento(
        "Está com preço promocional, e o PDV não acompanha promoção por dia e horário.",
      );
    if (produto.nome.length < 2)
      throw new Impedimento("Está sem nome no Cardápio Web.");
    produto.grupos = item.option_groups
      .map(traduzirGrupo)
      .filter((g) => g !== null);
    if (produto.grupos.length > 20)
      throw new Impedimento("Tem mais de 20 grupos de opções.");
    if (
      !produto.precoCentavos &&
      produto.grupos.every((g) => g.opcoes.every((o) => !o.precoCentavos))
    )
      throw new Impedimento("Está sem preço no Cardápio Web.");
  } catch (erro) {
    if (!(erro instanceof Impedimento)) throw erro;
    produto.impedimento = erro.message;
  }
  return produto;
}

/** Só o que está à venda agora: item pausado ou em falta não chega ao PDV. */
export function traduzirCatalogoCw(catalogo: CatalogoCw): ProdutoExterno[] {
  return catalogo.categories
    .filter((c) => c.status === ATIVO)
    .flatMap((c) =>
      c.items
        .filter((i) => i.status === ATIVO)
        .map((i) => traduzirItem(c.name, i)),
    );
}
