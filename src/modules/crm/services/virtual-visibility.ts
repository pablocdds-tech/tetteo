import type { Prisma } from "@prisma/client";
import type { ContextoSessao } from "@/core/sessao/nucleo";

/**
 * NÚMERO PARTICULAR.
 *
 * Preenchido `privateToUserId`, o número e as conversas somem para todos menos
 * uma pessoa — e "todos" inclui quem tem acesso total. É restrição por pessoa,
 * não por papel: por isso entra na consulta, ao lado da unidade, e não no
 * conjunto de permissões. Toda leitura de conta, conversa ou mensagem feita em
 * nome de alguém precisa passar por aqui; o teste de fronteira cobra isso.
 */
export const visibleAccount = (context: Pick<ContextoSessao, "usuario">) =>
  ({
    OR: [{ privateToUserId: null }, { privateToUserId: context.usuario.id }],
  }) satisfies Prisma.AvChannelAccountWhereInput;
