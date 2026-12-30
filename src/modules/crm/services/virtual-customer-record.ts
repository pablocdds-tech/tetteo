import { z } from "zod";
import { pode, type ContextoSessao } from "@/core/sessao/nucleo";
import { variantesTelefoneBrasil } from "@/lib/telefone";
import { isDemoRecipient } from "@/server/atendimento-canal";
import { db } from "@/server/db";
import { pedidosDoCliente } from "@/server/pedidos-cliente";
import type { ClienteAtendimento } from "../atendimento-types";
import { esquemaEnderecoAtendimento } from "../schemas/atendimento";
import type { VirtualCustomerRecord } from "../virtual-types";
import {
  consultarClienteAtendimento,
  criarClienteAtendimento,
} from "./atendimento";
import { CrmError } from "./campaign-domain";
import { crmUser } from "./scope";
import { authorizeVirtual } from "./virtual-runtime";
import { visibleAccount } from "./virtual-visibility";

/**
 * O CADASTRO AO LADO DA CONVERSA.
 *
 * Aqui o telefone atestado pelo canal ENCONTRA o cadastro para quem atende —
 * pessoa que já pode consultá-lo no CRM. Isso não é o vínculo verificado: nada
 * é gravado na conversa, e a IA segue sem conhecer o cliente até um gestor
 * confirmar (`virtual-identity.ts`).
 */

const createSchema = z
  .object({
    storeId: z.string().min(1).max(128),
    requestId: z.string().uuid(),
    name: z.string().trim().min(2).max(160),
  })
  .strict();
const contactSelect = { id: true, name: true, phone: true } as const;
const customerDto = (contact: {
  id: string;
  name: string;
  phone: string | null;
}): ClienteAtendimento => ({
  id: contact.id,
  nome: contact.name,
  telefone: contact.phone,
});
const saiposItems = z.array(
  z.object({
    desc_sale_item: z.string(),
    quantity: z.number(),
    deleted: z.string().optional(),
    id_sale_to: z.number().nullish(),
  }),
);

async function findConversation(
  context: ContextoSessao,
  storeId: string,
  id: string,
  write = false,
) {
  const scope = await authorizeVirtual(context, storeId, write);
  const conversation = await db.avConversation.findFirst({
    where: {
      id,
      organizationId: scope.organizationId,
      storeId,
      account: visibleAccount(context),
    },
    select: {
      id: true,
      contactId: true,
      displayName: true,
      nameSource: true,
      externalCustomerId: true,
      account: { select: { mode: true } },
    },
  });
  if (!conversation)
    throw new CrmError(
      "NOT_FOUND",
      "Conversa indisponível nesta unidade.",
      404,
    );
  const sender = conversation.externalCustomerId;
  const demo = conversation.account.mode === "DEMO" || isDemoRecipient(sender);
  return {
    scope,
    conversation,
    demo,
    phones: demo ? [] : variantesTelefoneBrasil(sender),
  };
}
const activeContact = (organizationId: string, storeId: string) => ({
  storeId,
  store: { organizacaoId: organizationId },
  active: true,
  mergedIntoId: null,
});

/** `chosenId` só desempata entre os cadastros que já têm este telefone. */
export async function getVirtualCustomerRecord(
  context: ContextoSessao,
  storeId: string,
  conversationId: string,
  chosenId?: string,
): Promise<VirtualCustomerRecord> {
  const { scope, conversation, demo, phones } = await findConversation(
    context,
    storeId,
    conversationId,
  );
  const active = activeContact(scope.organizationId, storeId);
  const linked = conversation.contactId
    ? await db.crmContact.findFirst({
        where: { ...active, id: conversation.contactId },
        select: contactSelect,
      })
    : null;
  const matches =
    linked || !phones.length
      ? []
      : await db.crmContact.findMany({
          where: {
            ...active,
            phone: { in: phones.flatMap((phone) => [phone, `+${phone}`]) },
          },
          orderBy: [{ name: "asc" }, { id: "asc" }],
          select: contactSelect,
          take: 10,
        });
  const chosen = matches.find((contact) => contact.id === chosenId);
  const contact =
    linked ?? chosen ?? (matches.length === 1 ? matches[0] : null);
  const ordersAccess = pode(context, "pdv.ver");
  const [detail, recent, sales, count] = await Promise.all([
    contact
      ? consultarClienteAtendimento(crmUser(context), {
          storeId,
          clienteId: contact.id,
        })
      : null,
    ordersAccess
      ? pedidosDoCliente(
          { organizacaoId: scope.organizationId, unidadeId: storeId },
          { clienteId: contact?.id ?? null, telefones: phones },
        )
      : null,
    contact ? recentSales(storeId, contact.id) : [],
    contact ? purchases(storeId, contact.id) : null,
  ]);
  const address = esquemaEnderecoAtendimento.safeParse(
    recent?.ultimaEntrega?.endereco,
  );
  return {
    conversationId,
    situation: linked
      ? "LINKED"
      : contact
        ? "PHONE"
        : matches.length
          ? "AMBIGUOUS"
          : "NONE",
    phone: demo ? null : (phones[0] ?? conversation.externalCustomerId),
    phoneKind: demo ? "DEMO" : phones.length ? "BRAZIL" : "FOREIGN",
    customer: contact ? customerDto(contact) : null,
    candidates: matches.length > 1 ? matches.map(customerDto) : [],
    addresses: detail?.enderecos ?? [],
    suggestion: {
      name:
        conversation.nameSource !== "UNKNOWN"
          ? conversation.displayName
          : (recent?.ultimaEntrega?.destinatario ?? ""),
      address: address.success ? address.data : null,
    },
    purchases: count,
    orders: [
      ...(recent?.pedidos ?? []).map((order) => ({
        id: order.id,
        origin: order.origem,
        number: order.numero,
        createdAt: order.criadoEm,
        mode: order.modalidade,
        status: order.situacao,
        totalCents: order.totalCentavos,
        items: order.itens.map((item) => ({
          name: item.nome,
          quantity: item.quantidade,
        })),
      })),
      ...sales,
    ]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 10),
    ordersAccess,
  };
}

/**
 * Lê a venda Saipos na origem em vez de atualizar a projeção do CRM: um GET
 * repetido pela tela não deve escrever na tabela de vendas da unidade.
 */
async function recentSales(
  storeId: string,
  contactId: string,
): Promise<VirtualCustomerRecord["orders"]> {
  const sales = await db.crmSale.findMany({
    where: { storeId, crmContactId: contactId },
    orderBy: [{ soldAt: "desc" }, { id: "desc" }],
    take: 10,
    select: {
      id: true,
      source: true,
      externalId: true,
      totalAmount: true,
      status: true,
      soldAt: true,
      itemsJson: true,
      saiposVenda: {
        select: {
          totalCentavos: true,
          cancelada: true,
          excluidoEm: true,
          itensSaipos: true,
          complemento: { select: { numeroPedido: true } },
        },
      },
    },
  });
  return sales.map((sale) => {
    const origin = sale.saiposVenda;
    const items = saiposItems.safeParse(origin?.itensSaipos ?? sale.itemsJson);
    const cancelled = origin
      ? origin.cancelada || origin.excluidoEm !== null
      : sale.status === "CANCELLED";
    return {
      id: sale.id,
      origin: sale.source === "SAIPOS" ? "Saipos" : "Venda importada",
      number: origin?.complemento?.numeroPedido ?? sale.externalId,
      createdAt: sale.soldAt.toISOString(),
      mode: null,
      status: cancelled ? "CANCELADO" : "CONCLUIDA",
      totalCents:
        origin?.totalCentavos ?? Math.round(Number(sale.totalAmount) * 100),
      items: items.success
        ? items.data
            .filter((item) => item.deleted !== "Y" && !item.id_sale_to)
            .map((item) => ({
              name: item.desc_sale_item,
              quantity: item.quantity,
            }))
        : [],
    };
  });
}
async function purchases(storeId: string, contactId: string) {
  const result = await db.crmSale.aggregate({
    where: {
      storeId,
      crmContactId: contactId,
      status: "COMPLETED",
      OR: [
        { saiposVendaId: null },
        { saiposVenda: { is: { cancelada: false, excluidoEm: null } } },
      ],
    },
    _count: { id: true },
    _max: { soldAt: true },
  });
  return {
    count: result._count.id,
    lastAt: result._max.soldAt?.toISOString() ?? null,
  };
}

/** O telefone vem do canal: o operador informa só o nome. */
export async function createVirtualCustomer(
  context: ContextoSessao,
  conversationId: string,
  raw: unknown,
) {
  const data = createSchema.parse(raw);
  const { scope, conversation, phones } = await findConversation(
    context,
    data.storeId,
    conversationId,
    true,
  );
  if (!phones.length)
    throw new CrmError(
      "PHONE_UNAVAILABLE",
      "Só é possível cadastrar por aqui quem escreve de um telefone brasileiro.",
      409,
    );
  if (
    conversation.contactId &&
    (await db.crmContact.findFirst({
      where: {
        ...activeContact(scope.organizationId, data.storeId),
        id: conversation.contactId,
      },
      select: { id: true },
    }))
  )
    throw new CrmError(
      "ALREADY_LINKED",
      "Esta conversa já tem um cadastro vinculado. Atualize a tela.",
      409,
    );
  return criarClienteAtendimento(
    crmUser(context),
    {
      storeId: data.storeId,
      chaveUUID: data.requestId,
      nome: data.name,
      telefone: phones[0],
    },
    phones,
  );
}
