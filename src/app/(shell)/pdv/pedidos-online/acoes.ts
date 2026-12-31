"use server";

import { z } from "zod";
import { executarAcaoOnline } from "@/modules/pdv/services/acao-online";
import { aceitarComCadastro } from "./aceitar";

export async function aceitarPedidoOnlineAcao(id: unknown) {
  return executarAcaoOnline((ctx) =>
    aceitarComCadastro(ctx, z.string().min(1).max(100).parse(id)),
  );
}
