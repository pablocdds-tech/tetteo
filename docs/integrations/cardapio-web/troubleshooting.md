# Solução de problemas

Tudo abaixo é visto em **Configurações › Cardápio Web › Monitoramento**.

| Sintoma                             | Causa provável                                               | O que fazer                                                                                                    |
| ----------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Situação "Parada"                   | Token recusado (401) ou loja diferente da vinculada          | Conferir a credencial e conectar de novo                                                                       |
| "Precisa de atenção" sem erro       | Evento com falha, envio em revisão ou divergência aberta     | Abrir Monitoramento e resolver o item                                                                          |
| Nenhum webhook recebido             | URL ou token diferentes; webhook pausado após 15 falhas      | Conferir no portal; app da Store: pedir reativação ao suporte. A consulta automática continua trazendo pedidos |
| Erro `limite`                       | HTTP 429 ou cota interna (80% do oficial)                    | Aguardar; a loja pausa 3 minutos sozinha                                                                       |
| Erro `escopo`                       | Aplicativo sem a permissão                                   | Pedir a permissão ao suporte e usar "Atualizar permissões" na loja                                             |
| Erro `contrato`                     | Resposta fora do formato esperado                            | Guardar o horário e avisar quem mantém o sistema                                                               |
| Pedido não aparece no PDV           | Modo Observação, ou "Mostrar na gestão de pedidos" desligado | Ajustar em Configurações                                                                                       |
| Envio "sem confirmação, conferindo" | Resposta do envio não chegou                                 | Nada: a fila confere na Cardápio Web antes de tentar de novo                                                   |
| Envio "aguardando revisão"          | Não foi possível confirmar nem localizar o pedido            | Olhar o portal da Cardápio Web; vincular na divergência ou usar "Conferir e tentar de novo"                    |
| Envio "recusado"                    | Dados inválidos (motivo na tela)                             | Corrigir a causa e lançar o pedido manualmente                                                                 |
| Divergência "sem vínculo"           | Pedido de integração chegou sem envio correspondente         | Vincular ao pedido do Tetteo ou marcar "É outro pedido"                                                        |
| Divergência "lacuna"                | Sincronização parada por mais de 24 horas                    | Conferir a importação criada para o período e os pedidos que estavam abertos                                   |
| Importação parada                   | Limite de 5 consultas por minuto do histórico                | Aguardar; ela continua sozinha                                                                                 |

Os registros de auditoria (`CardapioWeb…`) mostram quem mudou o quê. Nenhum
deles guarda credencial, telefone ou endereço.
