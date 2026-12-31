/**
 * Máquina de estados do pedido na Cardápio Web.
 *
 * Fonte: contrato oficial de pedidos (ações `confirm`, `start_preparation`,
 * `prepared`, `dispatch`, `delivered`, `finalize` e `cancel`). O contrato diz
 * o destino de cada ação; a origem só é dita para `start_preparation`,
 * `prepared` e `delivered`. As origens marcadas "a validar" abaixo são a
 * leitura mais restrita do texto e precisam de prova no Sandbox.
 */
export const STATUS_CW = [
  "waiting_confirmation",
  "pending_payment",
  "pending_online_payment",
  "scheduled_confirmed",
  "confirmed",
  "ready",
  "released",
  "waiting_to_catch",
  "delivered",
  "canceling",
  "canceled",
  "closed",
] as const;
export type StatusCw = (typeof STATUS_CW)[number];

export const ACOES_CW = [
  "confirm",
  "start_preparation",
  "prepared",
  "dispatch",
  "delivered",
  "finalize",
  "cancel",
] as const;
export type AcaoCw = (typeof ACOES_CW)[number];

export type ModalidadeCw = "delivery" | "takeout" | "onsite" | "closed_table";
export type ContextoStatusCw = { modalidade: string; agendado: boolean };

const FINAIS: ReadonlySet<string> = new Set(["closed", "canceled"]);
/** Posição no fluxo. Empates são etapas alternativas da mesma altura. */
const ALTURA: Record<StatusCw, number> = {
  pending_payment: 5,
  pending_online_payment: 5,
  waiting_confirmation: 10,
  scheduled_confirmed: 20,
  confirmed: 30,
  ready: 40,
  waiting_to_catch: 50,
  released: 50,
  delivered: 60,
  canceling: 90,
  canceled: 100,
  closed: 100,
};

export function statusConhecidoCw(status: string): status is StatusCw {
  return (STATUS_CW as readonly string[]).includes(status);
}
export function statusFinalCw(status: string) {
  return FINAIS.has(status);
}

/** Destino da ação, ou `null` quando a transição não é permitida. */
export function destinoDaAcaoCw(
  acao: AcaoCw,
  status: string,
  contexto: ContextoStatusCw,
): StatusCw | null {
  if (!statusConhecidoCw(status) || statusFinalCw(status)) return null;
  // Mesas e comandas só chegam encerradas; não há ação remota para elas.
  if (contexto.modalidade === "closed_table") return null;
  const entrega = contexto.modalidade === "delivery";
  switch (acao) {
    case "confirm":
      if (status !== "waiting_confirmation") return null;
      return contexto.agendado ? "scheduled_confirmed" : "confirmed";
    case "start_preparation":
      return status === "scheduled_confirmed" && contexto.agendado
        ? "confirmed"
        : null;
    case "prepared":
      return status === "confirmed" ? "ready" : null;
    case "dispatch":
      // A validar: o contrato não diz a origem; aceitamos confirmado ou pronto.
      if (status !== "confirmed" && status !== "ready") return null;
      return entrega ? "released" : "waiting_to_catch";
    case "delivered":
      return entrega && status === "released" ? "delivered" : null;
    case "finalize":
      // A validar: aceitamos somente pedidos já aceitos pela loja.
      return [
        "confirmed",
        "ready",
        "waiting_to_catch",
        "released",
        "delivered",
      ].includes(status)
        ? "closed"
        : null;
    case "cancel":
      return status === "canceling" ? null : "canceled";
  }
}

export function acoesPermitidasCw(status: string, contexto: ContextoStatusCw) {
  return ACOES_CW.filter((a) => destinoDaAcaoCw(a, status, contexto) !== null);
}

/**
 * Um status novo regride quando volta no fluxo. Estado final nunca é
 * substituído; status desconhecido não é julgado (fica para revisão).
 */
export function regrideCw(anterior: string, novo: string) {
  if (anterior === novo) return false;
  if (!statusConhecidoCw(anterior) || !statusConhecidoCw(novo)) return false;
  if (statusFinalCw(anterior)) return true;
  return ALTURA[novo] < ALTURA[anterior];
}

/** Marcos operacionais do Tetteo, independentes do nome usado pelo fornecedor. */
export const MARCOS_TETTEO = [
  "ACEITO",
  "PRONTO",
  "DESPACHADO",
  "ENTREGUE",
  "FINALIZADO",
  "CANCELADO",
] as const;
export type MarcoTetteo = (typeof MARCOS_TETTEO)[number];

/** Tabela de correspondência: marco do Tetteo → status aceitos como "chegou". */
export function statusDoMarcoCw(
  marco: MarcoTetteo,
  contexto: ContextoStatusCw,
): StatusCw[] {
  const entrega = contexto.modalidade === "delivery";
  switch (marco) {
    case "ACEITO":
      return contexto.agendado
        ? ["scheduled_confirmed", "confirmed"]
        : ["confirmed"];
    case "PRONTO":
      return ["ready"];
    case "DESPACHADO":
      return [entrega ? "released" : "waiting_to_catch"];
    case "ENTREGUE":
      return entrega ? ["delivered"] : ["closed"];
    case "FINALIZADO":
      return ["closed"];
    case "CANCELADO":
      return ["canceled"];
  }
}

/** Marco equivalente a um status remoto, ou `null` enquanto nada foi aceito. */
export function marcoDoStatusCw(status: string): MarcoTetteo | null {
  switch (status) {
    case "scheduled_confirmed":
    case "confirmed":
      return "ACEITO";
    case "ready":
      return "PRONTO";
    case "released":
    case "waiting_to_catch":
      return "DESPACHADO";
    case "delivered":
      return "ENTREGUE";
    case "closed":
      return "FINALIZADO";
    case "canceling":
    case "canceled":
      return "CANCELADO";
    default:
      return null;
  }
}

export type PlanoStatusCw =
  | { tipo: "nada" }
  | { tipo: "acoes"; acoes: AcaoCw[] }
  | { tipo: "recusado"; motivo: string };

/**
 * Menor sequência de ações oficiais que leva o pedido remoto ao marco pedido.
 * Já estar no marco (ou além dele) devolve "nada": é o que impede o envio em
 * duplicidade e a atualização circular entre os dois sistemas.
 */
export function planejarMarcoCw(
  status: string,
  marco: MarcoTetteo,
  contexto: ContextoStatusCw,
): PlanoStatusCw {
  if (!statusConhecidoCw(status))
    return { tipo: "recusado", motivo: "Status remoto desconhecido." };
  const alvos = statusDoMarcoCw(marco, contexto);
  if (alvos.includes(status)) return { tipo: "nada" };
  if (statusFinalCw(status))
    return {
      tipo: "recusado",
      motivo:
        status === "canceled"
          ? "O pedido já está cancelado na Cardápio Web."
          : "O pedido já está finalizado na Cardápio Web.",
    };
  if (status === "canceling")
    return {
      tipo: "recusado",
      motivo: "O pedido está em cancelamento na Cardápio Web.",
    };
  if (
    marco !== "CANCELADO" &&
    marco !== "FINALIZADO" &&
    alvos.every((a) => ALTURA[a] < ALTURA[status])
  )
    return { tipo: "nada" };
  if (
    marco !== "CANCELADO" &&
    (status === "pending_payment" || status === "pending_online_payment")
  )
    return {
      tipo: "recusado",
      motivo: "O pagamento do pedido ainda está pendente na Cardápio Web.",
    };
  // Busca em largura no grafo das ações oficiais.
  const visitados = new Set<string>([status]);
  let fronteira: { status: StatusCw; acoes: AcaoCw[] }[] = [
    { status, acoes: [] },
  ];
  while (fronteira.length) {
    const proxima: typeof fronteira = [];
    for (const no of fronteira)
      for (const acao of ACOES_CW) {
        // Cancelar e finalizar só entram no caminho quando são o próprio alvo.
        if (acao === "cancel" && marco !== "CANCELADO") continue;
        if (
          acao === "finalize" &&
          marco !== "FINALIZADO" &&
          !alvos.includes("closed")
        )
          continue;
        const destino = destinoDaAcaoCw(acao, no.status, contexto);
        if (!destino || visitados.has(destino)) continue;
        const acoes = [...no.acoes, acao];
        if (alvos.includes(destino)) return { tipo: "acoes", acoes };
        visitados.add(destino);
        proxima.push({ status: destino, acoes });
      }
    fronteira = proxima;
  }
  return {
    tipo: "recusado",
    motivo: "Não há transição oficial do status atual para essa etapa.",
  };
}
