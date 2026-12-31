import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import test, { after } from "node:test";
import { encryptChannelValue } from "@/server/atendimento-credenciais";
import { db } from "@/server/db";
import { enviarPeloAtendimento } from "./whatsapp";

const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !url.pathname.includes("_test")
)
  throw new Error("Este teste exige PostgreSQL local exclusivo _test.");

/** Uma Evolution de mentira, só nesta máquina: grava o pedido e responde. */
const pedidos: { caminho?: string; chave?: unknown; corpo: unknown }[] = [];
let status = 201;
const evolution = createServer((req, res) => {
  let dados = "";
  req.on("data", (d) => (dados += d));
  req.on("end", () => {
    pedidos.push({
      caminho: req.url,
      chave: req.headers.apikey,
      corpo: JSON.parse(dados),
    });
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(status === 201 ? { key: { id: "MSG1" } } : {}));
  });
});
const anterior = process.env.EVOLUTION_URL;
after(async () => {
  evolution.closeAllConnections();
  evolution.close();
  process.env.EVOLUTION_URL = anterior ?? "";
  await db.$disconnect();
});

test("o aviso sai pelo número escolhido, com a credencial cifrada do atendimento", async () => {
  await new Promise<void>((ok) => evolution.listen(0, "127.0.0.1", ok));
  const endereco = `http://127.0.0.1:${(evolution.address() as AddressInfo).port}`;
  process.env.EVOLUTION_URL = endereco;
  const org = await db.organizacao.create({
    data: { nome: "Rede fictícia", slug: `links-zap-${randomUUID()}` },
  });
  const unidade = await db.unidade.create({
    data: { organizacaoId: org.id, nome: "Loja fictícia", codigo: "A" },
  });
  const criar = async (servidor: string) => {
    const conta = await db.avChannelAccount.create({
      data: {
        organizationId: org.id,
        storeId: unidade.id,
        name: "Atendimento fictício",
        mode: "EVOLUTION",
      },
    });
    const escopo = {
      organizationId: org.id,
      storeId: unidade.id,
      accountId: conta.id,
    };
    await db.avChannelConnection.create({
      data: {
        ...escopo,
        encryptedCredentials: encryptChannelValue(
          escopo,
          JSON.stringify({ apiKey: "chave-ficticia" }),
        ),
        settings: { url: servidor, instance: "loja ficticia" },
        bindingKey: randomUUID(),
      },
    });
    return { organizacaoId: org.id, unidadeId: unidade.id, canalId: conta.id };
  };
  const canal = await criar(endereco);
  assert.deepEqual(
    await enviarPeloAtendimento(canal, "5584990001234", "Texto fictício"),
    { tipo: "aceito", idMensagem: "MSG1" },
  );
  assert.deepEqual(pedidos, [
    {
      caminho: "/message/sendText/loja%20ficticia",
      chave: "chave-ficticia",
      corpo: {
        number: "5584990001234",
        text: "Texto fictício",
        linkPreview: false,
      },
    },
  ]);
  status = 401;
  assert.equal(
    (await enviarPeloAtendimento(canal, "5584990001234", "x")).tipo,
    "nao-chegou",
  );
  status = 500;
  assert.equal(
    (await enviarPeloAtendimento(canal, "5584990001234", "x")).tipo,
    "incerto",
  );
  // Servidor fora da lista permitida, outra unidade e número que virou particular.
  pedidos.length = 0;
  const estranho = await criar("https://evolution.invalid");
  for (const c of [estranho, { ...canal, unidadeId: "outra" }])
    assert.equal(
      (await enviarPeloAtendimento(c, "5584990001234", "x")).tipo,
      "nao-chegou",
    );
  const usuario = await db.usuario.create({
    data: {
      nome: "Dono fictício",
      email: `${randomUUID()}@example.invalid`,
      status: "ATIVO",
    },
  });
  await db.avChannelAccount.update({
    where: { id: canal.canalId },
    data: { privateToUserId: usuario.id },
  });
  assert.equal(
    (await enviarPeloAtendimento(canal, "5584990001234", "x")).tipo,
    "nao-chegou",
  );
  assert.equal(pedidos.length, 0);
});
