import type { ContextoSessao } from "@/core/sessao/nucleo";
import { db } from "@/server/db";
import {
  avisosDaMudanca,
  jaAvisado,
  lembretesDevidos,
  montarAviso,
  numeroParaEnvio,
  paraALoja,
  type RegistroDeAviso,
  type ResultadoDoEnvio,
  type TipoDeAviso,
} from "../pagina/avisos";
import { relogioLocal } from "../pagina/horarios";
import type { Reserva } from "../pagina/reservas";
import type { ConfiguracaoDoSite } from "../pagina/types";
import { ErroLinks, exigirEscopo, type EscopoLinks } from "./escopo";
import { paginaNoAr } from "./publico";
import { paraReserva } from "./reservas";

/**
 * OS AVISOS DE RESERVA POR WHATSAPP.
 *
 * Quem fala com o WhatsApp é o conector, e um App não o importa: a costura em
 * `src/app` entrega o `Enviar`. Saem pelo número que a equipe escolheu na tela;
 * sem número escolhido, nada sai.
 */
export type Enviar = (
  canal: EscopoLinks & { canalId: string },
  numero: string,
  texto: string,
) => Promise<ResultadoDoEnvio>;

type Pagina = EscopoLinks & {
  cfg: ConfiguracaoDoSite;
  canalAvisosId: string | null;
};

const paraRegistro = (a: {
  reservaId: string;
  tipo: string;
  destino: string;
  resultado: string;
  motivo: string | null;
  quando: Date;
}): RegistroDeAviso => ({
  reservaId: a.reservaId,
  codigo: "",
  tipo: a.tipo as TipoDeAviso,
  destino: a.destino as RegistroDeAviso["destino"],
  resultado: a.resultado as RegistroDeAviso["resultado"],
  motivo: a.motivo ?? undefined,
  quando: a.quando.toISOString(),
});
export { paraRegistro };

/** Nulo quando não havia o que enviar: desligado, sem número ou já enviado. */
export async function avisar(
  enviar: Enviar,
  pagina: Pagina,
  reserva: Reserva,
  tipo: TipoDeAviso,
  opcoes: { reenviadoPor?: string; mesmoIncerto?: boolean } = {},
): Promise<ResultadoDoEnvio | null> {
  const { cfg, canalAvisosId: canalId } = pagina;
  const loja = cfg.lojas.find((l) => l.id === reserva.lojaId);
  if (!canalId || !loja || cfg.avisos?.ativos?.[tipo] === false) return null;
  const destino = paraALoja(tipo) ? "loja" : "cliente";
  // Reserva a vez antes de enviar: dois pedidos juntos não mandam duas vezes, e
  // uma queda no meio deixa "incerto", que ninguém repete sem olhar.
  const vez = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`links-aviso:${reserva.id}:${tipo}`},0))`;
    const anteriores = (
      await tx.linksAviso.findMany({ where: { reservaId: reserva.id, tipo } })
    ).map(paraRegistro);
    const bloqueia = opcoes.mesmoIncerto
      ? anteriores.some((r) => r.resultado === "aceito")
      : jaAvisado(anteriores, reserva.id, tipo);
    return bloqueia
      ? null
      : tx.linksAviso.create({
          data: {
            reservaId: reserva.id,
            tipo,
            destino,
            motivo: "O envio não terminou.",
            reenviadoPor: opcoes.reenviadoPor,
          },
        });
  });
  if (!vez) return null;
  const numero = numeroParaEnvio(
    destino === "loja" ? loja.canais.whatsapp?.numero : reserva.telefone,
  );
  let r: ResultadoDoEnvio;
  try {
    r = numero
      ? await enviar(
          {
            organizacaoId: pagina.organizacaoId,
            unidadeId: pagina.unidadeId,
            canalId,
          },
          numero,
          montarAviso(tipo, reserva, loja, cfg),
        )
      : {
          tipo: "nao-chegou",
          motivo:
            destino === "loja"
              ? "A loja não tem WhatsApp cadastrado."
              : "O telefone da reserva não serve para envio.",
        };
  } catch {
    r = { tipo: "incerto", motivo: "O envio foi interrompido." };
  }
  await db.linksAviso.update({
    where: { id: vez.id },
    data: {
      resultado: r.tipo === "desligado" ? "nao-chegou" : r.tipo,
      motivo: "motivo" in r ? r.motivo.slice(0, 200) : null,
      idMensagem: r.tipo === "aceito" ? r.idMensagem.slice(0, 80) : null,
    },
  });
  return r;
}

/** Um aviso que falha nunca desfaz nem atrasa a reserva. */
export async function avisarMudanca(
  enviar: Enviar,
  pagina: Pagina,
  reserva: Reserva,
  evento: Parameters<typeof avisosDaMudanca>[0],
) {
  for (const tipo of avisosDaMudanca(evento))
    try {
      await avisar(enviar, pagina, reserva, tipo);
    } catch (erro) {
      console.error(
        "[página de links] falha ao avisar:",
        erro instanceof Error ? erro.name : "erro desconhecido",
      );
    }
}

export async function rodarLembretes(
  enviar: Enviar,
  pagina: Pagina,
  opcoes: { agora?: Date; manual?: boolean; por?: string } = {},
) {
  const agora = opcoes.agora ?? new Date();
  const resumo = { enviados: 0, incertos: 0, falhas: 0 };
  if (!pagina.canalAvisosId) return resumo;
  const amanhaOuPerto = [0, 1, 2].map((n) =>
    new Date(agora.getTime() + n * 86_400_000).toISOString().slice(0, 10),
  );
  const linhas = await db.linksReserva.findMany({
    where: {
      organizacaoId: pagina.organizacaoId,
      unidadeId: pagina.unidadeId,
      status: "confirmada",
      data: { in: amanhaOuPerto },
    },
    include: { avisos: true },
  });
  const devidos = lembretesDevidos(
    linhas.map(paraReserva),
    linhas.flatMap((l) => l.avisos.map(paraRegistro)),
    pagina.cfg,
    agora,
    relogioLocal,
    { manual: opcoes.manual },
  );
  for (const reserva of devidos) {
    const r = await avisar(enviar, pagina, reserva, "lembreteVespera", {
      reenviadoPor: opcoes.por,
    });
    if (r?.tipo === "aceito") resumo.enviados++;
    else if (r?.tipo === "incerto") resumo.incertos++;
    else if (r) resumo.falhas++;
  }
  return resumo;
}

const INTERVALO_MS = 5 * 60_000;
/** Cada lembrete sai uma vez só: repetir a rodada, ou ter duas cópias do servidor, é inofensivo. */
export function iniciarRelogioDosLembretes(enviar: Enviar) {
  const estado = globalThis as typeof globalThis & {
    linksLembretes?: ReturnType<typeof setInterval>;
  };
  if (process.env.NODE_ENV === "test" || estado.linksLembretes) return;
  let ocupado = false;
  estado.linksLembretes = setInterval(async () => {
    if (ocupado) return;
    ocupado = true;
    try {
      const pagina = await paginaNoAr();
      if (pagina) await rodarLembretes(enviar, pagina);
    } catch {
      console.error("[página de links] lembretes temporariamente parados.");
    } finally {
      ocupado = false;
    }
  }, INTERVALO_MS);
  estado.linksLembretes.unref();
}

// ---------------------------------------------------------------- número

/**
 * Números que podem avisar clientes: os de atendimento da unidade, pela
 * Evolution. Número particular, de uma pessoa só, nunca entra na lista.
 */
const candidatos = (escopo: EscopoLinks) => ({
  organizationId: escopo.organizacaoId,
  storeId: escopo.unidadeId,
  mode: "EVOLUTION",
  privateToUserId: null,
  connection: { isNot: null },
});

export async function listarNumeros(ctx: ContextoSessao) {
  const escopo = await exigirEscopo(ctx, "links.editar");
  const [numeros, pagina] = await Promise.all([
    db.avChannelAccount.findMany({
      where: candidatos(escopo),
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    db.linksPagina.findUnique({
      where: { organizacaoId_unidadeId: escopo },
      select: { canalAvisosId: true },
    }),
  ]);
  return { numeros, escolhido: pagina?.canalAvisosId ?? null };
}

export async function escolherNumero(ctx: ContextoSessao, id: string | null) {
  const escopo = await exigirEscopo(ctx, "links.editar");
  if (
    id &&
    !(await db.avChannelAccount.count({ where: { ...candidatos(escopo), id } }))
  )
    throw new ErroLinks("Este número não pode enviar avisos.");
  await db.$transaction(async (tx) => {
    const { count } = await tx.linksPagina.updateMany({
      where: escopo,
      data: { canalAvisosId: id },
    });
    if (!count)
      throw new ErroLinks("Salve alguma parte da página antes de continuar.");
    await tx.auditoria.create({
      data: {
        ...escopo,
        usuarioId: ctx.usuario.id,
        entidade: "LinksPagina",
        entidadeId: escopo.unidadeId,
        acao: "ALTEROU",
        valoresDepois: { canalAvisosId: id },
      },
    });
  });
}

/** Na hora de enviar, de novo: o número pode ter virado particular depois. */
export const numeroAindaServe = async (c: EscopoLinks & { canalId: string }) =>
  (await db.avChannelAccount.count({
    where: { ...candidatos(c), id: c.canalId },
  })) > 0;
