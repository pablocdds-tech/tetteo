# Regras de negócio

## Confirmadas na referência

| #   | Regra                                                                                                                                                              | Evidência                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| R01 | Status "Aberto agora" enquanto o salão funciona; "Só delivery agora" quando só o delivery está no horário (antes de abrir o salão ou depois de fechar)             | Relógio simulado: 16h50, 20h00, 00h30                      |
| R02 | O turno que passa da meia-noite vale até o fim, na madrugada do dia seguinte                                                                                       | 00h30 com fechamento à 01h00                               |
| R03 | Fechada, mostra a próxima abertura: "Delivery abre às 16h45" quando o delivery abre antes do salão; senão "Abre às…"; em outro dia, "amanhã às" ou o dia da semana | 15h00 e 01h30                                              |
| R04 | Em dia fechado para todas as lojas: "Fechado hoje" e "Voltamos <dia> às <hora>"                                                                                    | 31/12                                                      |
| R05 | Véspera de dia fechado funciona normalmente, inclusive na madrugada                                                                                                | 30/12 às 23h                                               |
| R06 | Aviso "Fechamos em …" lista os fechamentos dos próximos 15 dias, sem contar hoje                                                                                   | Cartão aberto                                              |
| R07 | A primeira loja em funcionamento, na ordem cadastrada, vem aberta                                                                                                  | Todos os cenários                                          |
| R08 | Nota do topo = média pesada pelo número de avaliações; total = soma                                                                                                | 4,9 e 6.761 conferem com as quatro lojas                   |
| R09 | Avaliações: só 4 e 5 estrelas com texto; mais recentes primeiro; uma de cada loja no começo                                                                        | Código da página e ordem observada                         |
| R10 | Indicadores só aparecem com loja aberta e quando a fonte manda mostrar                                                                                             | Loja fechada e loja sem dado                               |
| R11 | Origem da visita: `o`, depois `utm_source`, depois o site de onde veio, senão "direto"                                                                             | `?o=site` → site; `?utm_source=ig` → ig; sem nada → direto |
| R12 | Parâmetros de campanha não mudam conteúdo nem destinos                                                                                                             | Mesmo HTML nas três URLs                                   |
| R13 | Sugestão: nome com 2 ou mais caracteres e texto com 5 ou mais                                                                                                      | Validação local executada                                  |
| R14 | Selo de destaque: a fala do mascote cita os serviços que só aquela loja tem                                                                                        | Fala observada                                             |

## Inferidas

| #   | Hipótese                                                                                                                           | Deduzida de                   | Como confirmar                   |
| --- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | -------------------------------- |
| H01 | "Na sua casa" não é a soma de cozinha e entrega (8 + 10 ≠ 21)                                                                      | Valores exibidos              | Só com acesso à origem dos dados |
| H02 | A fonte dos tempos esconde o dado quando não sai pedido há 30 min, e troca a média da hora pela do dia quando a hora passa da meta | Comentários no código público | Observar em horário de movimento |
| H03 | Os comentários exibidos vêm das avaliações do Google, 2 por loja                                                                   | Resposta pública da página    | —                                |
| H04 | Sugestões repetidas são freadas no servidor                                                                                        | Mensagem prevista no código   | Não testável sem enviar          |

## Propostas próprias (não existem na referência)

Ordem de prioridade do motor de funcionamento, da mais forte para a mais fraca:

1. **Pausa manual** da loja, com mensagem e validade opcional.
2. **Data especial da loja**: fechamento excepcional ou horário diferente naquele dia (abertura extraordinária).
3. **Dia fechado para todas as lojas**.
4. **Horário semanal**.

Outras propostas:

| #   | Regra                                                                                                                                                                                                                                                                                             |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P01 | Vários intervalos por dia e por serviço (almoço e jantar)                                                                                                                                                                                                                                         |
| P02 | Retirada como terceiro serviço, com "Só retirada agora"                                                                                                                                                                                                                                           |
| P03 | Fuso horário por loja                                                                                                                                                                                                                                                                             |
| P04 | Horário inválido nunca abre a loja                                                                                                                                                                                                                                                                |
| P05 | O status se atualiza sozinho a cada 30 s                                                                                                                                                                                                                                                          |
| P06 | Indicadores: só delivery; ignora cancelados e agendados; média móvel de 60 min pelo horário em que o pedido ficou pronto; amostra mínima de 3; descarta tempos negativos ou acima de 180 min; some se o último pedido pronto tem mais de 30 min; "Entrega" e "Na sua casa" só com amostra própria |
| P07 | Rótulo do quadro segue a natureza do dado: "Ao vivo agora", "Previsão da casa" ou "Demonstração"                                                                                                                                                                                                  |
| P08 | Mensagens do mascote configuráveis: gatilho, prioridade, duração, repetição mínima, loja, seção, horário e período                                                                                                                                                                                |
| P09 | Sugestão: no máximo 3 por origem a cada 10 minutos; registro com status "nova" e campo de resposta                                                                                                                                                                                                |
| P10 | Clique em pedir é registrado como `order_click`; não existe evento de venda e nenhum clique é contado como pedido                                                                                                                                                                                 |
| P11 | WhatsApp com mensagem inicial configurável por loja                                                                                                                                                                                                                                               |
