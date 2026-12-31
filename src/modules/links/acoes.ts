"use server";

import { z } from "zod";
import { executarAcao } from "./services/acao";
import {
  carregarVersao,
  descartarRascunho,
  enviarImagem,
  publicar,
  salvarSecao,
  tirarDoAr,
} from "./services/conteudo";
import { ErroLinks } from "./services/escopo";
import { arquivarSugestao } from "./services/sugestoes";

const texto = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};

/** Um formulário do editor: `secao` diz o que fazer, `ficha` o que a tela mostrava. */
export async function editarPaginaAcao(formulario: FormData) {
  return executarAcao(async (ctx) => {
    const secao = texto(formulario, "secao");
    const ficha = texto(formulario, "ficha");
    switch (secao) {
      case "publicar":
        return publicar(ctx, ficha);
      case "descartar":
        return descartarRascunho(ctx, ficha);
      case "tirarDoAr":
        return tirarDoAr(ctx, ficha);
      case "restaurar":
        return carregarVersao(
          ctx,
          z.coerce
            .number()
            .int()
            .min(1)
            .catch(0)
            .parse(texto(formulario, "alvo")),
          ficha,
        );
    }
    const campos: Record<string, string> = {};
    for (const [k, v] of formulario)
      if (typeof v === "string") campos[k] = v.slice(0, 5000);
    if (Object.keys(campos).length > 2000)
      throw new ErroLinks("Formulário grande demais.");
    return salvarSecao(ctx, secao, campos, ficha);
  });
}

export async function enviarImagemAcao(formulario: FormData) {
  return executarAcao(async (ctx) => {
    const imagem = formulario.get("imagem");
    if (!(imagem instanceof File) || !imagem.size)
      throw new ErroLinks("Escolha uma imagem.");
    await enviarImagem(ctx, new Uint8Array(await imagem.arrayBuffer()));
  });
}

export async function arquivarSugestaoAcao(id: string, arquivar: boolean) {
  return executarAcao((ctx) =>
    arquivarSugestao(
      ctx,
      z.string().max(60).parse(id),
      z.boolean().parse(arquivar),
    ),
  );
}
