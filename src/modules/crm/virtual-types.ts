import type {
  ClienteAtendimento,
  EnderecoAtendimento,
  EnderecoClienteAtendimento,
} from "./atendimento-types";

export const VIRTUAL_STATUSES = [
  "OPEN",
  "WAITING_CUSTOMER",
  "WAITING_TEAM",
  "ESCALATED",
  "PAUSED",
  "RESOLVED",
] as const;
export type VirtualStatus = (typeof VIRTUAL_STATUSES)[number];
export type VirtualEscalation = {
  id: string;
  conversationId: string;
  customerName: string;
  reason: string;
  excerpt: string;
  status: string;
  owner: string | null;
  acknowledgedAt: string | null;
  alertStatus: string;
  alertError: string | null;
  createdAt: string;
};
export type VirtualInboxItem = {
  id: string;
  customerName: string;
  customerId: string | null;
  unitName: string;
  channel: string;
  demo: boolean;
  lastMessage: string;
  lastMessageAt: string;
  owner: string | null;
  /** O responsável é quem está consultando. */
  mine: boolean;
  status: VirtualStatus;
  /** Veio do histórico do aparelho e ninguém escreveu desde então. */
  old: boolean;
  agentEnabled: boolean;
  version: number;
  pauseUntil: string | null;
  latestEscalation: VirtualEscalation | null;
};
export type VirtualInboxResult = {
  items: VirtualInboxItem[];
  total: number;
  page: number;
  pageSize: number;
  /** `OPEN` não inclui as antigas, contadas à parte em `oldCount`. */
  counts: Record<VirtualStatus, number>;
  oldCount: number;
};
export type VirtualConversationDetail = {
  olderCursor?: string | null;
  conversation: VirtualInboxItem;
  messages: {
    id: string;
    text: string;
    direction: string;
    author: string;
    kind: string;
    source?: "LIVE" | "HISTORY";
    status: string;
    createdAt: string;
  }[];
  customer: {
    nameSource?:
      | "CUSTOMER_CORRECTION"
      | "CRM_VERIFIED"
      | "DEVICE_CONTACT"
      | "PROVIDER_CONTACT"
      | "CRM_PHONE_HINT"
      | "WHATSAPP_PROFILE"
      | "HISTORY"
      | "UNKNOWN";
    nameUpdatedAt?: string | null;
    nameUsableForReservation?: boolean;
    nameNeedsConfirmation?: boolean;
    id: string | null;
    name: string;
    known: boolean;
    source: string;
    updatedAt: string | null;
    preferences: { key: string; value: string }[];
  };
  pause: {
    id: string;
    until: string | null;
    actor: string;
    reason: string;
    createdAt: string;
  } | null;
  escalations: VirtualEscalation[];
  reservations: {
    id: string;
    date: string;
    time: string;
    partySize: number;
    status: string;
    guestName: string;
  }[];
  runs: {
    id: string;
    status: string;
    model: string;
    tokens: number;
    costMicros: number;
    latencyMs: number;
    error: string | null;
    createdAt: string;
  }[];
  summary: string | null;
};
/** Cadastro e pedidos ao lado da conversa: leitura da equipe, nunca da IA. */
export type VirtualCustomerRecord = {
  conversationId: string;
  /** LINKED: vínculo verificado. PHONE: só o telefone do remetente coincide. */
  situation: "LINKED" | "PHONE" | "AMBIGUOUS" | "NONE";
  phone: string | null;
  phoneKind: "BRAZIL" | "FOREIGN" | "DEMO";
  customer: ClienteAtendimento | null;
  candidates: ClienteAtendimento[];
  addresses: EnderecoClienteAtendimento[];
  suggestion: { name: string; address: EnderecoAtendimento | null };
  purchases: { count: number; lastAt: string | null } | null;
  orders: {
    id: string;
    origin: string;
    number: string;
    createdAt: string;
    mode: string | null;
    status: string;
    totalCents: number;
    items: { name: string; quantity: number }[];
  }[];
  /** false: faltou permissão de PDV, então a lista não prova ausência. */
  ordersAccess: boolean;
};
export type VirtualMessagesPage = {
  messages: VirtualConversationDetail["messages"];
  olderCursor: string | null;
};
export type VirtualHealth = {
  engine?: VirtualModelStatus;
  demo: boolean;
  accountName: string;
  active: boolean;
  lastWebhookAt: string | null;
  queuePending: number;
  queueDelayMs: number;
  channelErrors: number;
  emptyResponses: number;
  loopsBlocked: number;
  pendingEscalations: number;
  failedAlerts: number;
  tokens: number;
  costMicros: number;
  dailyBudgetMicros: number;
  circuitUntil: string | null;
  lastError: string | null;
};
export type VirtualClaim = {
  toolExecutionId: string;
  objectId: string;
  action: string;
};
export type VirtualTurnInput = {
  organizationId: string;
  storeId: string;
  accountId: string;
  conversationId: string;
  contactId: string | null;
  senderKey: string;
  runId: string;
  version: number;
  leaseOwner: string;
  timezone: string;
  customerName: string;
  summary: string | null;
  state: unknown;
  messages: {
    id: string;
    text: string;
    kind: string;
    transcriptionCertain: boolean;
    occurredAt?: string;
  }[];
  limits: { maxTokens: number; maxCostMicros: number; timeoutMs: number };
  now: Date;
};
export type VirtualTurnResult = {
  text: string;
  claims?: VirtualClaim[];
  tokens: number;
  costMicros: number;
  model?: string;
  state?: unknown;
  status?: VirtualStatus;
};
export type VirtualOperatorAction =
  | "takeover"
  | "pause"
  | "resume"
  | "resolve"
  | "reopen"
  | "reply"
  | "ack_escalation"
  | "retry_alert";

export type VirtualModelStatus = {
  provider: "GEMINI";
  source: "DATABASE" | "ENVIRONMENT" | "NONE";
  credentialPresent: boolean;
  model: string | null;
  revision: number;
  enabled: boolean;
  rates: {
    inputMicrosPerMillion: number;
    outputMicrosPerMillion: number;
    confirmed: boolean;
  };
  test: {
    state: "PENDING" | "TESTING" | "PASSED" | "FAILED" | "NONE";
    revision: number | null;
    testedAt: string | null;
    errorCode: string | null;
    tokens: number;
    costMicros: number;
  };
  blockers: string[];
};
