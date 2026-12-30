import assert from "node:assert/strict";
import test from "node:test";
import type { GrupoExterno, ProdutoExterno } from "@/lib/catalogo-externo";
import { planejarImportacao, type ProdutoAtual } from "./importacao";

const sabores = (precos = [4800, 6000]): GrupoExterno => ({
  id: "ext:10",
  nome: "Sabores",
  minimo: 1,
  maximo: 2,
  calculo: "MEDIA",
  opcoes: [
    { id: "ext:10:1", nome: "CALABRESA", precoCentavos: precos[0] },
    { id: "ext:10:2", nome: "NORDESTINA", precoCentavos: precos[1] },
  ],
});
const externo = (alteracoes: Partial<ProdutoExterno> = {}): ProdutoExterno => ({
  origem: "cardapioweb:100",
  nome: "Pizza Grande",
  categoria: "Pizzas",
  precoCentavos: 0,
  grupos: [sabores()],
  impedimento: null,
  ...alteracoes,
});
const atual = (alteracoes: Partial<ProdutoAtual> = {}): ProdutoAtual => ({
  fichaId: "f1",
  nome: "Pizza Grande",
  prato: true,
  ativo: true,
  excluido: false,
  precoCentavos: 0,
  origem: "cardapioweb:100",
  grupos: [sabores()],
  ...alteracoes,
});
const um = (e: ProdutoExterno, a: ProdutoAtual[] = []) =>
  planejarImportacao([e], a).itens[0];

test("produto que ainda não existe entra como novo", () => {
  const item = um(externo());
  assert.equal(item.situacao, "NOVO");
  assert.equal(item.fichaId, null);
  assert.deepEqual(item.grupos, [sabores()]);
});

test("importar de novo sem mudança não altera nada", () => {
  const item = um(externo(), [atual()]);
  assert.equal(item.situacao, "IGUAL");
  assert.deepEqual(item.mudancas, []);
});

test("o vínculo é pela origem: nome mudado no Tetteo continua sendo o mesmo produto", () => {
  const item = um(externo(), [atual({ nome: "Pizza G" })]);
  assert.equal(item.situacao, "IGUAL");
  assert.equal(item.nome, "Pizza G");
  assert.equal(item.fichaId, "f1");
});

test("mudança de preço do produto e das opções é descrita antes de gravar", () => {
  const item = um(
    externo({ precoCentavos: 500, grupos: [sabores([5000, 6000])] }),
    [atual()],
  );
  assert.equal(item.situacao, "MUDOU");
  assert.equal(item.precoAntesCentavos, 0);
  assert.equal(item.precoCentavos, 500);
  assert.ok(item.mudancas.some((m) => /CALABRESA/.test(m)));
  assert.ok(!item.mudancas.some((m) => /NORDESTINA/.test(m)));
});

test("opção que entrou ou saiu é descrita", () => {
  const novo = sabores();
  novo.opcoes = [
    novo.opcoes[0],
    { id: "ext:10:3", nome: "MISTA", precoCentavos: 4800 },
  ];
  const item = um(externo({ grupos: [novo] }), [atual()]);
  assert.ok(item.mudancas.some((m) => /Entra.*MISTA/.test(m)));
  assert.ok(item.mudancas.some((m) => /Sai.*NORDESTINA/.test(m)));
});

test("receita ligada à opção e grupo criado à mão sobrevivem à nova importação", () => {
  const comReceita = {
    ...sabores(),
    opcoes: sabores().opcoes.map((o, i) =>
      i === 0 ? { ...o, fichaId: "receita" } : o,
    ),
  };
  const manual = {
    id: "manual",
    nome: "Adicionais",
    minimo: 0,
    maximo: 1,
    calculo: "SOMA" as const,
    opcoes: [{ id: "m1", nome: "Bacon extra", precoCentavos: 500 }],
  };
  const guardado = atual({ grupos: [comReceita, manual] });
  assert.equal(um(externo(), [guardado]).situacao, "IGUAL");
  const mudou = um(externo({ grupos: [sabores([5000, 6000])] }), [guardado]);
  assert.equal(mudou.grupos[0].opcoes[0].fichaId, "receita");
  assert.equal(mudou.grupos[0].opcoes[0].precoCentavos, 5000);
  assert.deepEqual(mudou.grupos[1], manual);
});

test("prato já cadastrado com o mesmo nome é aproveitado, sem criar repetido", () => {
  const item = um(externo({ nome: "pizza  grande" }), [
    atual({ origem: null, precoCentavos: 4800, grupos: [] }),
  ]);
  assert.equal(item.situacao, "MUDOU");
  assert.equal(item.fichaId, "f1");
  assert.equal(item.nome, "Pizza Grande");
  assert.ok(item.mudancas.some((m) => /já existe/.test(m)));
});

test("produto desligado, excluído, preparo de mesmo nome e impedimento ficam de fora", () => {
  const fora = (e: ProdutoExterno, a: ProdutoAtual[] = []) => {
    const item = um(e, a);
    assert.equal(item.situacao, "FORA");
    return item.motivo ?? "";
  };
  assert.match(fora(externo(), [atual({ ativo: false })]), /desativado/);
  assert.match(fora(externo(), [atual({ excluido: true })]), /excluído/);
  assert.match(
    fora(externo(), [atual({ origem: null, prato: false })]),
    /preparo/,
  );
  assert.equal(fora(externo({ impedimento: "Motivo X" })), "Motivo X");
});

test("dois itens da origem com o mesmo nome não disputam o cadastro", () => {
  const { itens } = planejarImportacao(
    [externo(), externo({ origem: "cardapioweb:101" })],
    [],
  );
  assert.deepEqual(
    itens.map((i) => i.situacao),
    ["NOVO", "FORA"],
  );
});

test("produto importado antes e que saiu de venda na origem é avisado", () => {
  const plano = planejarImportacao(
    [],
    [
      atual(),
      atual({ fichaId: "f2", origem: null, nome: "Manual" }),
      atual({ fichaId: "f3", origem: "cardapioweb:9", ativo: false }),
    ],
  );
  assert.deepEqual(plano.sairam, ["Pizza Grande"]);
});
