# Testes

Quatro níveis, que não se substituem.

## 1. Unidade (sem banco, sem rede) — executados

`npm test` (parte de `npm run check`). Os da integração:
`npx tsx --test "src/connectors/cardapioweb/*.test.ts"`.

| Arquivo                        | Cobre                                                                                                                                                                                          |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `status.test.ts`               | Ações oficiais, estados finais, regressão, menor caminho, marco já alcançado                                                                                                                   |
| `modos.test.ts`                | Observação como padrão, modo como teto, efeitos não construídos                                                                                                                                |
| `tentativas.test.ts`           | Espera com variação, disjuntor, classificação de falhas, classes e janela de cota                                                                                                              |
| `pedido-saida.test.ts`         | Corpo do exemplo oficial, meio a meio, gratuito, pagamento dividido, troco, regras de recusa                                                                                                   |
| `gerencial.test.ts`            | Frações, ausência de dados pessoais, descontos, origem comercial, retirada, agendado, cancelado, item sem vínculo; cliente HTTP em 201, 204, 400, 401, 403, 404, 422, 429, 503 e falha de rede |
| `webhook.test.ts` (já existia) | Webhook válido, inválido, duplicado, limites, OAuth e PKCE                                                                                                                                     |

Os exemplos são sintéticos (`fixtures.ts`), no formato do contrato oficial.

## 2. Com banco (PostgreSQL de teste) — executados na VPS

`npm run test:integracao` exige banco com `_test` no nome. Por regra do dono,
esses testes rodam na VPS, não em banco no computador. Em 31/12/2026 rodaram
no ambiente descartável da VPS (rede própria, sem acesso ao banco da loja),
sobre um banco copiado do modelo já migrado:

- a migração `20261231230000_cardapioweb_integracao` aplicou sem erro por
  cima do estado anterior (`prisma migrate deploy`);
- `saida.integracao.ts` (novo, 10 cenários): Observação sem cartão e Gestão
  com cartão; envio criado uma vez e retorno por webhook sem segundo cartão;
  webhook antes da resposta; resposta perdida depois do envio; processo
  interrompido no meio do envio; "já existe" sem localizar; erro 422 e limite
  429; importação histórica repetida, com pausa; isolamento entre unidades;
  mudança de modo com permissão, versão e auditoria;
- `recebimento.integracao.ts` e `src/app/cardapioweb-pdv.integracao.ts`
  (já existiam, 10 cenários), ajustados para ligar o modo Gestão.

Os 20 cenários passaram. O fornecedor é simulado nesses testes: eles provam o
comportamento do Tetteo, não o da Cardápio Web.

Ainda sem cenário com banco: sincronização de status e de entregador (exige
montar uma venda completa do PDV) e o recebimento por OAuth.

## 3. Sandbox — só leitura

Em 31/12/2026, com a chave pública de testes da documentação oficial, foram
consultados loja, pedidos, detalhe de três pedidos, formas de pagamento e
histórico. Todas as respostas passaram nos leitores do conector. Nada foi
criado, aceito, cancelado ou alterado.

Falta provar em Sandbox, com o aplicativo OAuth:

1. fluxo OAuth completo e renovação de token;
2. webhook do aplicativo (`CARDAPIOWEB_WEBHOOK_TOKEN`);
3. `POST /orders` com Bearer (a documentação diverge sobre a autenticação);
4. se o detalhe devolve a referência enviada (`external_order_id`);
5. as ações de status e de quais status `dispatch` e `finalize` partem;
6. como a Cardápio Web mostra opções com preço zero;
7. se a Cardápio Web ou a Saipos imprimem ou produzem sozinhas ao receber um
   pedido criado por API.

## 4. Produção

Nenhum teste. Nenhum pedido fictício, cancelamento ou alteração de cardápio.

## Cenários pedidos e onde estão

| Cenário                                                                             | Nível hoje                                                                         |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| OAuth, renovação, credencial expirada, escopo insuficiente                          | Unidade e banco (simulado); falta Sandbox                                          |
| Webhook válido, inválido, duplicado, fora de ordem                                  | Unidade e banco (simulado)                                                         |
| Entrega, retirada, agendado, cancelado                                              | Unidade; leitura real no Sandbox (entrega)                                         |
| Meio a meio, borda, adicionais, desconto, entrega gratuita                          | Unidade                                                                            |
| Pagamento dividido e com troco                                                      | Unidade                                                                            |
| Pedido criado pelo Tetteo, 422, 429, API indisponível                               | Unidade (cliente e regras)                                                         |
| Retorno por webhook, webhook antes da resposta, tempo esgotado após envio, reinício | Código pronto; **sem teste automatizado**                                          |
| Importação histórica repetida, recuperação após parada longa                        | Código pronto; **sem teste automatizado**                                          |
| Isolamento entre empresas                                                           | Banco (cenários antigos); falta para as tabelas novas                              |
| Simultâneo com a Saipos, sem duplicidade financeira nem de impressão                | Garantido por não gerar financeiro, estoque nem impressão; falta prova operacional |
| Produto não mapeado                                                                 | Unidade                                                                            |
