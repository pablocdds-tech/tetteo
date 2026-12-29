import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomUUID } from "node:crypto";
import { db } from "@/server/db";
import { SaiposClient, SaiposError } from "./client";
import { ControleRequisicoesSaipos } from "./limites";
import { sincronizarDetalhes } from "./sincronizar-detalhes";

const url = new URL(process.env.DATABASE_URL ?? "");
if (
  process.env.NODE_ENV !== "test" ||
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !url.pathname.includes("_test")
)
  throw new Error("Testes Saipos exigem banco local exclusivo _test.");
process.env.SAIPOS_TOKEN = "test-only";
after(() => db.$disconnect());

test("itens esperam a pausa aberta por outra consulta sem perder a vez", async () => {
  const org = await db.organizacao.create({
    data: { nome: "Saipos Test", slug: randomUUID() },
  });
  const unidade = await db.unidade.create({
    data: {
      organizacaoId: org.id,
      nome: "Teste",
      codigo: "det-" + randomUUID(),
    },
  });
  const vinculo = await db.saiposVinculo.create({
    data: {
      organizacaoId: org.id,
      unidadeId: unidade.id,
      lojaSaiposId: 1_000_000 + Math.floor(Math.random() * 1_000_000_000),
    },
  });
  const ler = () =>
    db.saiposVinculo.findUniqueOrThrow({ where: { id: vinculo.id } });

  // Fornecedor SIMULADO: fora do ar na consulta de vendas, normal depois.
  let foraDoAr = true,
    chamadas = 0;
  const controle = new ControleRequisicoesSaipos();
  const cliente = new SaiposClient(
    (async () => {
      chamadas++;
      return foraDoAr
        ? Response.json({ code: "PGRST003" }, { status: 504 })
        : Response.json([]);
    }) as typeof fetch,
    controle,
  );
  await assert.rejects(
    () =>
      cliente.sales(
        {
          start: "2026-12-28T00:00:00",
          end: "2026-12-28T23:59:59",
          column: "shift_date",
        },
        vinculo.lojaSaiposId,
      ),
    (e: unknown) =>
      e instanceof SaiposError && e.kind === "provider_unavailable",
  );
  foraDoAr = false;

  await sincronizarDetalhes(vinculo.id, cliente);
  const durante = await ler();
  assert.equal(chamadas, 1, "não consulta a Saipos durante a pausa");
  assert.equal(durante.detalhesTentativaEm, null, "não gasta a vez");
  assert.equal(durante.detalhesErro, null, "não registra falha que não houve");

  // Passada a pausa, a rodada seguinte já consulta, sem esperar 30 minutos.
  controle.indisponivel = () => false;
  await sincronizarDetalhes(vinculo.id, cliente);
  const depois = await ler();
  assert.ok(chamadas > 1, "volta a consultar a Saipos");
  assert.ok(depois.detalhesSucessoEm);
  assert.equal(depois.detalhesErro, null);
});
