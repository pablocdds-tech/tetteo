/** Retentativas, limites de uso e classificação de falhas da Cardápio Web. */

const BASE_MS = 30_000;
const TETO_MS = 30 * 60_000;

/** Espera exponencial com variação aleatória (entre 50% e 100% do degrau). */
export function esperaCw(tentativas: number, aleatorio = Math.random) {
  const degrau = Math.min(TETO_MS, BASE_MS * 2 ** Math.min(tentativas, 10));
  return Math.round(degrau * (0.5 + 0.5 * aleatorio()));
}

/** Pausa da conexão depois de falhas seguidas (disjuntor). */
export function pausaDoDisjuntorCw(falhasSeguidas: number, limite = false) {
  if (limite) return 180_000;
  if (falhasSeguidas < 3) return 30_000;
  return Math.min(TETO_MS, 60_000 * 2 ** Math.min(falhasSeguidas - 3, 5));
}

export type DesfechoCw =
  /** Tentar de novo depois da espera. */
  | "repetir"
  /** Não se sabe se o fornecedor gravou: conferir antes de qualquer reenvio. */
  | "incerta"
  /** O fornecedor já tem esse pedido: vincular, nunca criar outro. */
  | "reconciliar"
  /** Erro de dados: só uma pessoa resolve. */
  | "definitiva"
  /** Credencial ou permissão: a fila para até reconectar. */
  | "pausar";

/**
 * Decide o que fazer com uma operação de saída que falhou.
 * `criacao` é o POST de pedido, a única escrita que não pode ser repetida às
 * cegas. As ações de status são replanejadas a partir do status remoto.
 */
export function classificarFalhaCw(
  codigo: string,
  criacao: boolean,
  detalhes: readonly string[] = [],
): DesfechoCw {
  switch (codigo) {
    case "reconectar":
    case "escopo":
    case "configuracao":
    case "credencial":
      return "pausar";
    case "limite":
      return "repetir";
    case "validacao":
      return criacao && detalhes.some((d) => /already exists/i.test(d))
        ? "reconciliar"
        : "definitiva";
    case "transicao":
    case "nao_encontrado":
      return "definitiva";
    case "rede":
    case "indisponivel":
    case "contrato":
    case "fornecedor":
      return criacao ? "incerta" : "repetir";
    default:
      return criacao ? "incerta" : "repetir";
  }
}

export type ClasseDeCotaCw =
  "geral" | "loja" | "catalogo" | "historico" | "resumos" | "gestaoCatalogo";

/** Limites oficiais (docs.cardapioweb.com/sobre-a-api). */
export const COTAS_CW: Record<
  ClasseDeCotaCw,
  { limite: number; janelaMs: number }
> = {
  geral: { limite: 300, janelaMs: 180_000 },
  loja: { limite: 5, janelaMs: 60_000 },
  catalogo: { limite: 5, janelaMs: 60_000 },
  historico: { limite: 5, janelaMs: 60_000 },
  resumos: { limite: 5, janelaMs: 60_000 },
  gestaoCatalogo: { limite: 100, janelaMs: 180_000 },
};

/** Classes de cota que uma chamada consome. A geral vale para todas. */
export function classesDeCotaCw(
  metodo: string,
  caminho: string,
): ClasseDeCotaCw[] {
  const rota = caminho.split("?")[0].replace(/^\/api\/partner\/v1/, "");
  const classes: ClasseDeCotaCw[] = ["geral"];
  if (rota === "/merchant" || rota.startsWith("/merchant/images"))
    classes.push("loja");
  else if (rota === "/catalog" && metodo === "GET") classes.push("catalogo");
  else if (rota.startsWith("/catalog/")) classes.push("gestaoCatalogo");
  else if (rota === "/orders/history") classes.push("historico");
  else if (rota.startsWith("/orders/summary")) classes.push("resumos");
  return classes;
}

export type JanelaDeCota = { inicio: number; usados: number };

/**
 * Janela fixa com margem: usa no máximo 80% do limite oficial, porque a cota
 * é compartilhada com outros consumidores da mesma loja ou do mesmo app.
 */
export function consumirCotaCw(
  janela: JanelaDeCota | null,
  classe: ClasseDeCotaCw,
  agora: number,
): { janela: JanelaDeCota; esperarMs: number } {
  const { limite, janelaMs } = COTAS_CW[classe];
  const teto = Math.max(1, Math.floor(limite * 0.8));
  const atual =
    janela && agora - janela.inicio < janelaMs
      ? janela
      : { inicio: agora, usados: 0 };
  if (atual.usados >= teto)
    return { janela: atual, esperarMs: atual.inicio + janelaMs - agora };
  return {
    janela: { inicio: atual.inicio, usados: atual.usados + 1 },
    esperarMs: 0,
  };
}
