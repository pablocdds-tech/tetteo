import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, test } from "node:test";

import { AVISOS } from "@/modules/duke/avisos";
import { FalhaDoMotor, type ItemDeEntrada } from "@/server/agente/tipos";
import { db } from "@/server/db";
import { conexaoDoDono } from "@/server/ia/chatgpt-plano/conexao";

import { atenderDono } from "./atender";
import {
  dukePronto,
  motorDeRoteiro,
  pede,
  responde,
} from "./integracao/duke-pronto";

const AGORA = () => new Date("2026-11-04T18:00:00Z"); // 15:00 em Brasília

const pergunta = (texto = "Quanto vendi ontem e hoje?"): ItemDeEntrada[] => [
  { tipo: "usuario", partes: [{ tipo: "texto", texto }] },
];

after(async () => {
  await db.$disconnect();
});

describe("atender o dono: do pedido de ferramenta à resposta", () => {
  test("o modelo pede uma consulta, a ferramenta de verdade roda como o dono, e a resposta sai", async () => {
    const { c, conexao } = await dukePronto();
    const { motor, pedidos } = motorDeRoteiro([
      pede("vendas_do_periodo", { de: "2026-11-03", ate: "2026-11-04" }),
      responde("Não há vendas importadas nesse período."),
    ]);

    const atendimento = await atenderDono({
      conexao,
      entrada: pergunta(),
      unidadePadraoId: c.centro.id,
      motor,
      agora: AGORA,
    });

    assert.equal(atendimento.tipo, "atendido");
    assert.ok(atendimento.tipo === "atendido");
    assert.equal(atendimento.texto, "Não há vendas importadas nesse período.");
    assert.equal(atendimento.resultado.desfecho.tipo, "resposta");

    // As instruções levam o primeiro nome do dono, a unidade e as datas.
    assert.match(
      pedidos[0].instrucoes,
      /^Você é o Duke, trainee de Diretora, /,
    );
    assert.match(
      pedidos[0].instrucoes,
      /A unidade padrão é Loja Exemplo Centro\./,
    );
    assert.match(
      pedidos[0].instrucoes,
      /Hoje: 2026-11-04\. Ontem: 2026-11-03\./,
    );
    assert.deepEqual(
      pedidos[0].ferramentas.map((f) => f.nome),
      [
        "vendas_do_periodo",
        "movimento_de_hoje",
        "pedidos_em_andamento",
        "caixas_recentes",
        "conferir_caixa",
      ],
    );

    // O resultado da ferramenta voltou ao modelo: unidade do dono, fonte,
    // horário de Brasília e o período marcado como incompleto (sem Saipos).
    const volta = pedidos[1].entrada.at(-1);
    assert.ok(volta?.tipo === "resultado-de-ferramenta");
    const resultado = JSON.parse(volta.saida);
    assert.equal(resultado.unidade, "Loja Exemplo Centro");
    assert.equal(resultado.fonte, "Saipos");
    assert.equal(resultado.lidoEm, "2026-11-04 15:00");
    assert.equal(resultado.incompleto, true);
    assert.equal(resultado.total.vendas, 0);
  });

  test("sem unidade padrão e com uma unidade só, ela vira a padrão", async () => {
    const { conexao } = await dukePronto();
    const { motor, pedidos } = motorDeRoteiro([
      pede("pedidos_em_andamento", {}),
      responde("Nenhum pedido em andamento."),
    ]);

    const atendimento = await atenderDono({
      conexao,
      entrada: pergunta("Tem pedido parado?"),
      unidadePadraoId: null,
      motor,
      agora: AGORA,
    });

    assert.equal(atendimento.tipo, "atendido");
    assert.match(
      pedidos[0].instrucoes,
      /A unidade padrão é Loja Exemplo Centro\./,
    );
    // A consulta do PDV roda sem o modelo precisar dizer a unidade.
    const volta = pedidos[1].entrada.at(-1);
    assert.ok(volta?.tipo === "resultado-de-ferramenta");
    assert.equal(JSON.parse(volta.saida).unidade, "Loja Exemplo Centro");
  });

  test("sem unidade padrão e com mais de uma unidade, o Duke pergunta qual", async () => {
    const { c, conexao } = await dukePronto();
    await db.unidade.create({
      data: {
        organizacaoId: c.org.id,
        nome: "Loja Exemplo Sul",
        codigo: "SUL",
      },
    });
    const { motor, pedidos } = motorDeRoteiro([responde("De qual unidade?")]);

    const atendimento = await atenderDono({
      conexao,
      entrada: pergunta("Tem pedido parado?"),
      unidadePadraoId: null,
      motor,
      agora: AGORA,
    });

    assert.equal(atendimento.tipo, "atendido");
    assert.match(pedidos[0].instrucoes, /Não há unidade padrão/);
    assert.match(
      pedidos[0].instrucoes,
      /Unidades que ele enxerga: Loja Exemplo Centro, Loja Exemplo Sul\./,
    );
  });

  test("quando o motor falha, o dono lê o aviso fixo — nunca outro caminho", async () => {
    const { c, conexao } = await dukePronto();
    const { motor } = motorDeRoteiro([
      new FalhaDoMotor("limite-do-plano", "429"),
    ]);

    const atendimento = await atenderDono({
      conexao,
      entrada: pergunta(),
      unidadePadraoId: c.centro.id,
      motor,
      agora: AGORA,
    });

    assert.ok(atendimento.tipo === "atendido");
    assert.equal(atendimento.texto, AVISOS.limiteDoPlano);
    assert.deepEqual(atendimento.resultado.desfecho, {
      tipo: "falha",
      falha: "limite-do-plano",
      detalhe: "429",
    });
  });
});

describe("atender o dono: quando o Duke não pode responder", () => {
  async function recusado(
    preparar: (
      pronto: Awaited<ReturnType<typeof dukePronto>>,
    ) => Promise<{ unidadePadraoId: string | null }>,
    motivo: string,
    aviso: string,
    modelo: string | null = "modelo-de-teste",
  ) {
    const pronto = await dukePronto(modelo);
    const { unidadePadraoId } = await preparar(pronto);
    const conexao = await db.dukeConexaoChatgpt.findFirstOrThrow({
      select: { usuarioId: true },
    });
    const atual = await conexaoDoDono(conexao.usuarioId);
    assert.ok(atual);
    const { motor, pedidos } = motorDeRoteiro([responde("não chega aqui")]);

    const atendimento = await atenderDono({
      conexao: atual,
      entrada: pergunta(),
      unidadePadraoId,
      motor,
      agora: AGORA,
    });

    assert.deepEqual(atendimento, { tipo: "recusado", motivo, aviso });
    // Recusado, o modelo não é chamado: nada sai para a OpenAI.
    assert.equal(pedidos.length, 0);
  }

  test("sem modelo escolhido", async () => {
    await recusado(
      async ({ c }) => ({ unidadePadraoId: c.centro.id }),
      "sem-modelo",
      AVISOS.semModelo,
      null,
    );
  });

  test("conexão que precisa de novo login", async () => {
    await recusado(
      async ({ c }) => {
        await db.dukeConexaoChatgpt.updateMany({
          data: { situacao: "PRECISA_ENTRAR" },
        });
        return { unidadePadraoId: c.centro.id };
      },
      "conexao-inativa",
      AVISOS.conexaoCaiu,
    );
  });

  test("dono que perdeu o acesso à organização", async () => {
    await recusado(
      async ({ c }) => {
        await db.acesso.updateMany({
          where: { usuarioId: c.diretor.id },
          data: { excluidoEm: new Date() },
        });
        return { unidadePadraoId: c.centro.id };
      },
      "sem-acesso",
      AVISOS.semAcesso,
    );
  });

  test("dono que não tem mais a permissão duke.usar", async () => {
    await recusado(
      async ({ c }) => {
        // A conexão passa a apontar para o Caixa, que só tem `financeiro.ver`.
        await db.dukeConexaoChatgpt.updateMany({
          data: { usuarioId: c.caixa.id },
        });
        return { unidadePadraoId: c.centro.id };
      },
      "sem-acesso",
      AVISOS.semAcesso,
    );
  });

  test("conexão de uma organização, dono em outra", async () => {
    await recusado(
      async ({ c }) => {
        const outra = await db.organizacao.create({
          data: { nome: "Outra Rede", slug: `outra-rede-${randomUUID()}` },
        });
        await db.dukeConexaoChatgpt.updateMany({
          data: { organizacaoId: outra.id },
        });
        return { unidadePadraoId: c.centro.id };
      },
      "sem-acesso",
      AVISOS.semAcesso,
    );
  });

  test("unidade padrão que o dono não enxerga mais", async () => {
    await recusado(
      async () => ({ unidadePadraoId: "unidade-que-nao-existe" }),
      "unidade-indisponivel",
      AVISOS.semUnidadePadrao,
    );
  });
});
