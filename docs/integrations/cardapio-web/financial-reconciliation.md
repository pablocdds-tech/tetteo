# Financeiro e conciliação

## Situação

A integração **não gera** recebível, baixa de estoque nem impressão a partir
de pedidos da Cardápio Web. As capacidades existem na configuração, marcadas
como "ainda não disponível", e não podem ser ligadas.

## Por quê

Hoje cada fonte alimenta uma coisa só, e por isso não há venda contada duas
vezes:

| Fonte         | Registro                               | Alimenta                      |
| ------------- | -------------------------------------- | ----------------------------- |
| Saipos        | `SaiposVenda`                          | Painéis de vendas e clientes  |
| Cardápio Web  | `cardapioweb_pedido`, `PedidoRecebido` | Gestão de pedidos (sem venda) |
| PDV do Tetteo | `PdvVenda`                             | Caixa, estoque e recebíveis   |

O mesmo pedido da Cardápio Web também chega à Saipos (origem "Cardápio Web"),
e um pedido de iFood pode aparecer nas duas. A Saipos não guarda o número do
pedido na Cardápio Web, então não há chave comum para casar os dois registros.
Criar venda no Tetteo a partir do pedido recebido dispararia estoque, caixa e
recebível imediatamente, por cima do que a Saipos já registra.

## O que precisa ser decidido antes

1. Para cada unidade e canal, qual sistema registra a venda, e a partir de
   que data (a virada da Saipos).
2. Como tratar pagamento online, vale e repasse de marketplace: o financeiro
   do PDV só conhece dinheiro, Pix, débito e crédito.
3. Conta, empresa (CNPJ) e prazo de cada forma, como já existe para o PDV.

## O que já está pronto para essa etapa

- `gerencial.totais`, `descontos` e `pagamentos` separam bruto, descontos,
  taxas, forma e situação do pagamento. Pago não é liquidado: a situação do
  pagamento é guardada como veio.
- `gerencial.origemComercial` permite excluir marketplace de qualquer soma.
- Chave sugerida para o recebível, no padrão do financeiro:
  `cardapioweb:<loja>:<pedido>:<forma>`.
- A importação histórica nunca cria venda, estoque ou recebível.

Os endpoints financeiros da Cardápio Web (`/financial/*`) não são usados, e o
Tetteo nunca cria lançamento lá.
