"use server";

import { z } from "zod";
import { executarAcaoOnline } from "./services/acao-online";
import {
  enviarFotoDaVitrine,
  marcarEmFalta,
  pausarCardapio,
  publicarCardapio,
  salvarConfigOnline,
  salvarVitrine,
} from "./services/cardapio-online";
import { recusarPedidoOnline } from "./services/pedidos-online";

export async function salvarConfigOnlineAcao(dados: unknown) {
  return executarAcaoOnline((ctx) => salvarConfigOnline(ctx, dados));
}
export async function publicarCardapioAcao(dados: unknown) {
  return executarAcaoOnline((ctx) => publicarCardapio(ctx, dados));
}
export async function pausarCardapioAcao(dados: unknown) {
  return executarAcaoOnline((ctx) => pausarCardapio(ctx, dados));
}
export async function marcarEmFaltaAcao(dados: unknown) {
  return executarAcaoOnline((ctx) => marcarEmFalta(ctx, dados));
}
export async function salvarVitrineAcao(dados: unknown) {
  return executarAcaoOnline((ctx) => salvarVitrine(ctx, dados));
}
export async function enviarFotoDaVitrineAcao(formulario: FormData) {
  return executarAcaoOnline(async (ctx) => {
    const { chave, foto } = z
      .object({ chave: z.string().min(1).max(120), foto: z.instanceof(File) })
      .parse(Object.fromEntries(formulario));
    return enviarFotoDaVitrine(
      ctx,
      chave,
      new Uint8Array(await foto.arrayBuffer()),
    );
  });
}
export async function recusarPedidoOnlineAcao(dados: unknown) {
  return executarAcaoOnline((ctx) => recusarPedidoOnline(ctx, dados));
}
