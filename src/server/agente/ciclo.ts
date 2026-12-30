import {
  EntradaInvalida,
  ErroDeFerramenta,
  type Ferramenta,
} from "./ferramenta";
import {
  FalhaDoMotor,
  type ChamadaDeFerramenta,
  type ItemDeEntrada,
  type Motor,
  type RespostaDoMotor,
  type TipoDeFalha,
} from "./tipos";

/**
 * O CICLO DO AGENTE.
 *
 *   mensagem ─► motor ─► texto final ───────────────────────► resposta
 *                 │
 *                 └─► pedido de ferramenta ─► confere ─► executa ─► resultado ─┐
 *                          ▲                                                   │
 *                          └───────────────────────────────────────────────────┘
 *
 * O ciclo não sabe qual IA está atrás do `Motor` nem quais Apps existem:
 * recebe as ferramentas prontas e o contexto de quem pergunta, e só o repassa.
 *
 * Nada do que o modelo pede roda sem conferência; nada que falha derruba o
 * processo; nada é cortado em silêncio. Quando o ciclo para, ele diz por quê.
 */

export type LimitesDoCiclo = {
  /** Rodadas de ferramenta por mensagem. */
  rodadas: number;
  /** Tempo total por mensagem, em milissegundos. */
  tempoMs: number;
  /** Tamanho máximo do resultado de UMA ferramenta, em caracteres. */
  resultado: number;
  /** Tamanho máximo da conversa enviada ao modelo, em caracteres. */
  conversa: number;
};

export const LIMITES_DO_CICLO: LimitesDoCiclo = {
  rodadas: 6,
  tempoMs: 120_000,
  resultado: 16_000,
  conversa: 120_000,
};

export type PassoDoCiclo =
  | {
      tipo: "modelo";
      modelo: string;
      entrada: number;
      saida: number;
      chamadas: number;
      duracaoMs: number;
    }
  | {
      tipo: "ferramenta";
      nome: string;
      /** Como o modelo mandou, cortado em 2.000 caracteres para o registro. */
      argumentos: string;
      /** O que voltou para o modelo: o resultado ou `{"erro": "..."}`. */
      resultado: string;
      ok: boolean;
      /** O NOME do erro inesperado, para o log. Nunca a mensagem. */
      erroInterno: string | null;
      duracaoMs: number;
    };

export type DesfechoDoCiclo =
  | { tipo: "resposta"; texto: string }
  | { tipo: "limite"; limite: "rodadas" | "tempo" }
  | { tipo: "conversa-grande" }
  | { tipo: "falha"; falha: TipoDeFalha; detalhe: string }
  /** O motor lançou algo fora do contrato dele. Quem chamou decide o aviso. */
  | { tipo: "interrompido"; causa: unknown };

export type ResultadoDoCiclo = {
  desfecho: DesfechoDoCiclo;
  /**
   * O que este ciclo acrescentou à conversa, na ordem. Só entra na conversa
   * guardada quando o desfecho é "resposta": um ciclo que parou no meio deixa
   * pedidos de ferramenta sem par.
   */
  acrescimos: ItemDeEntrada[];
  passos: PassoDoCiclo[];
  duracaoMs: number;
};

/** O tamanho do que vai ao modelo. Imagem não conta: só entra no próprio turno. */
export function tamanhoDaConversa(entrada: ItemDeEntrada[]): number {
  let total = 0;
  for (const item of entrada) {
    if (item.tipo === "usuario") {
      for (const parte of item.partes) {
        if (parte.tipo === "texto") total += parte.texto.length;
      }
    } else if (item.tipo === "resultado-de-ferramenta") {
      total += item.saida.length;
    } else {
      total += JSON.stringify(item.itens).length;
    }
  }
  return total;
}

type PassoDeFerramenta = Extract<PassoDoCiclo, { tipo: "ferramenta" }>;

async function atender<C>(
  chamada: ChamadaDeFerramenta,
  ferramentas: Map<string, Ferramenta<C>>,
  contexto: C,
  limiteDoResultado: number,
  agora: () => number,
): Promise<PassoDeFerramenta> {
  const antes = agora();
  const fechar = (
    resultado: string,
    ok: boolean,
    erroInterno: string | null,
  ): PassoDeFerramenta => ({
    tipo: "ferramenta",
    nome: chamada.nome,
    argumentos: chamada.argumentos.slice(0, 2_000),
    resultado,
    ok,
    erroInterno,
    duracaoMs: agora() - antes,
  });
  const erro = (mensagem: string, erroInterno: string | null = null) =>
    fechar(JSON.stringify({ erro: mensagem }), false, erroInterno);

  const ferramenta = ferramentas.get(chamada.nome);
  if (!ferramenta) {
    return erro(
      `Ferramenta desconhecida: ${chamada.nome.slice(0, 60)}. Use só as ferramentas oferecidas.`,
    );
  }

  let entrada: unknown;
  try {
    entrada = JSON.parse(chamada.argumentos || "{}");
  } catch {
    return erro("Entrada inválida: os argumentos não são JSON.");
  }

  let resultado: unknown;
  try {
    resultado = await ferramenta.rodar(contexto, entrada);
  } catch (falha) {
    if (falha instanceof EntradaInvalida || falha instanceof ErroDeFerramenta) {
      return erro(falha.message);
    }
    // Mensagem segura para o modelo; o detalhe fica fora da conversa.
    return erro(
      "A consulta falhou. Tente de novo em instantes.",
      falha instanceof Error ? falha.name : "erro",
    );
  }

  const texto = JSON.stringify(resultado ?? null);
  if (texto.length > limiteDoResultado) {
    return erro(
      `O resultado ficou grande demais (${texto.length} caracteres; o limite é ${limiteDoResultado}). Peça um intervalo menor.`,
    );
  }
  return fechar(texto, true, null);
}

export async function executarCiclo<C>(o: {
  motor: Motor;
  ferramentas: Ferramenta<C>[];
  contexto: C;
  instrucoes: string;
  /** A conversa atual, terminando na mensagem do dono. */
  entrada: ItemDeEntrada[];
  limites?: Partial<LimitesDoCiclo>;
  agora?: () => number;
}): Promise<ResultadoDoCiclo> {
  const limites = { ...LIMITES_DO_CICLO, ...o.limites };
  const agora = o.agora ?? Date.now;
  const inicio = agora();

  const ferramentas = new Map(o.ferramentas.map((f) => [f.nome, f]));
  if (ferramentas.size !== o.ferramentas.length) {
    throw new Error("duas ferramentas com o mesmo nome");
  }
  const definicoes = o.ferramentas.map((f) => ({
    nome: f.nome,
    descricao: f.descricao,
    parametros: f.parametros,
  }));

  const conversa = [...o.entrada];
  const acrescimos: ItemDeEntrada[] = [];
  const passos: PassoDoCiclo[] = [];
  const acrescentar = (item: ItemDeEntrada) => {
    conversa.push(item);
    acrescimos.push(item);
  };
  const terminar = (desfecho: DesfechoDoCiclo): ResultadoDoCiclo => ({
    desfecho,
    acrescimos,
    passos,
    duracaoMs: agora() - inicio,
  });

  // O prazo corta também a chamada que estiver em curso no motor.
  const prazo = new AbortController();
  const relogio = setTimeout(() => prazo.abort(), limites.tempoMs);
  relogio.unref();
  const semTempo = () =>
    prazo.signal.aborted || agora() - inicio >= limites.tempoMs;

  try {
    let rodadas = 0;
    for (;;) {
      if (semTempo()) return terminar({ tipo: "limite", limite: "tempo" });
      if (tamanhoDaConversa(conversa) > limites.conversa) {
        return terminar({ tipo: "conversa-grande" });
      }

      const antes = agora();
      let resposta: RespostaDoMotor;
      try {
        resposta = await o.motor.responder({
          instrucoes: o.instrucoes,
          entrada: [...conversa],
          ferramentas: definicoes,
          sinal: prazo.signal,
        });
      } catch (erro) {
        if (semTempo()) return terminar({ tipo: "limite", limite: "tempo" });
        if (erro instanceof FalhaDoMotor) {
          return terminar({
            tipo: "falha",
            falha: erro.tipo,
            detalhe: erro.detalhe,
          });
        }
        return terminar({ tipo: "interrompido", causa: erro });
      }
      passos.push({
        tipo: "modelo",
        modelo: resposta.modelo,
        entrada: resposta.consumo.entrada,
        saida: resposta.consumo.saida,
        chamadas: resposta.chamadas.length,
        duracaoMs: agora() - antes,
      });
      acrescentar({ tipo: "saida-do-modelo", itens: resposta.itensDeSaida });

      if (resposta.chamadas.length === 0) {
        const texto = resposta.texto.trim();
        return terminar(
          texto
            ? { tipo: "resposta", texto }
            : {
                tipo: "falha",
                falha: "resposta-incompleta",
                detalhe: "sem_texto",
              },
        );
      }
      // Sem o identificador não há como devolver o resultado ao modelo.
      if (resposta.chamadas.some((chamada) => !chamada.chamadaId)) {
        return terminar({
          tipo: "falha",
          falha: "defeito",
          detalhe: "chamada_sem_id",
        });
      }
      if (rodadas >= limites.rodadas) {
        return terminar({ tipo: "limite", limite: "rodadas" });
      }
      rodadas++;

      for (const chamada of resposta.chamadas) {
        const passo = await atender(
          chamada,
          ferramentas,
          o.contexto,
          limites.resultado,
          agora,
        );
        passos.push(passo);
        acrescentar({
          tipo: "resultado-de-ferramenta",
          chamadaId: chamada.chamadaId,
          saida: passo.resultado,
        });
        if (semTempo()) return terminar({ tipo: "limite", limite: "tempo" });
      }
    }
  } finally {
    clearTimeout(relogio);
  }
}
