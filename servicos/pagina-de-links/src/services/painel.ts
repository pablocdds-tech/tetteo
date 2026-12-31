import "server-only";
import { randomUUID } from "node:crypto";
import {
  podeMudar,
  STATUS_CANDIDATURA,
  STATUS_SUGESTAO,
  validarBloqueio,
  type Bloqueio,
  type Sessao,
  type StatusDaCandidatura,
  type StatusDaSugestao,
} from "@/domain/painel";
import type { Reserva, StatusDaReserva } from "@/domain/reservas";
import type { ConfiguracaoDoSite } from "@/domain/types";
import {
  acrescentar,
  comTrava,
  gravarLista,
  lerArquivo,
  lerLinhas,
  lerLista,
  regravarLinhas,
  removerArquivo,
} from "./armazenamento";
import { lerReservas } from "./reservas";

export type Candidatura = {
  id: string;
  criadoEm: string;
  nome: string;
  telefone: string;
  email?: string;
  bairro?: string;
  cargos: string[];
  turnos: string[];
  lojaId?: string;
  fimDeSemana?: boolean;
  transporte?: boolean;
  experiencia?: string;
  motivo?: string;
  curriculo?: string;
  consentimento: { aceitoEm: string; texto: string };
  status: StatusDaCandidatura;
};
export type SugestaoGravada = {
  id: string;
  criadoEm: string;
  nome: string;
  texto: string;
  status: StatusDaSugestao;
  resposta: string | null;
};

/** Todo acesso a dado pessoal e toda mudança feita pelo painel ficam registrados: quem, quando, o quê. */
const auditar = (quem: Sessao, acao: string, alvo: string, detalhe?: string) =>
  acrescentar("auditoria", {
    quando: new Date().toISOString(),
    usuario: quem.usuario,
    acao,
    alvo,
    detalhe,
  });

type Resultado = { ok: true } | { ok: false; mensagem: string };
const falha = (mensagem: string): Resultado => ({ ok: false, mensagem });

// ── Reservas ───────────────────────────────────────────────────────────────
export async function reservasDoDia(
  data: string,
  lojaId?: string,
): Promise<Reserva[]> {
  return (await lerReservas())
    .filter((r) => r.data === data && (!lojaId || r.lojaId === lojaId))
    .sort(
      (a, b) =>
        a.inicioMin - b.inicioMin || a.criadoEm.localeCompare(b.criadoEm),
    );
}

export function mudarStatusDaReserva(
  quem: Sessao,
  id: string,
  para: StatusDaReserva,
): Promise<Resultado & { reserva?: Reserva }> {
  return comTrava("reservas", async () => {
    const todas = await lerReservas();
    const r = todas.find((x) => x.id === id);
    if (!r) return falha("Reserva não encontrada.");
    if (!podeMudar(r.status, para))
      return falha("Essa mudança não é possível a partir da situação atual.");
    const de = r.status;
    r.status = para;
    r.historico.push({
      quando: new Date().toISOString(),
      evento: `${para} por ${quem.usuario}`,
    });
    await gravarLista("reservas", todas);
    await auditar(quem, "reserva.status", r.codigo, `${de} → ${para}`);
    return { ok: true, reserva: r };
  });
}

export const listarBloqueios = async () =>
  (await lerLista<Bloqueio>("bloqueios")).sort(
    (a, b) =>
      a.data.localeCompare(b.data) ||
      (a.inicio ?? "").localeCompare(b.inicio ?? ""),
  );

export function criarBloqueio(
  quem: Sessao,
  cfg: ConfiguracaoDoSite,
  b: {
    lojaId: string;
    data: string;
    inicio?: string;
    fim?: string;
    motivo?: string;
  },
): Promise<Resultado> {
  return comTrava("bloqueios", async () => {
    const erro = validarBloqueio(
      b,
      cfg.lojas.filter((l) => l.reservas?.ativa).map((l) => l.id),
    );
    if (erro) return falha(erro);
    const lista = await lerLista<Bloqueio>("bloqueios");
    const novo: Bloqueio = {
      id: randomUUID(),
      lojaId: b.lojaId,
      data: b.data,
      inicio: b.inicio || undefined,
      fim: b.fim || undefined,
      motivo: b.motivo?.trim() || undefined,
      criadoPor: quem.usuario,
      criadoEm: new Date().toISOString(),
    };
    await gravarLista("bloqueios", [...lista, novo]);
    await auditar(
      quem,
      "bloqueio.criar",
      novo.id,
      `${b.lojaId} ${b.data} ${b.inicio ?? "dia inteiro"}${b.fim ? `–${b.fim}` : ""}`,
    );
    return { ok: true };
  });
}

export function removerBloqueio(quem: Sessao, id: string): Promise<Resultado> {
  return comTrava("bloqueios", async () => {
    const lista = await lerLista<Bloqueio>("bloqueios");
    if (!lista.some((b) => b.id === id))
      return falha("Bloqueio não encontrado.");
    await gravarLista(
      "bloqueios",
      lista.filter((b) => b.id !== id),
    );
    await auditar(quem, "bloqueio.remover", id);
    return { ok: true };
  });
}

// ── Candidaturas ───────────────────────────────────────────────────────────
export const listarCandidaturas = async () =>
  (await lerLinhas<Candidatura>("candidaturas")).sort((a, b) =>
    b.criadoEm.localeCompare(a.criadoEm),
  );

export function mudarStatusDaCandidatura(
  quem: Sessao,
  id: string,
  para: string,
): Promise<Resultado> {
  return comTrava("candidaturas", async () => {
    if (!STATUS_CANDIDATURA.includes(para as StatusDaCandidatura))
      return falha("Situação inválida.");
    const lista = await lerLinhas<Candidatura>("candidaturas");
    const c = lista.find((x) => x.id === id);
    if (!c) return falha("Candidatura não encontrada.");
    c.status = para as StatusDaCandidatura;
    await regravarLinhas("candidaturas", lista);
    await auditar(quem, "candidatura.status", id, para);
    return { ok: true };
  });
}

/** Exclusão definitiva, com o currículo: é como se atende a um pedido de apagar os dados. */
export function excluirCandidatura(
  quem: Sessao,
  id: string,
): Promise<Resultado> {
  return comTrava("candidaturas", async () => {
    const lista = await lerLinhas<Candidatura>("candidaturas");
    const c = lista.find((x) => x.id === id);
    if (!c) return falha("Candidatura não encontrada.");
    if (c.curriculo) await removerArquivo(c.curriculo);
    await regravarLinhas(
      "candidaturas",
      lista.filter((x) => x.id !== id),
    );
    await auditar(quem, "candidatura.excluir", id);
    return { ok: true };
  });
}

export async function curriculoDe(
  quem: Sessao,
  id: string,
): Promise<{ bytes: Buffer; tipo: string; nome: string } | null> {
  const c = (await lerLinhas<Candidatura>("candidaturas")).find(
    (x) => x.id === id,
  );
  if (!c?.curriculo) return null;
  const bytes = await lerArquivo(c.curriculo);
  if (!bytes) return null;
  await auditar(quem, "candidatura.curriculo", id);
  const ext = c.curriculo.split(".").pop()!;
  const tipo =
    ext === "pdf"
      ? "application/pdf"
      : ext === "docx"
        ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        : "application/msword";
  // O nome do download é montado aqui, só com letras e números do nome da pessoa.
  const base =
    c.nome
      .normalize("NFD")
      .replace(/[^A-Za-z0-9 ]/g, "")
      .trim()
      .replace(/\s+/g, "-")
      .slice(0, 40) || "candidato";
  return { bytes, tipo, nome: `curriculo-${base}.${ext}` };
}

// ── Sugestões ──────────────────────────────────────────────────────────────
export const listarSugestoes = async () =>
  (await lerLinhas<SugestaoGravada>("sugestoes")).sort((a, b) =>
    b.criadoEm.localeCompare(a.criadoEm),
  );

export function atualizarSugestao(
  quem: Sessao,
  id: string,
  status: string,
  resposta: string,
): Promise<Resultado> {
  return comTrava("sugestoes", async () => {
    if (!STATUS_SUGESTAO.includes(status as StatusDaSugestao))
      return falha("Situação inválida.");
    if (resposta.length > 600) return falha("A anotação ficou longa demais.");
    const lista = await lerLinhas<SugestaoGravada>("sugestoes");
    const s = lista.find((x) => x.id === id);
    if (!s) return falha("Sugestão não encontrada.");
    s.status = status as StatusDaSugestao;
    s.resposta = resposta.trim() || null;
    await regravarLinhas("sugestoes", lista);
    await auditar(quem, "sugestao.atualizar", id, status);
    return { ok: true };
  });
}

export const registrarAcesso = (quem: Sessao, area: string) =>
  auditar(quem, "acesso", area);

/** Reserva pelo identificador, para o reenvio de aviso. */
export async function reservaPorId(id: string): Promise<Reserva | undefined> {
  return (await lerReservas()).find((r) => r.id === id);
}
