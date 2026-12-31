/**
 * Motor de mensagens do mascote. Na referência as falas são programadas e ligadas
 * ao contexto de navegação (início, seção visível, loja aberta); não há IA.
 * Aqui as mensagens vêm da configuração e aceitam marcadores entre chaves.
 */
import { minutos, relogioLocal } from "./horarios";
import type { GatilhoMascote, MensagemMascote } from "./types";

export type ContextoDaFala = {
  gatilho: GatilhoMascote;
  secao?: string;
  lojaId?: string;
  agora: Date;
  fuso: string;
  /** id da mensagem → instante em que foi dita por último. */
  historico: Record<string, number>;
  variaveis?: Record<string, string | number | undefined>;
};

export const DURACAO_PADRAO_MS = 4500;

export function preencher(
  texto: string,
  v: Record<string, string | number | undefined> = {},
): string | null {
  let falta = false;
  const out = texto.replace(/\{(\w+)\}/g, (_, k: string) => {
    const x = v[k];
    if (x == null || x === "") falta = true;
    return String(x ?? "");
  });
  return falta ? null : out; // mensagem com marcador sem valor não é dita
}

export function escolherMensagem(
  mensagens: MensagemMascote[],
  c: ContextoDaFala,
): { id: string; texto: string; duracaoMs: number } | null {
  const { data, minuto } = relogioLocal(c.agora, c.fuso);
  const candidatas = mensagens
    .filter((m) => m.gatilho === c.gatilho)
    .filter((m) => (c.gatilho === "secao" ? m.secao === c.secao : true))
    .filter((m) => !m.lojaId || m.lojaId === c.lojaId)
    .filter(
      (m) =>
        (!m.dataInicio || data >= m.dataInicio) &&
        (!m.dataFim || data <= m.dataFim),
    )
    .filter((m) => {
      if (!m.horario) return true;
      const de = minutos(m.horario.de);
      const ate = minutos(m.horario.ate);
      if (de == null || ate == null) return false;
      return de <= ate
        ? minuto >= de && minuto < ate
        : minuto >= de || minuto < ate;
    })
    .sort((a, b) => (b.prioridade ?? 0) - (a.prioridade ?? 0));
  for (const m of candidatas) {
    // A fala de loja vale uma vez por loja; as demais, uma vez por mensagem.
    const chave = c.gatilho === "loja_aberta" ? `${m.id}:${c.lojaId}` : m.id;
    const ultima = c.historico[chave];
    if (
      ultima != null &&
      (m.repeticaoMinMs == null ||
        c.agora.getTime() - ultima < m.repeticaoMinMs)
    )
      continue;
    const texto = preencher(m.texto, c.variaveis);
    if (!texto) continue;
    return { id: chave, texto, duracaoMs: m.duracaoMs ?? DURACAO_PADRAO_MS };
  }
  return null;
}
