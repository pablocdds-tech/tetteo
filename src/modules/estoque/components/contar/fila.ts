import type { EscritaDoItem } from "../../services/folha";

/**
 * A FILA DO APARELHO.
 *
 * Câmara fria não tem sinal. A pessoa conta a mussarela, aperta "Próximo", e
 * a escrita não tem para onde ir — ainda. Ela entra nesta fila, fica guardada
 * no próprio aparelho, e sai quando o sinal volta.
 *
 * Três regras, e cada uma evita um erro que a contagem não perdoa:
 *
 *   A FILA SOBREVIVE AO APARELHO. Mora no `localStorage`, por contagem:
 *   recarregar a página, trancar a tela ou o navegador ser morto pelo sistema
 *   não perde o que foi contado e ainda não subiu.
 *
 *   UM ITEM, UMA ESCRITA PENDENTE. Contou 12, corrigiu para 14 antes de o
 *   sinal voltar: o que sobe é 14, uma vez. A nova substitui a antiga — mas
 *   HERDA A BASE dela, que é o que o servidor tinha antes das duas.
 *
 *   A CHAVE NÃO MUDA NA RETENTATIVA. Cada escrita nasce com uma chave e sobe
 *   com ela quantas vezes precisar. O servidor reconhece a repetida e não
 *   grava de novo — é o que torna seguro insistir.
 *
 * Funções puras, mais dois acessos ao `localStorage` isolados no fim.
 */

export type EscritaPendente = {
  contagemId: string;
  escrita: EscritaDoItem;
  /** Milissegundos desde a época — quando a pessoa contou. */
  criadaEm: number;
};

/**
 * Põe uma escrita na fila.
 *
 * @param emVoo a chave da escrita que está subindo neste instante, se houver.
 *              Ela não pode ser substituída: o servidor pode já tê-la gravado.
 */
export function enfileirar(
  fila: EscritaPendente[],
  nova: EscritaPendente,
  emVoo: string | null = null,
): EscritaPendente[] {
  const anterior = fila.find(
    (p) =>
      p.escrita.insumoId === nova.escrita.insumoId && p.escrita.chave !== emVoo,
  );

  if (!anterior) return [...fila, nova];

  // A que estava esperando nunca chegou ao servidor: o que ele tem ainda é a
  // base DELA. Trocar pela base da nova faria a segunda escrita parecer um
  // conflito com a própria primeira.
  const substituta: EscritaPendente = {
    ...nova,
    escrita: { ...nova.escrita, base: anterior.escrita.base },
  };
  return fila.map((p) => (p === anterior ? substituta : p));
}

export function retirar(fila: EscritaPendente[], chave: string) {
  return fila.filter((p) => p.escrita.chave !== chave);
}

/** Quantos itens diferentes têm escrita esperando. */
export function itensPendentes(fila: EscritaPendente[]) {
  return new Set(fila.map((p) => p.escrita.insumoId)).size;
}

/**
 * Quanto esperar antes de tentar de novo: 2 s, 4 s, 8 s… até 30 s.
 *
 * Insistir a cada segundo dentro de uma câmara fria só gasta a bateria de um
 * aparelho que não vai achar sinal tão cedo.
 */
export function esperaDaTentativa(tentativas: number) {
  return Math.min(30_000, 2000 * 2 ** Math.max(0, tentativas - 1));
}

/** Uma chave nova para uma escrita. */
export function novaChave() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  // Navegador antigo, fora de contexto seguro: sem `randomUUID`.
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`;
}

// ---------------------------------------------------------------------------
// O que fica guardado no aparelho
// ---------------------------------------------------------------------------

const chaveDaFila = (contagemId: string) =>
  `tetteo:contagem:${contagemId}:fila`;

function ehPendente(valor: unknown): valor is EscritaPendente {
  if (!valor || typeof valor !== "object") return false;
  const p = valor as Partial<EscritaPendente>;
  return (
    typeof p.contagemId === "string" &&
    typeof p.criadaEm === "number" &&
    !!p.escrita &&
    typeof p.escrita.chave === "string" &&
    typeof p.escrita.insumoId === "string"
  );
}

/** Lê a fila guardada. Qualquer coisa ilegível é tratada como fila vazia. */
export function lerFila(contagemId: string): EscritaPendente[] {
  try {
    const bruto = window.localStorage.getItem(chaveDaFila(contagemId));
    if (!bruto) return [];
    const lido: unknown = JSON.parse(bruto);
    if (!Array.isArray(lido)) return [];
    return lido.filter(
      (p): p is EscritaPendente => ehPendente(p) && p.contagemId === contagemId,
    );
  } catch {
    return [];
  }
}

/**
 * Guarda a fila. Devolve `false` quando o aparelho recusou (modo privado,
 * armazenamento cheio) — e aí a tela precisa dizer que o que não subiu só
 * existe enquanto a página estiver aberta.
 */
export function gravarFila(contagemId: string, fila: EscritaPendente[]) {
  try {
    if (fila.length === 0) {
      window.localStorage.removeItem(chaveDaFila(contagemId));
    } else {
      window.localStorage.setItem(
        chaveDaFila(contagemId),
        JSON.stringify(fila),
      );
    }
    return true;
  } catch {
    return false;
  }
}
