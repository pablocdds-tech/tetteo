# Mapeamento de pedidos

## Recebido (Cardápio Web → Tetteo)

Dois registros, com finalidades diferentes:

- **Operacional** (`PedidoRecebido`, só em Gestão ou acima): número, canal,
  etapa, modalidade, agendamento, cliente, endereço, itens, complementos,
  pagamentos e troco. É o que vira cartão no PDV. Segue as permissões do PDV.
- **Gerencial** (`cardapioweb_pedido.gerencial`, sempre): origem comercial,
  canal, marketplace, pedido no canal, quem entrega, mesa, entregador, totais
  (itens, frete, taxa adicional, serviço, descontos, total), descontos com
  categoria, cupom e quem paga, pagamentos com situação, taxa, bandeira e
  troco, e itens com ids, códigos, quantidades e opções. **Sem nome,
  telefone, documento, endereço ou cartão.**

Não são guardados: documento fiscal, número de cartão e coordenadas.

| Conceito                          | Onde fica                                                            |
| --------------------------------- | -------------------------------------------------------------------- |
| Origem comercial da venda         | `gerencial.origemComercial` (`CARDAPIO_WEB`, `IFOOD`, `INTEGRACAO`…) |
| Provedor que transmitiu           | `gerencial.provedor` (sempre `CARDAPIO_WEB`)                         |
| Sistema que opera o pedido        | Modo de operação da unidade                                          |
| Sistema que registra o financeiro | Ainda não definido (ver `financial-reconciliation.md`)               |

## Pizzaria

A Cardápio Web representa a pizza como **um item** com opções em grupos
(sabores, borda, adicionais). O Tetteo preserva essa forma:

- duas metades continuam um item com duas opções; nunca viram duas pizzas;
- `option_group_total_selected_options` dá a fração de cada sabor
  (`fracaoDaOpcaoCw`: 1 de 2 = meia). Sem esse campo a fração é desconhecida e
  o item vai para de-para manual;
- o preço é o que veio registrado em cada opção e no total do item. Nada é
  recalculado por média ou maior preço;
- combos chegam com itens filhos, mostrados como complementos do combo;
- item gratuito (preço zero) e item sem vínculo com o catálogo (`item_id`
  nulo) são aceitos; o segundo é contado em `itensSemVinculo`.

## Enviado (Tetteo → Cardápio Web)

`pedidoDoPdvCw` lê o pedido e a venda do PDV e monta `PedidoParaEnviarCw`;
`montarPedidoCw` valida e gera o corpo. Regras conferidas antes de enviar:

- total do item = (preço unitário + soma das opções por unidade) × quantidade;
- total do pedido = itens + entrega + taxas − descontos;
- soma dos pagamentos = total; de 1 a 5 pagamentos; troco só em dinheiro e
  maior que o valor pago;
- de 1 a 50 itens, até 20 opções por item;
- entrega exige telefone com 11 dígitos, endereço, CEP com 8 dígitos e
  coordenadas; fora da entrega a taxa de entrega é zero;
- data de criação não pode ser futura.

Escolhas desta versão:

- o valor comercial vai inteiro no item e as opções seguem com preço zero.
  Assim a composição (dois sabores, borda) é preservada e o valor cobrado é
  exatamente o do Tetteo, sem refazer a regra de preço do fornecedor;
- `item_id` vem de `PdvProduto.origem` (`cardapioweb:<id>`) e `option_id` do
  id da opção importada (`ext:<grupo>:<opção>`); sem vínculo o item vai só com
  nome e código, e a Cardápio Web permite vincular depois no portal;
- `order_id` = `tetteo-<id do pedido no PDV>`, igual em toda tentativa.

Não são enviados: pedido agendado (a API não aceita), pedido sem pagamento
registrado, pedido com forma de pagamento sem de-para e pedido de entrega sem
coordenadas. Cada recusa aparece com o motivo na tela.

## Status

| Etapa no PDV      | Marco      | Ações na Cardápio Web (a partir de "aguardando")    |
| ----------------- | ---------- | --------------------------------------------------- |
| Cozinha           | ACEITO     | `confirm`                                           |
| Aguardando coleta | PRONTO     | `confirm`, `prepared`                               |
| Saiu para entrega | DESPACHADO | `confirm`, `dispatch`                               |
| Entregue          | ENTREGUE   | entrega: `delivered`; retirada e balcão: `finalize` |
| Cancelado         | CANCELADO  | `cancel`                                            |

O plano sempre parte do status remoto lido na hora e usa o menor caminho. Cada
marco é informado uma vez por pedido. Marco já alcançado não gera chamada;
estado final recusa. Recusa do fornecedor vira divergência, não repetição. O
sentido contrário (cancelado na Cardápio Web) abre divergência: o conector não
altera o pedido do PDV.
