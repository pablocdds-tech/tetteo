import { createHash } from "node:crypto";
import { z } from "zod";
import { normalizarTelefone } from "@/lib/telefone";
import type { ItemCarrinho, ProdutoPdv } from "../types";
import { ErroPdv } from "../schemas/erro";
import { calcularPedido } from "../schemas/venda";
import { chaveOpcao, chaveProduto, nomeBonito } from "./cardapio";
import { CODIGO } from "./codigo";
import { FORMAS_ONLINE, NOME_FORMA, type FormaOnline } from "./formas";

/**
 * O PEDIDO QUE CHEGA SEM LOGIN — por isso sem confiança.
 *
 * O navegador manda escolhas e o total que mostrou; nunca preço, frete ou área.
 */
const texto = (min: number, max: number) => z.string().trim().min(min).max(max);
const codigoInterno = texto(1, 100);
export const esquemaPedidoOnline = z
  .object({
    /**
     * Criado no aparelho do cliente: identifica a tentativa e abre o
     * acompanhamento. Resposta perdida não deixa ninguém sem o link.
     */
    codigo: z.string().regex(CODIGO),
    nome: texto(2, 80),
    telefone: texto(8, 25)
      .transform((v) => normalizarTelefone(v) ?? "")
      .refine(
        (v) => /^55[1-9][1-9](?:9\d{8}|[2-5]\d{7})$/.test(v),
        "Confira o número do WhatsApp, com DDD.",
      ),
    modalidade: z.enum(["ENTREGA", "RETIRADA"]),
    endereco: z
      .object({
        logradouro: texto(2, 150),
        numero: texto(1, 20),
        complemento: texto(0, 150),
        bairro: texto(2, 80),
        referencia: texto(0, 300),
      })
      .strict()
      .optional(),
    pagamento: z.enum(FORMAS_ONLINE),
    trocoParaCentavos: z.number().int().min(1).max(1_000_000).optional(),
    observacao: texto(0, 300),
    itens: z
      .array(
        z
          .object({
            produtoId: codigoInterno,
            quantidade: z.number().int().min(1).max(20),
            opcoes: z.array(codigoInterno).max(40),
            observacao: texto(0, 140),
          })
          .strict(),
      )
      .min(1)
      .max(30),
    /** O que a tela mostrou. O servidor confere; nunca grava este valor. */
    totalCentavos: z.number().int().min(1).max(100_000_000),
  })
  .strict()
  .superRefine((d, ctx) => {
    if ((d.modalidade === "ENTREGA") !== (d.endereco !== undefined))
      ctx.addIssue({
        code: "custom",
        path: ["endereco"],
        message: "Informe o endereço da entrega.",
      });
    if (d.trocoParaCentavos === undefined) return;
    if (d.pagamento !== "DINHEIRO")
      ctx.addIssue({
        code: "custom",
        path: ["trocoParaCentavos"],
        message: "Troco só vale para pagamento em dinheiro.",
      });
    else if (d.trocoParaCentavos < d.totalCentavos)
      ctx.addIssue({
        code: "custom",
        path: ["trocoParaCentavos"],
        message: "O valor para troco precisa ser maior que o total.",
      });
  });
export type EntradaPedidoOnline = z.infer<typeof esquemaPedidoOnline>;

export function conferirItensOnline(
  produtos: ProdutoPdv[],
  itens: ItemCarrinho[],
  emFalta: string[],
  categoriasOcultas: string[],
) {
  const falta = new Set(emFalta);
  const visiveis = produtos.filter(
    (p) => !categoriasOcultas.includes(p.categoria),
  );
  for (const item of itens) {
    const produto = visiveis.find((p) => p.id === item.produtoId);
    if (!produto)
      throw new ErroPdv(
        "Um item da sua sacola saiu do cardápio. Atualize a página e escolha de novo.",
      );
    const acabou = falta.has(chaveProduto(produto.id))
      ? produto.nome
      : produto.grupos
          .flatMap((g) => g.opcoes)
          .find(
            (o) => item.opcoes.includes(o.id) && falta.has(chaveOpcao(o.nome)),
          )?.nome;
    if (acabou)
      throw new ErroPdv(
        `${nomeBonito(acabou)} acabou agora há pouco. Tire da sacola ou escolha outra opção.`,
      );
  }
  return calcularPedido(visiveis, itens, 0, 0);
}

/** Vai para a via da cozinha: primeiro nome e pagamento, nunca o telefone. */
export function observacaoParaCozinha(p: {
  nome: string;
  modalidade: string;
  pagamento: string;
  trocoParaCentavos: number | null;
  observacao: string;
}) {
  const troco = p.trocoParaCentavos
    ? `, troco para ${(p.trocoParaCentavos / 100)
        .toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
        .replace(/\s/g, " ")}`
    : "";
  return [
    `Cardápio online: ${primeiroNome(p.nome)}.`,
    `Pagamento na ${p.modalidade === "ENTREGA" ? "entrega" : "retirada"}: ${NOME_FORMA[p.pagamento as FormaOnline]}${troco}.`,
    p.observacao,
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 500);
}
export const primeiroNome = (nome: string) =>
  nome.trim().split(/\s+/)[0].slice(0, 40);

export const resumirCodigo = (codigo: string) =>
  createHash("sha256").update(codigo).digest("hex");
