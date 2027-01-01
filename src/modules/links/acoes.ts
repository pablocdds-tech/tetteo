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
import type { Nivel } from "./pagina/entrega";
import { configurarEntrega, escolherEntrega } from "./services/entrega";
import { criarParceiro, encerrarParceiro } from "./services/numeros";
import { analisarPagina } from "./services/analise";
import {
  conectarInstagram,
  desconectar,
  escolherLugar,
  mostrarInstagram,
  procurarNoGoogle,
} from "./services/conexoes";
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

/** Vale na hora: o cliente vê em segundos, sem rascunho nem publicação. */
export async function escolherEntregaAcao(formulario: FormData) {
  return executarAcao(async (ctx) => {
    await escolherEntrega(ctx, texto(formulario, "nivel"));
  });
}
export async function configurarEntregaAcao(formulario: FormData) {
  return executarAcao(async (ctx) => {
    const faixa = (n: Nivel) => ({
      de: Number(texto(formulario, `${n}.de`) || NaN),
      ate: Number(texto(formulario, `${n}.ate`) || NaN),
    });
    await configurarEntrega(ctx, {
      mostrar: texto(formulario, "mostrar") === "sim",
      faixas: {
        ultraRapida: faixa("ultraRapida"),
        rapida: faixa("rapida"),
        longa: faixa("longa"),
      },
    });
    return "Salvo. Já vale para o cliente.";
  });
}

export async function criarParceiroAcao(formulario: FormData) {
  return executarAcao(async (ctx) => {
    await criarParceiro(ctx, texto(formulario, "nome"));
    return "Link criado.";
  });
}
export async function encerrarParceiroAcao(formulario: FormData) {
  return executarAcao((ctx) => encerrarParceiro(ctx, texto(formulario, "id")));
}

export async function analisarPaginaAcao() {
  return executarAcao(async (ctx) => {
    const { porIA } = await analisarPagina(ctx);
    return porIA !== false
      ? "Análise pronta."
      : "A IA não respondeu agora. Esta análise veio só das regras do Tetteo.";
  });
}

export async function conectarInstagramAcao(formulario: FormData) {
  return executarAcao(async (ctx) => {
    await conectarInstagram(ctx, texto(formulario, "codigo"));
  });
}
export async function mostrarInstagramAcao(formulario: FormData) {
  return executarAcao((ctx) =>
    mostrarInstagram(ctx, texto(formulario, "mostrar") === "sim"),
  );
}
export async function desconectarAcao(formulario: FormData) {
  return executarAcao((ctx) => desconectar(ctx, texto(formulario, "tipo")));
}
export async function procurarNoGoogleAcao(formulario: FormData) {
  return executarAcao((ctx) =>
    procurarNoGoogle(
      ctx,
      texto(formulario, "chave"),
      texto(formulario, "busca"),
    ),
  );
}
export async function escolherLugarAcao(formulario: FormData) {
  return executarAcao((ctx) =>
    escolherLugar(
      ctx,
      texto(formulario, "lugarId"),
      texto(formulario, "rotulo"),
    ),
  );
}

export async function enviarImagemAcao(formulario: FormData) {
  return executarAcao(async (ctx) => {
    const imagem = formulario.get("imagem");
    if (!(imagem instanceof File) || !imagem.size)
      throw new ErroLinks("Escolha uma imagem.");
    return enviarImagem(ctx, new Uint8Array(await imagem.arrayBuffer()));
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
