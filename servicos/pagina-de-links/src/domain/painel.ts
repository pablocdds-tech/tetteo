/** Regras do painel da loja: quem pode o quê e quais mudanças de situação são válidas. */
import type { StatusDaReserva } from "./reservas";

export const PAPEIS = [
  "reservas",
  "candidaturas",
  "sugestoes",
  "conteudo",
] as const;
export type Papel = (typeof PAPEIS)[number];

export type Usuario = { usuario: string; hash: string; papeis: Papel[] };
export type Sessao = { usuario: string; papeis: Papel[]; expira: number };

/** Lê a lista de usuários da variável de ambiente. Entrada malformada é descartada, nunca "liberada". */
export function lerUsuarios(json: string | undefined): Usuario[] {
  if (!json) return [];
  let lista: unknown;
  try {
    lista = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(lista)) return [];
  return lista.flatMap((u) => {
    if (!u || typeof u !== "object") return [];
    const { usuario, hash, papeis } = u as Record<string, unknown>;
    if (typeof usuario !== "string" || !/^[a-z0-9._-]{3,40}$/.test(usuario))
      return [];
    if (
      typeof hash !== "string" ||
      !/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/.test(hash)
    )
      return [];
    const validos = Array.isArray(papeis)
      ? papeis.filter((p): p is Papel => PAPEIS.includes(p as Papel))
      : [];
    return validos.length ? [{ usuario, hash, papeis: validos }] : [];
  });
}

export const podeAcessar = (s: Pick<Sessao, "papeis"> | null, papel: Papel) =>
  !!s && s.papeis.includes(papel);

/**
 * Mudanças de situação que a loja pode fazer. Cancelada não volta: a mesa pode
 * já ter sido dada a outra pessoa. Compareceu e não compareceu podem ser
 * corrigidos um pelo outro, para consertar um toque errado.
 */
const TRANSICOES: Record<StatusDaReserva, StatusDaReserva[]> = {
  solicitada: ["confirmada", "cancelada"],
  confirmada: ["compareceu", "nao_compareceu", "cancelada"],
  compareceu: ["nao_compareceu"],
  nao_compareceu: ["compareceu"],
  cancelada: [],
};
export const transicoes = (de: StatusDaReserva): StatusDaReserva[] =>
  TRANSICOES[de] ?? [];
export const podeMudar = (de: StatusDaReserva, para: StatusDaReserva) =>
  transicoes(de).includes(para);

export const ROTULO_ACAO: Record<StatusDaReserva, string> = {
  solicitada: "Reabrir",
  confirmada: "Confirmar",
  cancelada: "Cancelar",
  compareceu: "Compareceu",
  nao_compareceu: "Não veio",
};

export const STATUS_CANDIDATURA = [
  "nova",
  "em_analise",
  "entrevista",
  "aprovada",
  "recusada",
] as const;
export type StatusDaCandidatura = (typeof STATUS_CANDIDATURA)[number];
export const ROTULO_CANDIDATURA: Record<StatusDaCandidatura, string> = {
  nova: "Nova",
  em_analise: "Em análise",
  entrevista: "Entrevista",
  aprovada: "Aprovada",
  recusada: "Recusada",
};

export const STATUS_SUGESTAO = ["nova", "lida", "respondida"] as const;
export type StatusDaSugestao = (typeof STATUS_SUGESTAO)[number];

export type Bloqueio = {
  id: string;
  lojaId: string;
  data: string;
  inicio?: string;
  fim?: string;
  motivo?: string;
  criadoPor: string;
  criadoEm: string;
};

/** Confere um bloqueio pedido pela loja. Sem horário = dia inteiro. */
export function validarBloqueio(
  b: {
    lojaId: string;
    data: string;
    inicio?: string;
    fim?: string;
    motivo?: string;
  },
  lojasComReserva: string[],
): string | null {
  const hora = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!lojasComReserva.includes(b.lojaId)) return "Escolha a unidade.";
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(b.data) ||
    Number.isNaN(Date.parse(`${b.data}T12:00:00Z`))
  )
    return "Escolha a data.";
  if (!!b.inicio !== !!b.fim)
    return "Informe o início e o fim, ou deixe os dois vazios para bloquear o dia inteiro.";
  if (b.inicio && (!hora.test(b.inicio) || !hora.test(b.fim!)))
    return "Horário inválido.";
  if (b.inicio && b.inicio === b.fim)
    return "O início e o fim não podem ser iguais.";
  if ((b.motivo ?? "").length > 120) return "O motivo ficou longo demais.";
  return null;
}

/** Tipo da imagem pelos primeiros bytes. SVG e qualquer outro formato são recusados. */
export function tipoDaImagem(b: Uint8Array): "jpg" | "png" | "webp" | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)
    return "png";
  const txt = (i: number, n: number) =>
    String.fromCharCode(...b.slice(i, i + n));
  if (txt(0, 4) === "RIFF" && txt(8, 4) === "WEBP") return "webp";
  return null;
}
export const LIMITE_IMAGEM_BYTES = 2 * 1024 * 1024;
