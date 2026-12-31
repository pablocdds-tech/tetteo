# Integração Tetteo + Cardápio Web

A Cardápio Web é um provedor da camada de conectores do Tetteo
(`src/connectors/cardapioweb`). Este diretório documenta a integração inteira;
`docs/cardapioweb.md` continua sendo o passo a passo de conexão para quem opera
e `docs/cardapioweb-api.md` o estudo dos contratos oficiais.

## O que existe

| Capacidade                                   | Situação                                                 |
| -------------------------------------------- | -------------------------------------------------------- |
| Receber pedidos por webhook                  | Em produção (chave da loja); OAuth pronto, sem prova     |
| Consulta de recuperação (polling) com cursor | Em produção                                              |
| Modos de operação e capacidades por unidade  | Construído, testes de unidade e com banco                |
| Registro gerencial do pedido (sem cliente)   | Construído, conferido com respostas do Sandbox           |
| Importação histórica com prévia e pausa      | Construído; leitura do histórico provada no Sandbox      |
| Envio de pedidos do Tetteo (fila de saída)   | Construído, testado com banco; POST sem prova em Sandbox |
| Sincronização de status e de entregador      | Construído; ações ainda sem prova em Sandbox             |
| De-para de pagamentos e entregadores         | Construído                                               |
| Divergências e reprocessamento               | Construído, testado com banco                            |
| Financeiro, estoque e impressão por pedido   | Não construído (decisão pendente, ver abaixo)            |

"Construído" não é "homologado": ver `testing.md` para o que foi provado e onde.

## Leitura por assunto

- `architecture.md`: camadas, tabelas, filas e modos de operação.
- `authentication.md`: OAuth com PKCE, chave legada e token de webhook.
- `endpoints.md`: matriz de operações oficiais e situação de cada uma.
- `webhooks.md`: recebimento, eco de pedidos enviados e eventos fora de ordem.
- `order-mapping.md`: campos do pedido, pizza meio a meio e envio.
- `catalog-mapping.md`: de-para de produtos, pagamentos e entregadores.
- `financial-reconciliation.md`: por que o financeiro ainda não é alimentado.
- `environment.md`, `deployment.md`, `rollback.md`, `troubleshooting.md`, `testing.md`.

## Decisões que dependem do dono

1. Qual sistema registra a venda de cada canal enquanto a Saipos estiver ativa.
   Sem isso, gerar recebível ou baixar estoque pelo pedido da Cardápio Web
   contaria a venda duas vezes. As três capacidades ficam desligadas.
2. De onde vêm as coordenadas do endereço: a Cardápio Web exige latitude e
   longitude para criar pedido de entrega, e o PDV não guarda coordenadas.
3. Cadastro do aplicativo na CW App Store (Sandbox e produção) para receber
   `client_id`, `webhook_token` e a loja de testes.
