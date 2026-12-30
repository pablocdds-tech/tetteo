import OpenAI from "openai";

import {
  FalhaDoMotor,
  type ChamadaDeFerramenta,
  type ItemDeEntrada,
  type Motor,
  type PedidoAoMotor,
  type RespostaDoMotor,
} from "../../agente/tipos";
import { RECURSO } from "./constantes";
import { falhaDe, falhaPor } from "./erros";

/**
 * O MOTOR CHATGPT — a chamada à API Responses pela assinatura do dono.
 *
 * As regras desta rota (página "Preview limitations" da documentação):
 * `store: false` e `stream: true` sempre; instruções em `instructions`, nunca
 * em item de papel system; a conversa inteira em `input`, sem
 * `previous_response_id`; ferramentas agrupadas num namespace; e uma lista de
 * campos que NUNCA entram. Por isso o corpo é montado campo a campo, e o tipo
 * `CorpoResponses` não tem onde pôr um campo proibido.
 *
 * A resposta só conta depois de `response.completed`.
 */

export const ESPACO_DAS_FERRAMENTAS = "tetteo";
export const LIMITE_DA_CHAMADA_MS = 120_000;

type ParteDoCorpo =
  | { type: "input_text"; text: string }
  | { type: "input_image"; image_url: string };

type ItemDoCorpo =
  | { role: "user"; content: ParteDoCorpo[] }
  | { type: "function_call_output"; call_id: string; output: string }
  | Record<string, unknown>;

export type CorpoResponses = {
  model: string;
  instructions: string;
  input: ItemDoCorpo[];
  tools?: {
    type: "namespace";
    name: string;
    description: string;
    tools: {
      type: "function";
      name: string;
      description: string;
      parameters: Record<string, unknown>;
    }[];
  }[];
  store: false;
  stream: true;
};

function itensDoCorpo(entrada: ItemDeEntrada): ItemDoCorpo[] {
  if (entrada.tipo === "usuario") {
    return [
      {
        role: "user",
        content: entrada.partes.map((parte): ParteDoCorpo =>
          parte.tipo === "texto"
            ? { type: "input_text", text: parte.texto }
            : {
                type: "input_image",
                image_url: `data:${parte.mime};base64,${parte.base64}`,
              },
        ),
      },
    ];
  }
  if (entrada.tipo === "resultado-de-ferramenta") {
    return [
      {
        type: "function_call_output",
        call_id: entrada.chamadaId,
        output: entrada.saida,
      },
    ];
  }
  // O que o modelo devolveu volta EXATAMENTE como veio: sem estado guardado
  // na OpenAI, é assim que o raciocínio dele atravessa os passos.
  return entrada.itens as Record<string, unknown>[];
}

export function montarCorpo(
  modelo: string,
  pedido: PedidoAoMotor,
): CorpoResponses {
  const corpo: CorpoResponses = {
    model: modelo,
    instructions: pedido.instrucoes,
    input: pedido.entrada.flatMap(itensDoCorpo),
    store: false,
    stream: true,
  };
  if (pedido.ferramentas.length > 0) {
    corpo.tools = [
      {
        type: "namespace",
        name: ESPACO_DAS_FERRAMENTAS,
        description: "Consultas do Tetteo, o sistema de gestão do restaurante.",
        tools: pedido.ferramentas.map((ferramenta) => ({
          type: "function" as const,
          name: ferramenta.nome,
          description: ferramenta.descricao,
          parameters: ferramenta.parametros,
        })),
      },
    ];
  }
  return corpo;
}

type ItemDeSaida = { type?: unknown; [chave: string]: unknown };

type RespostaFinal = {
  model?: string;
  output?: ItemDeSaida[];
  usage?: { input_tokens?: number; output_tokens?: number } | null;
  error?: { code?: string | null } | null;
};

/** Só o que o motor lê de cada evento. O resto do evento é ignorado. */
export type EventoDoFluxo = {
  type: string;
  response?: RespostaFinal;
  code?: string | null;
};

export async function lerFluxo(
  eventos: AsyncIterable<EventoDoFluxo>,
): Promise<RespostaDoMotor> {
  let final: RespostaFinal | null = null;
  for await (const evento of eventos) {
    if (evento.type === "response.completed") {
      final = evento.response ?? null;
    } else if (evento.type === "response.failed") {
      throw falhaPor(null, evento.response?.error?.code ?? null);
    } else if (evento.type === "response.incomplete") {
      throw new FalhaDoMotor("resposta-incompleta", "incompleta");
    } else if (evento.type === "error") {
      throw falhaPor(null, evento.code ?? null);
    }
  }
  // Fluxo que acaba sem o evento final é conexão cortada: o texto parcial
  // não vira resposta.
  if (!final) {
    throw new FalhaDoMotor("resposta-incompleta", "sem_response_completed");
  }

  const saida = final.output ?? [];

  const texto = saida
    .filter((item) => item.type === "message")
    .flatMap((item) =>
      Array.isArray(item.content)
        ? (item.content as { type?: unknown; text?: unknown }[])
        : [],
    )
    .filter(
      (parte) => parte.type === "output_text" && typeof parte.text === "string",
    )
    .map((parte) => parte.text as string)
    .join("");

  const chamadas: ChamadaDeFerramenta[] = saida
    .filter((item) => item.type === "function_call")
    .map((item) => ({
      chamadaId: typeof item.call_id === "string" ? item.call_id : "",
      nome: typeof item.name === "string" ? item.name : "",
      espaco: typeof item.namespace === "string" ? item.namespace : null,
      argumentos: typeof item.arguments === "string" ? item.arguments : "{}",
    }));

  return {
    texto,
    chamadas,
    itensDeSaida: saida,
    modelo: final.model ?? "",
    consumo: {
      entrada: final.usage?.input_tokens ?? 0,
      saida: final.usage?.output_tokens ?? 0,
    },
  };
}

export type ClienteResponses = {
  criar(
    corpo: CorpoResponses,
    opcoes: { signal?: AbortSignal; timeout: number },
  ): Promise<AsyncIterable<EventoDoFluxo>>;
};

/**
 * O cliente de verdade: o SDK oficial, com o token de acesso no lugar da
 * chave e SEM repetição automática (`maxRetries: 0`), como a documentação
 * manda. Repetir sozinho gastaria o plano do dono sem ele saber.
 */
function clientePadrao(token: string): ClienteResponses {
  const openai = new OpenAI({ apiKey: token, baseURL: RECURSO, maxRetries: 0 });
  return {
    criar: async (corpo, opcoes) =>
      (await openai.responses.create(
        corpo as unknown as Parameters<typeof openai.responses.create>[0],
        opcoes,
      )) as unknown as AsyncIterable<EventoDoFluxo>,
  };
}

export function motorChatgpt(o: {
  modelo: string;
  tokenDeAcesso: (opcoes?: { forcar?: boolean }) => Promise<string>;
  criarCliente?: (token: string) => ClienteResponses;
}): Motor {
  const criarCliente = o.criarCliente ?? clientePadrao;

  async function tentar(
    pedido: PedidoAoMotor,
    forcar: boolean,
  ): Promise<RespostaDoMotor> {
    // Fora do `try`: "precisa entrar de novo" sobe como veio, sem tradução.
    const token = await o.tokenDeAcesso({ forcar });
    try {
      const eventos = await criarCliente(token).criar(
        montarCorpo(o.modelo, pedido),
        { signal: pedido.sinal, timeout: LIMITE_DA_CHAMADA_MS },
      );
      return await lerFluxo(eventos);
    } catch (erro) {
      throw falhaDe(erro);
    }
  }

  return {
    async responder(pedido) {
      try {
        return await tentar(pedido, false);
      } catch (erro) {
        // Um 401 pode ser só token vencido no caminho: UMA renovação forçada
        // e mais uma tentativa. Nenhum outro erro é repetido.
        if (erro instanceof FalhaDoMotor && erro.tipo === "acesso-recusado") {
          return tentar(pedido, true);
        }
        throw erro;
      }
    },
  };
}
