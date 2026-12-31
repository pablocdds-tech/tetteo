/**
 * Roda uma vez quando o servidor sobe. Liga o agendador dos lembretes da
 * véspera e a leitura dos pedidos (tempos ao vivo), que vivem dentro do
 * próprio servidor (não há serviço de tarefas à parte).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { iniciarAgendadorDeLembretes } = await import("@/services/lembretes");
  iniciarAgendadorDeLembretes();
  const { iniciarLeituraDePedidos } = await import("@/services/pedidos");
  iniciarLeituraDePedidos();
}
