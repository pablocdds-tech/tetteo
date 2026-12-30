import assert from "node:assert/strict";

import { importarCredencial } from "@/modules/duke/services/importacao";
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
export function motorDeRoteiro(falas: (RespostaDoMotor | Error)[]) {
  const pedidos: PedidoAoMotor[] = [];
  const motor: Motor = {
    async responder(pedido) {
      pedidos.push(pedido);
      const fala = falas.shift();
      if (!fala) throw new Error("o roteiro do motor acabou");
      if (fala instanceof Error) throw fala;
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
