# Webhooks e recuperação

Rota: `POST /api/cardapioweb/webhook?ambiente=producao|sandbox`. O parâmetro
só diz o ambiente; a autenticação é o cabeçalho `X-Webhook-Token`. Este é o
contrato de **pedidos**; os webhooks de cobrança da CW App Store (assinatura
HMAC) são outro contrato e não são tratados aqui.

## Fluxo

1. Limites de leitura (16 KiB, 1,5 s) e validação do formato do evento.
2. Loja localizada por ambiente + `merchant_id`; token comparado em tempo
   constante (hash do token da loja, ou token do aplicativo se OAuth).
3. Evento gravado em `cardapioweb_evento` com `event_id` único por loja.
4. HTTP 200 só depois da gravação. Falha de banco devolve 503, e a Cardápio
   Web reenvia (até 15 vezes). Evento repetido idêntico devolve 200; mesmo
   `event_id` com conteúdo diferente devolve 409.
5. O worker consulta o detalhe, confere `merchant_id` e grava o pedido.

## Casos tratados

| Caso                             | Tratamento                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------ |
| Evento duplicado                 | Chave única; nada é gravado de novo                                                              |
| Evento fora de ordem ou atrasado | Só o detalhe atual e sua `updated_at` alteram o registro; revisão antiga é ignorada              |
| Reinício do servidor             | Fila em banco; concessão expira em 45 s e outra passagem assume                                  |
| API indisponível                 | Espera exponencial com variação; a loja pausa depois de falhas seguidas                          |
| Evento que falha sempre          | Sai da fila após 12 tentativas (`FALHOU`) e aguarda reprocessamento manual, sem travar os demais |
| Token inválido                   | 401, nada gravado                                                                                |
| Mesas e comandas                 | Chegam uma vez, já encerradas (`ORDER_CREATED` com status final)                                 |
| Pedido de marketplace            | Entra com a origem comercial preservada (`gerencial.origemComercial`)                            |
| Status desconhecido              | Pedido é guardado e abre divergência para revisão                                                |

## Pedido enviado pelo Tetteo que volta por webhook

Um pedido criado pela API volta com canal `integration`.

- Se já existe vínculo com aquele `orderId`: o vínculo é atualizado (sem
  regredir status) e **nenhum cartão novo** é criado.
- Se o webhook chega **antes** da resposta do envio: há um envio do Tetteo em
  andamento e o evento espera (30 s, 1, 2 e 4 min). Quando a resposta chega,
  os eventos daquele pedido são liberados na hora.
- Se depois disso ainda não há vínculo: abre a divergência "pedido criado por
  integração sem vínculo". Uma pessoa decide: é o pedido nº X do Tetteo
  (vincula) ou é outro pedido (entra normalmente). Nunca há união automática
  por valor e horário parecidos.

## Consulta de recuperação

A cada minuto por loja, com `updated_since` = cursor − 2 minutos. O cursor só
avança depois do lote gravado. Sem cursor, ou com cursor mais velho que 23
horas, a consulta cobre as últimas 8 horas; nesse caso o intervalo perdido é
registrado como divergência "lacuna" e, com o histórico ligado, uma importação
do período é criada (ela só devolve concluídos e cancelados: pedidos que
ficaram abertos durante toda a parada precisam de conferência manual).
