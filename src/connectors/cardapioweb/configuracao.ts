import type { Prisma } from "@prisma/client";
import { db } from "@/server/db";
import { ErroCw, type AmbienteCw } from "./config";
import {
  CAPACIDADES_CW,
  DEFINICOES_CW,
  MODOS_CW,
  capacidadesEfetivasCw,
  capacidadesGravadasCw,
  modoCw,
  modoPermiteCw,
  type CapacidadeCw,
  type CapacidadesCw,
  type ModoCw,
} from "./modos";
import type { EscopoCw } from "./seguranca";
import { COTAS_CW, classesDeCotaCw, consumirCotaCw } from "./tentativas";
import type { ControleDeCotaCw } from "./client";

type Leitor = Pick<Prisma.TransactionClient, "cardapioWebConfiguracao">;
type Unidade = Pick<EscopoCw, "organizacaoId" | "unidadeId">;

export async function lerConfiguracaoCw(
  leitor: Leitor,
  escopo: Unidade,
  ambiente: string,
) {
  const row = await leitor.cardapioWebConfiguracao.findUnique({
    where: {
      organizacaoId_unidadeId_ambiente: {
        organizacaoId: escopo.organizacaoId,
        unidadeId: escopo.unidadeId,
        ambiente,
      },
    },
  });
  const modo = modoCw(row?.modo);
  const gravadas = capacidadesGravadasCw(row?.capacidades);
  return {
    modo,
    gravadas,
    efetivas: capacidadesEfetivasCw(modo, gravadas),
    versao: row?.versao ?? 0,
  };
}

/**
 * Grava modo e capacidades. Mudar o modo ou ligar algo que escreve na
 * Cardápio Web exige administrador (permissão total); tudo é auditado.
 */
export async function salvarConfiguracaoCw(
  scope: EscopoCw,
  ambiente: AmbienteCw,
  entrada: {
    modo: string;
    capacidades: Partial<Record<string, boolean>>;
    versao: number;
  },
  administrador: boolean,
) {
  if (!(MODOS_CW as readonly string[]).includes(entrada.modo))
    throw new ErroCw("configuracao_invalida", "Modo de operação inválido.");
  const modo = entrada.modo as ModoCw;
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`cw-config:${scope.organizacaoId}:${scope.unidadeId}:${ambiente}`}, 0))`;
    const antes = await lerConfiguracaoCw(tx, scope, ambiente);
    if (antes.versao !== entrada.versao)
      throw new ErroCw(
        "versao",
        "A configuração mudou em outra tela. Atualize a página e tente de novo.",
      );
    const capacidades = { ...antes.gravadas } as CapacidadesCw;
    for (const chave of CAPACIDADES_CW) {
      const valor = entrada.capacidades[chave];
      if (typeof valor === "boolean") capacidades[chave] = valor;
    }
    for (const chave of CAPACIDADES_CW) {
      if (!capacidades[chave]) continue;
      if (!DEFINICOES_CW[chave].disponivel || !modoPermiteCw(modo, chave))
        capacidades[chave] = false;
    }
    const mudouModo = modo !== antes.modo;
    const ligouEscrita = CAPACIDADES_CW.some(
      (c: CapacidadeCw) =>
        DEFINICOES_CW[c].escreveNoFornecedor &&
        capacidades[c] &&
        !antes.gravadas[c],
    );
    if ((mudouModo || ligouEscrita) && !administrador)
      throw new ErroCw(
        "permissao",
        "Só um administrador pode mudar o modo ou ligar o envio à Cardápio Web.",
      );
    const chave = {
      organizacaoId: scope.organizacaoId,
      unidadeId: scope.unidadeId,
      ambiente,
    };
    const salva = await tx.cardapioWebConfiguracao.upsert({
      where: { organizacaoId_unidadeId_ambiente: chave },
      create: {
        ...chave,
        modo,
        capacidades,
        versao: 1,
        atualizadoPorId: scope.usuarioId,
      },
      update: {
        modo,
        capacidades,
        versao: { increment: 1 },
        atualizadoPorId: scope.usuarioId,
      },
    });
    await tx.auditoria.create({
      data: {
        organizacaoId: scope.organizacaoId,
        unidadeId: scope.unidadeId,
        usuarioId: scope.usuarioId,
        entidade: "CardapioWebConfiguracao",
        entidadeId: salva.id,
        acao: antes.versao ? "ALTEROU" : "CRIOU",
        valoresAntes: { modo: antes.modo, capacidades: antes.gravadas },
        valoresDepois: { modo, capacidades },
      },
    });
  });
}

/**
 * Controle de cota persistido: sobrevive a reinício e vale para todas as
 * instâncias. `dono` é a loja (chave legada) ou o aplicativo (OAuth), porque
 * é assim que o fornecedor divide a cota.
 */
export function controleDeCotaCw(dono: string): ControleDeCotaCw {
  return async (metodo, caminho) => {
    for (const classe of classesDeCotaCw(metodo, caminho)) {
      const chave = `${dono}:${classe}`;
      const esperar = await db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`cw-cota:${chave}`}, 0))`;
        const atual = await tx.cardapioWebCota.findUnique({ where: { chave } });
        const { janela, esperarMs } = consumirCotaCw(
          atual
            ? { inicio: atual.inicio.getTime(), usados: atual.usados }
            : null,
          classe,
          Date.now(),
        );
        if (esperarMs > 0) return esperarMs;
        const dados = {
          inicio: new Date(janela.inicio),
          usados: janela.usados,
        };
        await tx.cardapioWebCota.upsert({
          where: { chave },
          create: { chave, ...dados },
          update: dados,
        });
        return 0;
      });
      if (esperar > 0)
        throw new ErroCw(
          "limite",
          `Limite de consultas à Cardápio Web atingido (${COTAS_CW[classe].limite} por janela). Aguarde.`,
        );
    }
  };
}
