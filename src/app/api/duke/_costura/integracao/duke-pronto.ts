import assert from "node:assert/strict";

import type {
  ConfiguracaoDeEventos,
  MensagemAchada,
  ProvedorWhatsapp,
  ResultadoEnvio,
} from "@/connectors/whatsapp/tipos";
import { ligarCanal } from "@/modules/duke/services/canal";
import { importarCredencial } from "@/modules/duke/services/importacao";
import {
  gerarCodigoDePareamento,
  tentarParear,
} from "@/modules/duke/services/pareamento";
import type {
  Motor,
  PedidoAoMotor,
  RespostaDoMotor,
} from "@/server/agente/tipos";
import {
  conexaoDoDono,
  escolherModelo,
} from "@/server/ia/chatgpt-plano/conexao";
import {
  criarCenario,
  limparBanco,
} from "@/server/ia/chatgpt-plano/integracao/cenario";
import {
  jwksDeTeste,
  registroDeTeste,
} from "@/server/ia/chatgpt-plano/integracao/chaves-de-teste";

/**
 * O CENÁRIO DOS TESTES DA COSTURA — um Duke pronto para responder: a rede
 * fictícia, a credencial de teste importada para a Diretora e um modelo
 * escolhido. O motor é sempre de mentira: nenhum teste fala com a OpenAI.
 */

export const MODELO_DE_TESTE = "modelo-de-teste";

export async function dukePronto(modelo: string | null = MODELO_DE_TESTE) {
  await limparBanco();
  const c = await criarCenario();
  const importada = await importarCredencial(
    { usuarioEmail: c.diretor.email, registro: registroDeTeste() },
    { jwks: async () => jwksDeTeste },
  );
  assert.equal(importada.ok, true);
  const criada = await conexaoDoDono(c.diretor.id);
  assert.ok(criada);
  if (modelo) await escolherModelo({ conexaoId: criada.id, modelo });
  const conexao = await conexaoDoDono(c.diretor.id);
  assert.ok(conexao);
  return { c, conexao };
}

/** Um motor que segue um roteiro e guarda o que recebeu. */
export type Fala =
  | RespostaDoMotor
  | Error
  | ((pedido: PedidoAoMotor) => Promise<RespostaDoMotor>);

export function motorDeRoteiro(falas: Fala[]) {
  const pedidos: PedidoAoMotor[] = [];
  const motor: Motor = {
    async responder(pedido) {
      pedidos.push(pedido);
      const fala = falas.shift();
      if (!fala) throw new Error("o roteiro do motor acabou");
      if (fala instanceof Error) throw fala;
      if (typeof fala === "function") return fala(pedido);
      return fala;
    },
  };
  return { motor, pedidos };
}

export const responde = (texto: string): RespostaDoMotor => ({
  texto,
  chamadas: [],
  itensDeSaida: [
    { type: "message", content: [{ type: "output_text", text: texto }] },
  ],
  modelo: MODELO_DE_TESTE,
  consumo: { entrada: 100, saida: 20 },
});

let sequencia = 0;
export function pede(nome: string, argumentos: unknown): RespostaDoMotor {
  const chamadaId = `call_${++sequencia}`;
  const texto = JSON.stringify(argumentos);
  return {
    texto: "",
    chamadas: [{ chamadaId, nome, espaco: "tetteo", argumentos: texto }],
    itensDeSaida: [
      {
        type: "function_call",
        call_id: chamadaId,
        name: nome,
        arguments: texto,
      },
    ],
    modelo: MODELO_DE_TESTE,
    consumo: { entrada: 300, saida: 40 },
  };
}

// ---------------------------------------------------------------------------
// O canal de WhatsApp nos testes
// ---------------------------------------------------------------------------

export const INSTANCIA_DE_TESTE = "sv-instancia-de-teste";
export const TELEFONE_DO_DONO = "5511912345678";
export const CONTATO_DO_DONO = `${TELEFONE_DO_DONO}@s.whatsapp.net`;

/** Um Duke pronto, com o número ligado e (por padrão) o aparelho do dono pareado. */
export async function canalPronto(
  d: { pareado?: boolean; modelo?: string | null } = {},
) {
  const pronto = await dukePronto(
    d.modelo === undefined ? MODELO_DE_TESTE : d.modelo,
  );
  const ligacao = await ligarCanal({
    conexao: pronto.conexao,
    instancia: INSTANCIA_DE_TESTE,
    env: {},
  });
  assert.ok(ligacao.ok);
  if (d.pareado ?? true) {
    const agora = new Date();
    const { codigo } = await gerarCodigoDePareamento(ligacao.canal.id, agora);
    assert.equal(
      await tentarParear({
        canalId: ligacao.canal.id,
        codigo,
        telefone: TELEFONE_DO_DONO,
        contato: CONTATO_DO_DONO,
        agora,
      }),
      "pareado",
    );
  }
  return { ...pronto, canal: ligacao.canal, segredo: ligacao.segredo };
}

/**
 * Um Evolution de mentira: guarda o que mandaram enviar e responde pelo
 * roteiro. Sem roteiro, aceita tudo. Nenhum teste fala com o Evolution.
 */
export function evolutionDeMentira(roteiro: ResultadoEnvio[] = []) {
  const enviadas: { para: string; texto: string }[] = [];
  const consultadas: string[] = [];
  const configurados: { url: string; senha: string; eventos: string[] }[] = [];
  const estado: {
    achar: MensagemAchada | null;
    webhook: ConfiguracaoDeEventos;
    aceitaWebhook: boolean;
  } = {
    achar: null,
    webhook: { ativo: false, url: null, eventos: [], comSenha: false },
    aceitaWebhook: true,
  };
  const instancias: string[] = [];
  const provedor: ProvedorWhatsapp = {
    nome: "simulado",
    consultarConexao: async () => ({
      tipo: "ok",
      estado: "CONECTADO",
      numero: null,
    }),
    lerEventos: async () => ({ ok: true, valor: estado.webhook }),
    configurarEventos: async (pedido) => {
      if (!estado.aceitaWebhook) return { ok: false, motivo: "recusado" };
      configurados.push({ ...pedido, eventos: [...pedido.eventos] });
      estado.webhook = {
        ativo: true,
        url: pedido.url,
        eventos: [...pedido.eventos],
        comSenha: true,
      };
      return { ok: true, valor: { eventos: [...pedido.eventos] } };
    },
    pedirQrCode: async () => ({ ok: false, motivo: "não usado nos testes" }),
    enviarMensagem: async (pedido) => {
      enviadas.push(pedido);
      return (
        roteiro.shift() ?? {
          tipo: "aceito",
          idMensagem: `wa-${enviadas.length}`,
          aceitoEm: new Date(),
        }
      );
    },
    consultarMensagem: async ({ texto }) => {
      consultadas.push(texto);
      return { ok: true, valor: estado.achar };
    },
  };
  return {
    provedor: (canal: { instancia: string }) => {
      instancias.push(canal.instancia);
      return provedor;
    },
    enviadas,
    consultadas,
    configurados,
    instancias,
    estado,
  };
}
