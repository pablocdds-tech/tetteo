import { createHash } from "node:crypto";

/**
 * IDENTIFICADORES ESTÁVEIS.
 *
 * O padrão exige UUID em menu, categoria, item, oferta, grupo e opção. O Tetteo
 * não guarda esses UUID: gera sempre os mesmos a partir da loja, do tipo e do
 * id interno (UUID versão 5, RFC 4122). O caminho de volta é o `externalCode`.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Espaço de nomes do Tetteo para o Open Delivery. Nunca muda. */
export const ESPACO_OD = "6f0e3c1a-9b7d-5e42-8a1c-4d2f7b9e0c35";

export function uuidV5(nome: string, namespace: string): string {
  if (!UUID.test(namespace)) throw new Error("Espaço de nomes inválido.");
  const bytes = createHash("sha1")
    .update(Buffer.from(namespace.replace(/-/g, ""), "hex"))
    .update(nome, "utf8")
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = bytes.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// JSON evita que "a" + "b:c" e "a:b" + "c" gerem o mesmo nome.
const gerar = (merchantId: string, tipo: string, ...partes: string[]) =>
  uuidV5(JSON.stringify([merchantId, tipo, ...partes]), ESPACO_OD);

export type TipoServicoOd = "DELIVERY" | "TAKEOUT";

/** Os identificadores de uma loja. */
export function idsOd(merchantId: string) {
  return {
    menu: () => gerar(merchantId, "menu"),
    categoria: (nome: string) => gerar(merchantId, "categoria", nome),
    item: (produtoId: string) => gerar(merchantId, "item", produtoId),
    oferta: (produtoId: string) => gerar(merchantId, "oferta", produtoId),
    grupo: (produtoId: string, grupoId: string) =>
      gerar(merchantId, "grupo", produtoId, grupoId),
    opcao: (produtoId: string, grupoId: string, opcaoId: string) =>
      gerar(merchantId, "opcao", produtoId, grupoId, opcaoId),
    itemDaOpcao: (opcaoId: string) => gerar(merchantId, "item-opcao", opcaoId),
    servico: (tipo: TipoServicoOd) => gerar(merchantId, "servico", tipo),
    horarios: (tipo: TipoServicoOd) => gerar(merchantId, "horarios", tipo),
    disponibilidade: (chave: string) =>
      gerar(merchantId, "disponibilidade", chave),
  };
}
export type IdsOd = ReturnType<typeof idsOd>;

/** Chave idempotente da venda: o mesmo pedido nunca vira duas vendas. */
export function chaveDaVenda(conexaoId: string, orderId: string) {
  return uuidV5(JSON.stringify(["venda", conexaoId, orderId]), ESPACO_OD);
}
