/**
 * Avisos automáticos por WhatsApp sobre reservas.
 *
 * Aqui ficam só as regras: que avisos existem, para quem vão, o texto de cada
 * um e quando um aviso não deve ser repetido. Quem fala com a Evolution é
 * src/services/whatsapp.ts.
 */
import type { Reserva } from "./reservas";
import type { ConfiguracaoDoSite, Loja } from "./types";

export const TIPOS_DE_AVISO = [
  "reservaRecebida",
  "reservaConfirmada",
  "reservaCancelada",
  "lembreteVespera",
  "lojaNovaReserva",
  "lojaCancelamento",
] as const;
export type TipoDeAviso = (typeof TIPOS_DE_AVISO)[number];

export const ROTULO_AVISO: Record<TipoDeAviso, string> = {
  reservaRecebida: "Para o cliente: reserva recebida",
  reservaConfirmada: "Para o cliente: reserva confirmada",
  reservaCancelada: "Para o cliente: reserva cancelada pela loja",
  lembreteVespera: "Para o cliente: lembrete na véspera",
  lojaNovaReserva: "Para a loja: nova reserva",
  lojaCancelamento: "Para a loja: cliente cancelou",
};

export const paraALoja = (t: TipoDeAviso) =>
  t === "lojaNovaReserva" || t === "lojaCancelamento";

export const MODELOS_PADRAO: Record<TipoDeAviso, string> = {
  reservaRecebida:
    "Olá, {nome}! Recebemos o seu pedido de reserva no {marca}: {data} às {hora}, {pessoas}. Código {codigo}. Avisaremos por aqui quando estiver confirmada.",
  reservaConfirmada:
    "{nome}, sua reserva no {marca} está confirmada: {data} às {hora}, {pessoas}. Código {codigo}. Seguramos a mesa por {tolerancia} minutos. Até lá!",
  reservaCancelada:
    "{nome}, a sua reserva {codigo} no {marca}, de {data} às {hora}, foi cancelada. Se precisar, fale com a gente por aqui.",
  lembreteVespera:
    "Oi, {nome}! Lembrete da sua reserva no {marca} amanhã, {data}, às {hora}, {pessoas}. Código {codigo}. Se não puder vir, cancele pelo site ou avise por aqui.",
  lojaNovaReserva:
    "Nova reserva pelo site: {nomeCompleto}, {data} às {hora}, {pessoas}{ambiente}. Código {codigo}. Confirme no painel.",
  lojaCancelamento:
    "Reserva cancelada pelo cliente: {nomeCompleto}, {data} às {hora}, {pessoas}. Código {codigo}.",
};

export const MARCADORES = [
  "nome",
  "nomeCompleto",
  "marca",
  "loja",
  "data",
  "hora",
  "pessoas",
  "ambiente",
  "codigo",
  "tolerancia",
] as const;

export type ConfiguracaoDeAvisos = {
  /** Aviso desligado aqui não é enviado, mesmo com a integração configurada. */
  ativos?: Partial<Record<TipoDeAviso, boolean>>;
  /** Texto próprio. Ausente ou vazio = o padrão. */
  modelos?: Partial<Record<TipoDeAviso, string>>;
  /** Hora local, HH:MM, a partir da qual o lembrete da véspera sai. Padrão 10:00. */
  horaDoLembrete?: string;
};

/** Confere um modelo de mensagem: tamanho e marcadores que existem. */
export function validarModelo(texto: string): string | null {
  if (texto.length > 500) return "no máximo 500 caracteres.";
  const validos: readonly string[] = MARCADORES;
  for (const m of texto.matchAll(/\{(\w+)\}/g))
    if (!validos.includes(m[1])) return `não existe o marcador {${m[1]}}.`;
  return null;
}

const ddmm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export function montarAviso(
  tipo: TipoDeAviso,
  reserva: Reserva,
  loja: Loja,
  cfg: Pick<ConfiguracaoDoSite, "marca"> & { avisos?: ConfiguracaoDeAvisos },
): string {
  const modelo = cfg.avisos?.modelos?.[tipo]?.trim() || MODELOS_PADRAO[tipo];
  // Uma quebra de linha no nome não pode virar "outra mensagem" dentro do aviso.
  const limpo = (v: string) => v.replace(/\s+/g, " ").trim();
  const valores: Record<string, string> = {
    nome: limpo(reserva.nome).split(" ")[0],
    nomeCompleto: limpo(reserva.nome),
    marca: cfg.marca.nome,
    loja: loja.nome,
    data: ddmm(reserva.data),
    hora: reserva.hora.replace(":", "h"),
    pessoas: `${reserva.pessoas} ${reserva.pessoas === 1 ? "pessoa" : "pessoas"}`,
    ambiente: reserva.ambiente ? `, ${reserva.ambiente}` : "",
    codigo: reserva.codigo,
    tolerancia: String(loja.reservas?.toleranciaMin ?? ""),
  };
  return modelo
    .replace(/\{(\w+)\}/g, (_, k: string) => valores[k] ?? "")
    .slice(0, 1000);
}

/** Número no formato que a Evolution espera: só dígitos, com o 55 na frente. */
export function numeroParaEnvio(telefone: string | undefined): string | null {
  const d = String(telefone ?? "").replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) return `55${d}`;
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) return d;
  return null;
}

export type ResultadoDoEnvio =
  | { tipo: "aceito"; idMensagem: string }
  /** A Evolution pode ter enviado: não se repete sozinho, para não mandar duas vezes. */
  | { tipo: "incerto"; motivo: string }
  | { tipo: "nao-chegou"; motivo: string }
  | { tipo: "desligado"; motivo: string };

export type RegistroDeAviso = {
  reservaId: string;
  codigo: string;
  tipo: TipoDeAviso;
  destino: "cliente" | "loja";
  quando: string;
  resultado: ResultadoDoEnvio["tipo"];
  motivo?: string;
  idMensagem?: string;
  /** Quem pediu o reenvio pelo painel, quando foi o caso. */
  reenviadoPor?: string;
};

/**
 * Um aviso só sai de novo se a tentativa anterior com certeza não chegou.
 * "Aceito" e "incerto" contam como enviados.
 */
export function jaAvisado(
  registros: RegistroDeAviso[],
  reservaId: string,
  tipo: TipoDeAviso,
): boolean {
  return registros.some(
    (r) =>
      r.reservaId === reservaId &&
      r.tipo === tipo &&
      (r.resultado === "aceito" || r.resultado === "incerto"),
  );
}

/** A situação do aviso mais recente de cada tipo, para mostrar no painel. */
export function ultimoPorTipo(
  registros: RegistroDeAviso[],
  reservaId: string,
): RegistroDeAviso[] {
  const porTipo = new Map<TipoDeAviso, RegistroDeAviso>();
  for (const r of registros)
    if (r.reservaId === reservaId) {
      const atual = porTipo.get(r.tipo);
      // um envio aceito nunca é "substituído" por uma falha posterior na exibição
      if (!atual || atual.resultado !== "aceito" || r.resultado === "aceito")
        porTipo.set(r.tipo, r);
    }
  return TIPOS_DE_AVISO.flatMap((t) => porTipo.get(t) ?? []);
}

export const ROTULO_RESULTADO: Record<ResultadoDoEnvio["tipo"], string> = {
  aceito: "enviado",
  incerto: "pode ter saído (sem confirmação)",
  "nao-chegou": "não foi enviado",
  desligado: "não enviado",
};

/** Qual aviso cada mudança de situação provoca. */
export function avisosDaMudanca(
  evento:
    "criada" | "confirmada" | "cancelada_pela_loja" | "cancelada_pelo_cliente",
): TipoDeAviso[] {
  switch (evento) {
    case "criada":
      return ["reservaRecebida", "lojaNovaReserva"];
    case "confirmada":
      return ["reservaConfirmada"];
    case "cancelada_pela_loja":
      return ["reservaCancelada"];
    case "cancelada_pelo_cliente":
      return ["lojaCancelamento"];
  }
}

// ── Lembrete na véspera ────────────────────────────────────────────────────

export const HORA_PADRAO_DO_LEMBRETE = "10:00";
export const MAX_TENTATIVAS_DO_LEMBRETE = 3;
/** Depois desta hora o lembrete automático não sai mais: ninguém recebe mensagem tarde da noite. */
export const ULTIMA_HORA_DO_LEMBRETE = "21:00";

type RelogioDaLoja = { data: string; minuto: number };
const emMinutos = (h: string) =>
  Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const diaSeguinte = (data: string) =>
  new Date(Date.parse(`${data}T12:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);

/**
 * Reservas que devem receber o lembrete agora.
 *
 * Recebe quem: está confirmada, é para amanhã (no fuso da loja), foi feita
 * antes de hoje e ainda não recebeu. O envio automático só acontece entre a
 * hora configurada e as 21h; fora disso, só pelo botão do painel (`manual`).
 */
export function lembretesDevidos(
  reservas: Reserva[],
  registros: RegistroDeAviso[],
  cfg: Pick<ConfiguracaoDoSite, "lojas"> & { avisos?: ConfiguracaoDeAvisos },
  agora: Date,
  relogio: (agora: Date, fuso: string) => RelogioDaLoja,
  opcoes: { manual?: boolean } = {},
): Reserva[] {
  if (cfg.avisos?.ativos?.lembreteVespera === false) return [];
  const hora = cfg.avisos?.horaDoLembrete ?? HORA_PADRAO_DO_LEMBRETE;
  return reservas.filter((r) => {
    if (r.status !== "confirmada") return false;
    const loja = cfg.lojas.find((l) => l.id === r.lojaId);
    if (!loja) return false;
    const local = relogio(agora, loja.fusoHorario);
    if (r.data !== diaSeguinte(local.data)) return false;
    if (
      !opcoes.manual &&
      (local.minuto < emMinutos(hora) ||
        local.minuto >= emMinutos(ULTIMA_HORA_DO_LEMBRETE))
    )
      return false;
    // Quem reservou hoje para amanhã acabou de receber a confirmação: não precisa de lembrete.
    const criada = r.criadoEm
      ? relogio(new Date(r.criadoEm), loja.fusoHorario).data
      : "";
    if (!criada || criada >= local.data) return false;
    if (jaAvisado(registros, r.id, "lembreteVespera")) return false;
    // Falhando sempre (chave errada, número inválido), o automático desiste depois de
    // algumas tentativas, em vez de insistir a cada rodada. Pelo painel ainda dá para tentar.
    const falhas = registros.filter(
      (x) =>
        x.reservaId === r.id &&
        x.tipo === "lembreteVespera" &&
        x.resultado === "nao-chegou",
    ).length;
    return opcoes.manual || falhas < MAX_TENTATIVAS_DO_LEMBRETE;
  });
}

/** Confere a hora do lembrete escolhida no painel. */
export function validarHoraDoLembrete(h: string | undefined): string | null {
  if (h == null) return null;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(h)) return "use o formato 10:00.";
  const m = emMinutos(h);
  if (m < 8 * 60 || m > 20 * 60) return "escolha uma hora entre 08:00 e 20:00.";
  return null;
}
