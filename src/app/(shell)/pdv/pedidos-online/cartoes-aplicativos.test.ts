import assert from "node:assert/strict";
import test from "node:test";
import { CODIGOS_DE_CANCELAMENTO_OD } from "@/connectors/opendelivery/andamento";
import type { PedidoOdDaEquipe } from "@/connectors/opendelivery/fila";
import { cartoesDeAplicativos, MOTIVOS_DE_RECUSA } from "./cartoes-aplicativos";

const pedido = (troca: Partial<PedidoOdDaEquipe> = {}): PedidoOdDaEquipe => ({
  id: "3f1d5f0a-6d1c-4f57-9a57-6a1b8f0c2d11",
  aplicativo: "Aplicativo Fictício",
  displayId: "A123",
  estado: "AGUARDANDO_EQUIPE",
  motivo: "O caixa está fechado. Abra o caixa e tente de novo.",
  resumo: {
    displayId: "A123",
    modalidade: "ENTREGA",
    itens: [{ nome: "Pizza grande", quantidade: 1, opcoes: ["Marguerita"] }],
    totalCentavos: 7239,
    pagamento: {
      pagoCentavos: 7239,
      pendenteCentavos: 0,
      descricao: "Crédito R$ 72,39 (pago no aplicativo)",
    },
    agendadoPara: null,
  },
  vendaId: null,
  cancelamentoPedido: false,
  recebidoEm: "2026-12-31T21:00:00.000Z",
  acoesComFalha: [],
  ...troca,
});

test("pedido que não foi aceito sozinho mostra o motivo e o resumo", () => {
  const [cartao] = cartoesDeAplicativos([pedido()], []);
  assert.equal(cartao.tipo, "EQUIPE");
  assert.match(cartao.aviso, /caixa está fechado/);
  assert.equal(cartao.modalidade, "Entrega");
  assert.equal(cartao.totalCentavos, 7239);
  assert.match(cartao.pagamento ?? "", /^Pago no aplicativo\. Crédito/);
  assert.equal(cartao.vendaAberta, false);
  assert.equal(cartao.podeDevolver, false);
});

test("pedido de cancelamento vem antes de qualquer outra leitura", () => {
  const [cartao] = cartoesDeAplicativos(
    [
      pedido({
        estado: "ACEITO",
        motivo: null,
        vendaId: "venda-1",
        cancelamentoPedido: true,
        acoesComFalha: [{ tipo: "DISPATCH", erro: "contrato" }],
      }),
    ],
    [{ vendaId: "venda-1", status: "SAIU_ENTREGA", motivoCancelamento: null }],
  );
  assert.equal(cartao.tipo, "CANCELAMENTO");
  assert.equal(cartao.vendaAberta, true);
  // Já saiu da cozinha: ingrediente não volta ao estoque.
  assert.equal(cartao.podeDevolver, false);
  assert.deepEqual(cartao.falhas, [
    "Não consegui avisar o aplicativo que o pedido saiu para entrega: o aplicativo recusou a chamada.",
  ]);
});

test("cancelado pelo aplicativo distingue a venda aberta da já cancelada", () => {
  const cancelado = pedido({
    estado: "CANCELADO_APP",
    motivo: null,
    vendaId: "venda-2",
  });
  const [aberta] = cartoesDeAplicativos(
    [cancelado],
    [{ vendaId: "venda-2", status: "COZINHA", motivoCancelamento: null }],
  );
  assert.equal(aberta.tipo, "CANCELADO");
  assert.match(aberta.aviso, /continua aberta/);
  assert.equal(aberta.podeDevolver, true);
  const [fechada] = cartoesDeAplicativos(
    [cancelado],
    [{ vendaId: "venda-2", status: "CANCELADO", motivoCancelamento: "x" }],
  );
  assert.match(fechada.aviso, /já está cancelada/);
  assert.equal(fechada.vendaAberta, false);
});

test("aviso recusado de vez vira cartão próprio; resumo estranho não derruba", () => {
  const [cartao] = cartoesDeAplicativos(
    [
      pedido({
        estado: "ACEITO",
        motivo: null,
        vendaId: "venda-3",
        resumo: "ilegível",
        acoesComFalha: [{ tipo: "CONFIRM", erro: null }],
      }),
    ],
    [],
  );
  assert.equal(cartao.tipo, "FALHA");
  assert.deepEqual(cartao.itens, []);
  assert.equal(cartao.totalCentavos, null);
  assert.match(cartao.falhas[0], /que o pedido foi aceito/);
  // Nada a decidir: o pedido não aparece.
  assert.deepEqual(
    cartoesDeAplicativos([pedido({ estado: "ACEITO", motivo: null })], []),
    [],
  );
});

test("todo motivo de recusa usa um código que o padrão aceita", () => {
  for (const motivo of MOTIVOS_DE_RECUSA)
    assert.ok(CODIGOS_DE_CANCELAMENTO_OD.includes(motivo.codigo));
});
