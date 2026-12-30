import { normalizarTelefone } from "@/lib/telefone";
import { normalizarEntrega } from "../schemas/normalizar-entrega";
import type { ItemCarrinho } from "../types";
import type {
  CardapioPublico,
  CoberturaPublica,
  GrupoPublico,
  ProdutoPublico,
  TaxaPublica,
} from "./cardapio";
import type { FormaOnline } from "./formas";

/**
 * A SACOLA — roda no celular do cliente.
 *
 * Os valores daqui servem para mostrar. O servidor calcula de novo e recusa
 * se der diferente.
 */
export const LIMITE_DE_ITENS = 30;
export const LIMITE_DA_QUANTIDADE = 20;

/** No limite do grupo, a escolha nova toma o lugar da mais antiga. */
export function alternarOpcao(
  grupo: GrupoPublico,
  escolhidas: string[],
  id: string,
): string[] {
  const doGrupo = escolhidas.filter((e) =>
    grupo.opcoes.some((o) => o.id === e),
  );
  if (doGrupo.includes(id))
    return grupo.maximo === 1 && grupo.minimo === 1
      ? escolhidas
      : escolhidas.filter((e) => e !== id);
  const sai = doGrupo.length >= grupo.maximo ? doGrupo[0] : null;
  return [...escolhidas.filter((e) => e !== sai), id];
}
export const escolhidasDoGrupo = (grupo: GrupoPublico, escolhidas: string[]) =>
  escolhidas.flatMap((id) => grupo.opcoes.find((o) => o.id === id) ?? []);

/** Preço do que já foi escolhido, mesmo com a montagem pela metade. */
export function precoDaEscolha(produto: ProdutoPublico, escolhidas: string[]) {
  return produto.grupos.reduce((total, g) => {
    const precos = escolhidasDoGrupo(g, escolhidas).map((o) => o.precoCentavos);
    const soma = precos.reduce((s, p) => s + p, 0);
    return (
      total +
      (g.calculo === "MEDIA" && precos.length
        ? Math.round(soma / precos.length)
        : soma)
    );
  }, produto.baseCentavos);
}
export const faltaEscolher = (produto: ProdutoPublico, escolhidas: string[]) =>
  produto.grupos.find(
    (g) => escolhidasDoGrupo(g, escolhidas).length < g.minimo,
  ) ?? null;

/** "Pizza Grande 8 Fatias (até 2 sabores)" vira Grande, com 8 fatias. */
export function tamanhoDaPizza(nome: string) {
  const curto = /pequena|m[ée]dia|grande|gigante|fam[íi]lia|broto/i.exec(nome);
  const fatias = /(\d{1,2})\s*(?:fatias|peda[çc]os)/i.exec(nome);
  return {
    curto: curto
      ? curto[0][0].toUpperCase() + curto[0].slice(1).toLowerCase()
      : nome,
    fatias: fatias ? Number(fatias[1]) : null,
  };
}
const mesmaEscolha = (a: ItemCarrinho, b: ItemCarrinho) =>
  a.produtoId === b.produtoId &&
  a.observacao === b.observacao &&
  a.opcoes.length === b.opcoes.length &&
  a.opcoes.every((o) => b.opcoes.includes(o));
export function porNaSacola(itens: ItemCarrinho[], novo: ItemCarrinho) {
  return itens.some((i) => mesmaEscolha(i, novo))
    ? itens.map((i) =>
        mesmaEscolha(i, novo)
          ? {
              ...i,
              quantidade: Math.min(
                LIMITE_DA_QUANTIDADE,
                i.quantidade + novo.quantidade,
              ),
            }
          : i,
      )
    : [...itens, novo];
}
/** O sabor tem outro identificador em cada tamanho: quem liga é o nome. */
export function trocarTamanho(
  de: ProdutoPublico,
  para: ProdutoPublico,
  escolhidas: string[],
): string[] {
  const nomes = de.grupos.flatMap((g) =>
    escolhidasDoGrupo(g, escolhidas).map((o) => o.nome),
  );
  return para.grupos.flatMap((g) =>
    nomes
      .flatMap(
        (n) => g.opcoes.find((o) => o.nome === n && !o.emFalta)?.id ?? [],
      )
      .slice(0, g.maximo),
  );
}

export const acharProduto = (cardapio: CardapioPublico, id: string) =>
  cardapio.categorias.flatMap((c) => c.produtos).find((p) => p.id === id);

function aindaVale(cardapio: CardapioPublico, item: ItemCarrinho) {
  if (
    !item ||
    typeof item.observacao !== "string" ||
    !Array.isArray(item.opcoes) ||
    !Number.isInteger(item.quantidade) ||
    item.quantidade < 1 ||
    item.quantidade > LIMITE_DA_QUANTIDADE
  )
    return false;
  const p = acharProduto(cardapio, item.produtoId);
  if (!p || p.emFalta || new Set(item.opcoes).size !== item.opcoes.length)
    return false;
  const disponiveis = p.grupos
    .flatMap((g) => g.opcoes)
    .filter((o) => !o.emFalta)
    .map((o) => o.id);
  return (
    item.opcoes.every((o) => disponiveis.includes(o)) &&
    p.grupos.every((g) => {
      const n = escolhidasDoGrupo(g, item.opcoes).length;
      return n >= g.minimo && n <= g.maximo;
    })
  );
}
/** A sacola fica guardada no aparelho; o cardápio pode ter mudado desde então. */
export function limparSacola(cardapio: CardapioPublico, guardada: unknown) {
  const lista = Array.isArray(guardada) ? (guardada as ItemCarrinho[]) : [];
  const itens = lista.filter((i) => aindaVale(cardapio, i));
  return { itens, tirados: lista.length - itens.length };
}

export type LinhaDaSacola = ItemCarrinho & {
  nome: string;
  escolhas: string[];
  totalCentavos: number;
};
export function resumoDaSacola(
  cardapio: CardapioPublico,
  itens: ItemCarrinho[],
) {
  const linhas = itens.flatMap((item): LinhaDaSacola[] => {
    const p = acharProduto(cardapio, item.produtoId);
    if (!p) return [];
    return [
      {
        ...item,
        nome: p.nome,
        escolhas: p.grupos.flatMap((g) =>
          escolhidasDoGrupo(g, item.opcoes).map((o) => o.nome),
        ),
        totalCentavos: precoDaEscolha(p, item.opcoes) * item.quantidade,
      },
    ];
  });
  return {
    linhas,
    quantidade: linhas.reduce((s, l) => s + l.quantidade, 0),
    subtotalCentavos: linhas.reduce((s, l) => s + l.totalCentavos, 0),
  };
}

export function freteDoBairro(
  cobertura: CoberturaPublica,
  bairro: string,
): TaxaPublica | null {
  const alvo = normalizarEntrega(bairro);
  if (!alvo) return null;
  return (
    cobertura.bairros.find((b) => normalizarEntrega(b.nome) === alvo) ??
    cobertura.outros
  );
}

export type DadosDoCliente = {
  nome: string;
  telefone: string;
  modalidade: "ENTREGA" | "RETIRADA";
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  referencia: string;
  pagamento: FormaOnline | "";
  troco: string;
  observacao: string;
};
/** "R$ 1.100,00", "60,5" ou "100" em centavos; vazio não é troco. */
export function trocoEmCentavos(texto: string): number | undefined {
  const limpo = texto.replace(/[^\d,.]/g, "");
  if (!limpo) return undefined;
  const reais = Number(
    /[.,]\d{1,2}$/.test(limpo)
      ? `${limpo.slice(0, limpo.search(/[.,]\d{1,2}$/)).replace(/\D/g, "")}.${limpo.split(/[.,]/).pop()}`
      : limpo.replace(/\D/g, ""),
  );
  return Math.round(reais * 100) || undefined;
}

export type CampoDoPedido = keyof DadosDoCliente;
/** O primeiro problema, na ordem em que os campos aparecem na tela. */
export function erroNosDados(
  d: DadosDoCliente,
  cobertura: CoberturaPublica | null,
  totalCentavos: number,
): { campo: CampoDoPedido; texto: string } | null {
  const erro = (campo: CampoDoPedido, texto: string) => ({ campo, texto });
  if (d.modalidade === "ENTREGA") {
    if (!d.bairro.trim()) return erro("bairro", "Escolha o seu bairro.");
    if (!cobertura || !freteDoBairro(cobertura, d.bairro))
      return erro(
        "bairro",
        "Ainda não entregamos neste bairro. Você pode retirar na loja.",
      );
    if (d.logradouro.trim().length < 2)
      return erro("logradouro", "Informe a rua ou avenida.");
    if (!d.numero.trim())
      return erro("numero", "Informe o número, ou S/N se não tiver.");
  }
  if (d.nome.trim().length < 2) return erro("nome", "Informe o seu nome.");
  if (!/^55\d{10,11}$/.test(normalizarTelefone(d.telefone) ?? ""))
    return erro("telefone", "Informe o WhatsApp com DDD.");
  if (!d.pagamento) return erro("pagamento", "Escolha como você vai pagar.");
  const troco = trocoEmCentavos(d.troco);
  if (d.pagamento === "DINHEIRO" && troco && troco < totalCentavos)
    return erro("troco", "O valor para troco precisa ser maior que o total.");
  return null;
}

export function corpoDoPedido(
  codigo: string,
  d: DadosDoCliente,
  itens: ItemCarrinho[],
  totalCentavos: number,
) {
  return {
    codigo,
    nome: d.nome.trim(),
    telefone: d.telefone.trim(),
    modalidade: d.modalidade,
    ...(d.modalidade === "ENTREGA"
      ? {
          endereco: {
            logradouro: d.logradouro.trim(),
            numero: d.numero.trim(),
            complemento: d.complemento.trim(),
            bairro: d.bairro.trim(),
            referencia: d.referencia.trim(),
          },
        }
      : {}),
    pagamento: d.pagamento,
    trocoParaCentavos:
      d.pagamento === "DINHEIRO" ? trocoEmCentavos(d.troco) : undefined,
    observacao: d.observacao.trim(),
    itens: itens.map(({ produtoId, quantidade, opcoes, observacao }) => ({
      produtoId,
      quantidade,
      opcoes,
      observacao,
    })),
    totalCentavos,
  };
}
