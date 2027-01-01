import assert from "node:assert/strict";
import { test } from "node:test";
import { ErroOd, validarUrlOd } from "./config";
import { chaveDaVenda, idsOd, uuidV5 } from "./ids";
import {
  assinaturaConfereOd,
  assinaturaOd,
  cifrarOd,
  contextoOd,
  decifrarOd,
  hashOd,
  igualOd,
  novaApiKey,
} from "./seguranca";

process.env.OPENDELIVERY_ENCRYPTION_KEY = "cd".repeat(32);
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test("assinatura é o HMAC-SHA256 em hexadecimal minúsculo do corpo recebido", () => {
  // Vetor público do HMAC-SHA256.
  const corpo = Buffer.from("The quick brown fox jumps over the lazy dog");
  const esperado =
    "f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8";
  assert.equal(assinaturaOd(corpo, "key"), esperado);
  assert.ok(assinaturaConfereOd(corpo, "key", esperado));
  assert.ok(assinaturaConfereOd(corpo, "key", esperado.toUpperCase()));
  assert.ok(!assinaturaConfereOd(corpo, "outra", esperado));
  assert.ok(!assinaturaConfereOd(Buffer.from("adulterado"), "key", esperado));
  assert.ok(!assinaturaConfereOd(corpo, "key", null));
  assert.ok(!assinaturaConfereOd(corpo, "key", "sha256=" + esperado));
});

test("segredo cifrado só abre com o contexto da mesma conexão", () => {
  const escopo = { organizacaoId: "org", unidadeId: "uni" };
  const contexto = contextoOd(escopo, "conexao-1", "segredo");
  const cifrado = cifrarOd("segredo-ficticio", contexto);
  assert.ok(!cifrado.includes("segredo-ficticio"));
  assert.notEqual(cifrado, cifrarOd("segredo-ficticio", contexto));
  assert.equal(decifrarOd(cifrado, contexto), "segredo-ficticio");
  for (const outro of [
    contextoOd(escopo, "conexao-2", "segredo"),
    contextoOd(escopo, "conexao-1", "token"),
    contextoOd({ ...escopo, unidadeId: "outra" }, "conexao-1", "segredo"),
  ])
    assert.throws(
      () => decifrarOd(cifrado, outro),
      (erro) => erro instanceof ErroOd && erro.codigo === "credencial",
    );
  assert.throws(() => decifrarOd("lixo", contexto), ErroOd);
});

test("comparação, hash e chave de leitura", () => {
  assert.ok(igualOd("abc", "abc"));
  assert.ok(!igualOd("abc", "abcd"));
  assert.equal(
    hashOd("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
  const chave = novaApiKey();
  assert.match(chave, /^[A-Za-z0-9_-]{43,}$/);
  assert.notEqual(chave, novaApiKey());
});

test("uuid v5 confere com os vetores publicados e é estável", () => {
  const DNS = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";
  assert.equal(
    uuidV5("www.example.com", DNS),
    "2ed6657d-e927-568b-95e1-2665a8aea6a2",
  );
  assert.equal(
    uuidV5("python.org", DNS),
    "886313e1-3b8a-5372-9b90-0c9aee199e5d",
  );
  const a = idsOd("11222333000181-loja-a");
  const b = idsOd("11222333000181-loja-b");
  const todos = [
    a.menu(),
    a.categoria("Pizzas"),
    a.item("p1"),
    a.oferta("p1"),
    a.grupo("p1", "g1"),
    a.opcao("p1", "g1", "o1"),
    a.itemDaOpcao("o1"),
    a.servico("DELIVERY"),
    a.servico("TAKEOUT"),
    a.horarios("DELIVERY"),
    a.disponibilidade("sempre"),
    b.item("p1"),
    chaveDaVenda("conexao", "pedido"),
  ];
  for (const id of todos) assert.match(id, UUID);
  assert.equal(new Set(todos).size, todos.length);
  assert.equal(a.item("p1"), idsOd("11222333000181-loja-a").item("p1"));
  assert.notEqual(a.grupo("p1", "g1"), a.grupo("p1g", "1"));
  assert.equal(chaveDaVenda("c", "p"), chaveDaVenda("c", "p"));
  assert.notEqual(chaveDaVenda("c", "p"), chaveDaVenda("c2", "p"));
});

test("endereço do aplicativo: só https público, sem credencial nem parâmetros", () => {
  const ambiente = process.env.NODE_ENV;
  Object.assign(process.env, { NODE_ENV: "production" });
  try {
    assert.equal(
      validarUrlOd("https://api.aplicativo.example/opendelivery/"),
      "https://api.aplicativo.example/opendelivery",
    );
    assert.equal(
      validarUrlOd(" https://API.aplicativo.example "),
      "https://api.aplicativo.example",
    );
    assert.equal(validarUrlOd("https://8.8.8.8:8443"), "https://8.8.8.8:8443");
    for (const ruim of [
      "http://api.aplicativo.example",
      "ftp://api.aplicativo.example",
      "https://usuario:senha@api.aplicativo.example",
      "https://api.aplicativo.example/?a=1",
      "https://api.aplicativo.example/#x",
      "https://localhost",
      "https://algo.localhost",
      "https://127.0.0.1",
      "https://2130706433",
      "https://10.1.2.3",
      "https://172.20.0.1",
      "https://192.168.0.10",
      "https://169.254.169.254",
      "https://100.64.0.1",
      "https://0.0.0.0",
      "https://[::1]",
      "https://[fd00::1]",
      "https://[fe80::1]",
      "https://[::ffff:10.0.0.1]",
      "http://127.0.0.1:4010",
      "nada",
      "",
    ])
      assert.throws(
        () => validarUrlOd(ruim),
        (erro) => erro instanceof ErroOd && erro.codigo === "endereco",
        ruim,
      );
    Object.assign(process.env, { NODE_ENV: "test" });
    assert.equal(
      validarUrlOd("http://127.0.0.1:4010/"),
      "http://127.0.0.1:4010",
    );
    assert.throws(() => validarUrlOd("http://127.0.0.1"), ErroOd);
    assert.throws(() => validarUrlOd("http://10.0.0.1:4010"), ErroOd);
    assert.throws(() => validarUrlOd("http://localhost:4010"), ErroOd);
  } finally {
    Object.assign(process.env, { NODE_ENV: ambiente });
  }
});
