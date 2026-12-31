"use server";

import {
  baixarFotoCw,
  traduzirVitrineCw,
} from "@/connectors/cardapioweb/vitrine-externa";
import { ErroPdv } from "@/modules/pdv/schemas/erro";
import { executarAcaoOnline } from "@/modules/pdv/services/acao-online";
import { preencherVitrine } from "@/modules/pdv/services/cardapio-online";

const TAMANHO_MAXIMO = 700_000;

/** Textos e fotos saem do mesmo arquivo usado para importar os produtos. */
export async function trazerVitrineAcao(texto: unknown) {
  return executarAcaoOnline(async (ctx) => {
    let conteudo: unknown = null;
    if (typeof texto === "string" && texto.length <= TAMANHO_MAXIMO)
      try {
        conteudo = JSON.parse(texto);
      } catch {
        // Cai na mesma recusa de um arquivo que não é cardápio.
      }
    const externos = traduzirVitrineCw(conteudo);
    if (!externos)
      throw new ErroPdv(
        "Este não parece ser o arquivo do cardápio do Cardápio Web. Escolha o arquivo .json do cardápio completo.",
      );
    return preencherVitrine(ctx, externos, baixarFotoCw);
  });
}
