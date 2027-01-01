import { pode, type ContextoSessao } from "@/core/sessao/contexto";
import { db } from "@/server/db";

import { lembretesDeRotina, type LembreteDeRotina } from "../schemas/lembretes";
import { hojeNaLoja } from "../schemas/validade";

import { exigirUnidade } from "./contagens";
import { fusoDaUnidade } from "./fuso";

/**
 * OS LEMBRETES DE ROTINA DE QUEM ESTÁ OLHANDO.
 *
 * Lê as rotinas ativas da loja e a última contagem de cada uma, e entrega os
 * avisos que cabem a esta pessoa agora — a regra é `lembretesDeRotina`
 * (`schemas/lembretes.ts`), pura e testada.
 *
 * É calculado na hora em que a tela abre. Não há job, cron nem envio: nada
 * sai do sistema, e ninguém é avisado fora dele.
 */
export async function lembretesDeQuemOlha(
  contexto: ContextoSessao,
  agora: Date = new Date(),
): Promise<LembreteDeRotina[]> {
  if (!pode(contexto, "estoque.ver")) return [];
  const unidade = exigirUnidade(contexto);
  const podeContar = pode(contexto, "estoque.contar");
  const podeConferir = pode(contexto, "estoque.conferir");
  // Quem só vê o estoque não conta nem confere: não há o que lembrar.
  if (!podeContar && !podeConferir) return [];

  const [rotinas, fuso] = await Promise.all([
    db.rotinaDeContagem.findMany({
      where: { unidadeId: unidade.id, ativo: true },
      select: {
        id: true,
        nome: true,
        recorrencia: true,
        diaDaSemana: true,
        diaDoMes: true,
        horarioLimite: true,
        obrigatoria: true,
        responsavelId: true,
        conferenteId: true,
        contagens: {
          where: { canceladaEm: null, status: { not: "CANCELADA" } },
          orderBy: { referencia: "desc" },
          take: 5,
          select: {
            id: true,
            status: true,
            referencia: true,
            enviadaEm: true,
          },
        },
      },
    }),
    fusoDaUnidade(unidade.id),
  ]);
  if (rotinas.length === 0) return [];

  const responsaveis = [
    ...new Set(
      rotinas.map((r) => r.responsavelId).filter((v): v is string => !!v),
    ),
  ];
  const nomes = new Map(
    responsaveis.length === 0
      ? []
      : (
          await db.usuario.findMany({
            where: { id: { in: responsaveis } },
            select: { id: true, nome: true },
          })
        ).map((u) => [u.id, u.nome]),
  );

  return lembretesDeRotina(
    rotinas.map((r) => {
      // Enviada ou aprovada: quem conta já entregou. O dia é o do envio, no
      // relógio da loja (contagem antiga, sem envio, vale pela referência).
      const entregue = r.contagens.find(
        (c) => c.status === "ENVIADA" || c.status === "FECHADA",
      );
      const emAndamento = r.contagens.find(
        (c) => c.status === "ABERTA" || c.status === "RECONTAGEM",
      );
      return {
        id: r.id,
        nome: r.nome,
        recorrencia: r.recorrencia,
        diaDaSemana: r.diaDaSemana,
        diaDoMes: r.diaDoMes,
        horarioLimite: r.horarioLimite,
        obrigatoria: r.obrigatoria,
        responsavelId: r.responsavelId,
        responsavel: r.responsavelId
          ? (nomes.get(r.responsavelId) ?? null)
          : null,
        conferenteId: r.conferenteId,
        ultimaEntregueNoDia: entregue
          ? hojeNaLoja(entregue.enviadaEm ?? entregue.referencia, fuso)
          : null,
        contagemEmAndamentoId: emAndamento?.id ?? null,
      };
    }),
    { usuarioId: contexto.usuario.id, podeContar, podeConferir },
    agora,
    fuso,
  );
}
