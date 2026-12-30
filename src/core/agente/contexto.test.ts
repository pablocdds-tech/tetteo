import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ExigeUnidade, SemPermissao } from "@/lib/erros";
import { ErroDeFerramenta } from "@/server/agente/ferramenta";

import type { ContextoSessao, UnidadeVisivel } from "../sessao/nucleo";
import { acharUnidade, comoFerramenta, contextoDoAgente } from "./contexto";

const centro: UnidadeVisivel = { id: "u1", nome: "Loja Centro", codigo: "CEN" };
const sul: UnidadeVisivel = { id: "u2", nome: "Loja Zona Sul", codigo: "SUL" };
const sao: UnidadeVisivel = { id: "u3", nome: "São João", codigo: "SJ" };
const todas = [centro, sul, sao];

function sessao(unidadeAtiva: UnidadeVisivel | null): ContextoSessao {
  return {
    usuario: {
      id: "dona",
      nome: "Dona Exemplo",
      email: "dona@exemplo.test",
      avatarUrl: null,
    },
    organizacao: { id: "org", nome: "Rede Exemplo" },
    unidadesVisiveis: todas,
    unidadeAtiva,
    podeVerRedeInteira: true,
    permissoes: new Set(["*"]),
    ehDiretor: true,
  };
}

describe("achar a unidade pelo que o dono disse", () => {
  it("aceita o nome inteiro ou o código, sem ligar para acento e maiúscula", () => {
    assert.equal(acharUnidade(todas, "loja centro"), centro);
    assert.equal(acharUnidade(todas, "  SUL "), sul);
    assert.equal(acharUnidade(todas, "sao joao"), sao);
  });

  it("aceita um pedaço do nome quando só uma unidade combina", () => {
    assert.equal(acharUnidade(todas, "centro"), centro);
    assert.equal(acharUnidade(todas, "zona"), sul);
  });

  it("o nome inteiro ganha de quem só contém o pedaço", () => {
    const loja = { id: "u4", nome: "Loja", codigo: "L" };
    assert.equal(acharUnidade([...todas, loja], "loja"), loja);
  });

  it("não chuta: sem achar, lista as unidades disponíveis", () => {
    assert.throws(
      () => acharUnidade(todas, "Filial Norte"),
      (erro) => {
        assert.ok(erro instanceof ErroDeFerramenta);
        assert.equal(
          erro.message,
          'Não achei a unidade "Filial Norte". Unidades disponíveis: Loja Centro, Loja Zona Sul, São João.',
        );
        return true;
      },
    );
    assert.throws(
      () => acharUnidade(todas, "   "),
      /Informe o nome da unidade/,
    );
    assert.throws(() => acharUnidade([], "centro"), /nenhuma unidade/);
  });

  it("não chuta: com mais de uma, pede o nome inteiro ou o código", () => {
    assert.throws(
      () => acharUnidade(todas, "loja"),
      (erro) => {
        assert.ok(erro instanceof ErroDeFerramenta);
        assert.match(erro.message, /Mais de uma unidade combina com "loja"/);
        assert.match(erro.message, /Loja Centro \(código CEN\)/);
        assert.match(erro.message, /Loja Zona Sul \(código SUL\)/);
        return true;
      },
    );
  });
});

describe("o contexto do agente", () => {
  it("sem sessão para o dono, não há contexto", async () => {
    assert.equal(
      await contextoDoAgente({
        usuarioId: "dona",
        unidadePadraoId: null,
        montar: async () => null,
      }),
      null,
    );
  });

  it("monta o dono na unidade padrão e troca de unidade pelo nome", async () => {
    const pedidos: (string | null)[] = [];
    const contexto = await contextoDoAgente({
      usuarioId: "dona",
      unidadePadraoId: centro.id,
      agora: () => new Date("2026-11-04T18:00:00Z"),
      montar: async (usuarioId, unidadeId) => {
        assert.equal(usuarioId, "dona");
        pedidos.push(unidadeId);
        return sessao(todas.find((u) => u.id === unidadeId) ?? null);
      },
    });
    assert.ok(contexto);
    assert.equal(contexto.sessao.unidadeAtiva, centro);
    assert.equal(contexto.agora().toISOString(), "2026-11-04T18:00:00.000Z");

    // Sem nome, ou pedindo a própria unidade padrão, não monta de novo.
    assert.equal(await contexto.naUnidade(undefined), contexto.sessao);
    assert.equal(await contexto.naUnidade("centro"), contexto.sessao);
    assert.deepEqual(pedidos, [centro.id]);

    // Outra unidade é montada de novo, com as permissões dela.
    const noSul = await contexto.naUnidade("zona sul");
    assert.equal(noSul.unidadeAtiva, sul);
    assert.deepEqual(pedidos, [centro.id, sul.id]);
  });

  it("unidade que o dono não enxerga é recusada", async () => {
    const contexto = await contextoDoAgente({
      usuarioId: "dona",
      unidadePadraoId: null,
      montar: async (_usuarioId, unidadeId) =>
        unidadeId === null ? sessao(null) : null,
    });
    assert.ok(contexto);
    await assert.rejects(contexto.naUnidade("Filial Norte"), /Não achei/);
    // Achada pelo nome, mas o servidor não monta a sessão nela.
    await assert.rejects(
      contexto.naUnidade("centro"),
      (erro) =>
        erro instanceof ErroDeFerramenta &&
        erro.message === "Sem acesso à unidade Loja Centro.",
    );
  });
});

describe("as recusas dos serviços, do jeito que o modelo pode ler", () => {
  it("sem unidade, a recusa do serviço ganha a lista de unidades", async () => {
    await assert.rejects(
      comoFerramenta(sessao(null), async () => {
        throw new ExigeUnidade();
      }),
      (erro) =>
        erro instanceof ErroDeFerramenta &&
        erro.message ===
          "Escolha uma unidade para continuar. Unidades disponíveis: Loja Centro, Loja Zona Sul, São João.",
    );
  });

  it("sem permissão, passa a mensagem do próprio serviço", async () => {
    await assert.rejects(
      comoFerramenta(sessao(centro), async () => {
        throw new SemPermissao("ver vendas");
      }),
      (erro) =>
        erro instanceof ErroDeFerramenta &&
        erro.message === "Você não tem permissão para ver vendas.",
    );
  });

  it("o resto sobe como veio; o resultado bom passa direto", async () => {
    const defeito = new Error("defeito interno");
    await assert.rejects(
      comoFerramenta(sessao(centro), async () => {
        throw defeito;
      }),
      (erro) => erro === defeito,
    );
    assert.equal(await comoFerramenta(sessao(centro), async () => 7), 7);
  });
});
