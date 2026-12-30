import type { VirtualStatus } from "../virtual-types";

const TIME_ZONE = "America/Sao_Paulo";
const parts = (value: Date) => {
  const [year, month, day] = new Intl.DateTimeFormat("en-CA", {
    dateStyle: "short",
    timeZone: TIME_ZONE,
  })
    .format(value)
    .split("-");
  return { year, month, day, key: `${year}-${month}-${day}` };
};

/** Só a hora faria uma conversa de semanas atrás parecer de hoje. */
export function conversationDate(value: string, now = new Date()) {
  const date = new Date(value);
  const { year, month, day, key } = parts(date);
  const today = parts(now);
  if (key === today.key)
    return date.toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: TIME_ZONE,
    });
  if (key === parts(new Date(now.getTime() - 86_400_000)).key) return "Ontem";
  return year === today.year ? `${day}/${month}` : `${day}/${month}/${year}`;
}

/**
 * O botão depende de quem está com a conversa, não da IA dela: conversa
 * importada nasce com a IA desligada e mesmo assim precisa de responsável.
 */
export function takeoverLabel(input: {
  accountActive: boolean;
  agentEnabled: boolean;
  mine: boolean;
  status: VirtualStatus;
}) {
  if (input.accountActive && input.agentEnabled) return "Assumir atendimento";
  if (input.mine || input.status === "RESOLVED") return null;
  return "Colocar no meu nome";
}
