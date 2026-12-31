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
  "lojaNovaReserva",
  "lojaCancelamento",
] as const;
export type TipoDeAviso = (typeof TIPOS_DE_AVISO)[number];

export const ROTULO_AVISO: Record<TipoDeAviso, string> = {
  reservaRecebida: "Para o cliente: reserva recebida",
  reservaConfirmada: "Para o cliente: reserva confirmada",
  reservaCancelada: "Para o cliente: reserva cancelada pela loja",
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
