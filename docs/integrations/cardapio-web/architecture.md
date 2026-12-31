# Arquitetura

## Camadas

```
Cardápio Web ──webhook──▶ /api/cardapioweb/webhook ─▶ cardapioweb_evento (fila de entrada)
     ▲                                                        │
     │ consulta / histórico / ações / criar pedido            ▼
  ClienteCw ◀── worker (a cada 15 s, um dono por loja) ──▶ cardapioweb_pedido (+ gerencial)
     ▲                    │                                   │ modo Gestão ou acima
     │                    ▼                                   ▼
cardapioweb_saida ◀── solicitarEnvioCw            PedidoRecebido ─▶ evento ─▶ PDV
(fila de saída)       (lê o pedido do PDV)
```

O conector é o único que conhece o formato do fornecedor. O resto do Tetteo vê:

- `PedidoRecebido` (`src/lib/pedido-recebido.ts`), a projeção operacional;
- `PedidoParaEnviarCw` (`pedido-saida.ts`), o contrato interno de envio;
- os marcos `ACEITO`, `PRONTO`, `DESPACHADO`, `ENTREGUE`, `FINALIZADO` e
  `CANCELADO` (`status.ts`).

Outro provedor (Saipos, iFood) repete o mesmo desenho em outra pasta de
`src/connectors`, sem tocar na lógica de pedidos.

## Arquivos

| Arquivo                        | Responsabilidade                                                |
| ------------------------------ | --------------------------------------------------------------- |
| `client.ts`                    | Cliente HTTP único: tempo limite, erros padronizados, cota      |
| `servico.ts`                   | OAuth: autorização, PKCE, troca, renovação sob trava, revogação |
| `recebimento.ts`               | Vínculo loja ↔ unidade, gravação do webhook, ativação por OAuth |
| `acesso.ts`                    | Credencial do recebimento (OAuth ou chave), nunca as duas       |
| `worker.ts`                    | Fila de entrada, consulta de recuperação, disjuntor             |
| `saida.ts`                     | Fila de saída (criar pedido) e sincronização de status          |
| `historico.ts`                 | Importação histórica                                            |
| `status.ts`                    | Máquina de estados e plano de ações                             |
| `modos.ts`, `configuracao.ts`  | Modos, capacidades, cota persistida                             |
| `pedido-saida.ts`              | Montagem e validação do corpo de criação                        |
| `pdv-leitura.ts`               | Leitura do pedido do PDV para envio                             |
| `gerencial.ts`                 | Resumo gerencial sem dados pessoais                             |
| `mapeamentos.ts`               | De-para de pagamentos e entregadores                            |
| `divergencias.ts`, `painel.ts` | Revisão manual, monitoramento, reprocessamento                  |
| `tentativas.ts`                | Espera com variação, classificação de falhas, classes de cota   |

## Tabelas (migração `20261231230000_cardapioweb_integracao`, só acréscimos)

| Tabela                     | Para quê                                           | Chave única                                        |
| -------------------------- | -------------------------------------------------- | -------------------------------------------------- |
| `cardapioweb_configuracao` | Modo e capacidades                                 | organização, unidade, ambiente                     |
| `cardapioweb_vinculo`      | Pedido do Tetteo ↔ pedido remoto                   | recebimento + referência / orderId / pedido do PDV |
| `cardapioweb_saida`        | Fila de saída (corpo cifrado, apagado ao concluir) | recebimento + chave                                |
| `cardapioweb_mapeamento`   | De-para                                            | unidade, ambiente, loja, tipo, chave               |
| `cardapioweb_importacao`   | Importação histórica                               | —                                                  |
| `cardapioweb_divergencia`  | Revisão manual                                     | recebimento + chave                                |
| `cardapioweb_execucao`     | Histórico de consultas (7 dias)                    | —                                                  |
| `cardapioweb_cota`         | Janela de uso por classe de limite                 | chave                                              |

Colunas novas: `cardapioweb_recebimento` (`autenticacao`, `conexaoId`,
`falhasSeguidas`, `cadastros`) e `cardapioweb_pedido` (`registro`, `gerencial`).
Todas as tabelas carregam organização e unidade; o id da loja na Cardápio Web
(`merchantId`) nunca é usado como id de unidade.

## Modos de operação

| Modo                | Permite ligar                                                      |
| ------------------- | ------------------------------------------------------------------ |
| Observação (padrão) | Receber, ler catálogo e cadastros, importar histórico              |
| Gestão              | + mostrar os pedidos na gestão de pedidos do PDV                   |
| Operação assistida  | + enviar pedidos, sincronizar status, informar entregador, aceitar |
| PDV principal       | + estoque e impressão (ainda não construídos)                      |

O modo é o teto: capacidade ligada fora do modo não vale. Mudar o modo ou ligar
algo que escreve na Cardápio Web exige permissão total (Diretor) e grava
auditoria com o antes e o depois. Unidades que já recebiam pedidos foram
migradas para Gestão para não mudar o que está em produção.

## Garantias

- **Idempotência de entrada:** `event_id` por recebimento; a consulta gera
  `poll:<hash de pedido + revisão>`; o histórico, `hist:<pedido>`.
- **Idempotência de saída:** `order_id` estável (`tetteo-<pedido do PDV>`),
  um vínculo por pedido, e conferência no fornecedor antes de reenviar.
- **Concorrência:** uma concessão por recebimento no banco (várias instâncias
  não processam a mesma loja); renovação de token sob trava consultiva.
- **Cota:** 80% do limite oficial por classe, gravado em banco.
- **Disjuntor:** falhas seguidas alongam a pausa da loja (30 s a 30 min);
  HTTP 429 pausa 3 minutos.
- **Auditoria:** toda mudança de configuração, vínculo, envio e resolução.
