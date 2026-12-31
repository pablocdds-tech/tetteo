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

| #   | Regra                                                                                                                                                                                                                                                                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P01 | Vários intervalos por dia e por serviço (almoço e jantar)                                                                                                                                                                                                                                                                                           |
| P02 | Retirada como terceiro serviço, com "Só retirada agora"                                                                                                                                                                                                                                                                                             |
| P03 | Fuso horário por loja                                                                                                                                                                                                                                                                                                                               |
| P04 | Horário inválido nunca abre a loja                                                                                                                                                                                                                                                                                                                  |
| P05 | O status se atualiza sozinho a cada 30 s                                                                                                                                                                                                                                                                                                            |
| P06 | Indicadores: só delivery; ignora cancelados e agendados; média móvel de 60 min pelo horário em que o pedido ficou pronto; amostra mínima de 3; descarta tempos negativos ou acima de 180 min; cada tempo some se o último pedido pronto (cozinha) ou entregue (entrega e casa) tem mais de 30 min; "Entrega" e "Na sua casa" só com amostra própria |
| P07 | Rótulo do quadro segue a natureza do dado: "Ao vivo agora", "Previsão da casa" ou "Demonstração"                                                                                                                                                                                                                                                    |
| P08 | Mensagens do mascote configuráveis: gatilho, prioridade, duração, repetição mínima, loja, seção, horário e período                                                                                                                                                                                                                                  |
| P09 | Sugestão: no máximo 3 por origem a cada 10 minutos; registro com status "nova" e campo de resposta                                                                                                                                                                                                                                                  |
| P10 | Clique em pedir é registrado como `order_click`; não existe evento de venda e nenhum clique é contado como pedido                                                                                                                                                                                                                                   |
| P11 | WhatsApp com mensagem inicial configurável por loja                                                                                                                                                                                                                                                                                                 |

### Reservas (todas propostas)

| #    | Regra                                                                                                                                                        |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| RS01 | Mesas, lugares, ambientes e quais mesas se juntam vêm da configuração de cada unidade (as 30 mesas do Vitaliano são dado de exemplo)                         |
| RS02 | Horários de chegada: janela própria por dia da semana ou, sem ela, do abrir do salão até o último horário em que cabe a ocupação inteira                     |
| RS03 | Dia fechado e data especial fechada não têm horário; data especial com horário próprio muda os horários                                                      |
| RS04 | Alocação: a menor mesa em que o grupo cabe; senão, mesas vizinhas unidas com menos lugares sobrando (até 4 mesas)                                            |
| RS05 | A mesa só volta a ficar livre depois do tempo de ocupação mais a folga entre reservas                                                                        |
| RS06 | Limite de pessoas com reserva ao mesmo tempo, somando todas as mesas                                                                                         |
| RS07 | Bloqueio de horário ou de dia inteiro pela loja                                                                                                              |
| RS08 | Antecedência mínima no mesmo dia e antecedência máxima em dias                                                                                               |
| RS09 | Grupo acima do máximo é encaminhado ao WhatsApp da loja                                                                                                      |
| RS10 | O mesmo WhatsApp não segura dois horários no mesmo dia                                                                                                       |
| RS11 | Conferência de vaga e gravação sob a mesma trava: a última mesa não é dada duas vezes                                                                        |
| RS12 | Status: solicitada, confirmada, cancelada, compareceu, não compareceu. Cancelada e não compareceu liberam a mesa. Cada mudança entra no histórico da reserva |
| RS13 | O cliente cancela só reserva em aberto e antes do horário                                                                                                    |
| RS14 | Tolerância de atraso e tempo de mesa aparecem nos combinados, que o cliente precisa aceitar                                                                  |

### Candidaturas (todas propostas)

| #    | Regra                                                                                |
| ---- | ------------------------------------------------------------------------------------ |
| CD01 | Obrigatórios: nome, WhatsApp, ao menos um cargo, ao menos um turno e o consentimento |
| CD02 | Cargos e turnos aceitos são só os da configuração                                    |
| CD03 | Currículo opcional, PDF ou Word, até 5 MB, conferido pelo conteúdo                   |
| CD04 | O consentimento é gravado com data, hora e o texto aceito                            |
| CD05 | No máximo 3 candidaturas por hora da mesma origem                                    |
| CD06 | Não existe leitura pública de candidaturas nem de currículos                         |

### Painel da loja (todas propostas)

| #    | Regra                                                                                                                                                                          |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| PN01 | Três papéis: reservas, candidaturas e sugestões. Cada área só aparece e só responde para quem tem o papel                                                                      |
| PN02 | Recebida pode ser confirmada ou cancelada; confirmada pode virar compareceu, não compareceu ou cancelada; compareceu e não compareceu trocam entre si; cancelada não muda mais |
| PN03 | Bloqueio criado no painel vale na hora para o site; sem horário, bloqueia o dia inteiro; não cancela reservas já feitas; o motivo é só da equipe                               |
| PN04 | Excluir candidatura apaga o registro e o currículo, e exige marcar uma confirmação                                                                                             |
| PN05 | Baixar currículo exige sessão e o papel de candidaturas; cada download é registrado                                                                                            |
| PN06 | Depois de 5 senhas erradas para um usuário, ou 10 de uma mesma origem, em 10 minutos, o login é recusado; um acerto zera a contagem do usuário                                 |
| PN07 | Usuário removido da configuração perde o acesso no pedido seguinte, mesmo com cookie válido                                                                                    |

### Edição de conteúdo (todas propostas)

| #    | Regra                                                                                                                                                            |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CT01 | Papel próprio (conteudo); a rota de publicação recusa quem não tem o papel e pedidos vindos de outro site                                                        |
| CT02 | Links: só `https://`, `http://` ou caminho do próprio site; links de pedido, mapa e Instagram precisam ser endereços completos; posts só do instagram.com        |
| CT03 | Horário pode ser escrito como 18:00-23:00, 18h às 23h ou vários turnos; o que não dá para ler é recusado com o dia e o serviço; turnos sobrepostos são recusados |
| CT04 | Loja só aceita reservas com ao menos uma mesa; mesas com nome único, 1 a 50 lugares e união só com mesas que existem                                             |
| CT05 | Datas especiais sem repetição; "horário diferente" exige horário                                                                                                 |
| CT06 | Falas do mascote só com marcadores que existem; fala de seção exige a parte da página                                                                            |
| CT07 | Vagas ativas exigem ao menos um cargo e o texto de autorização                                                                                                   |
| CT08 | Remover loja exige confirmação e não apaga as reservas já feitas                                                                                                 |
| CT09 | Cada publicação guarda a versão anterior (20 últimas); carregar uma versão antiga a põe no rascunho, para ser vista e publicada como revisão nova                |
| CT10 | Imagens: JPG, PNG ou WebP até 2 MB, conferidas pelo conteúdo                                                                                                     |
| CT11 | Toda publicação e todo envio ou remoção de imagem vão para a auditoria                                                                                           |
| CT12 | Salvar grava no rascunho; nada vai ao ar até alguém publicar. O painel mostra o que muda, em lista                                                               |
| CT13 | O rascunho só aparece em prévia, para quem tem sessão com o papel de conteúdo; o público vê sempre o publicado                                                   |
| CT14 | Na prévia nada é enviado nem medido                                                                                                                              |
| CT15 | Rascunho igual ao que está no ar não vira publicação; rascunho feito sobre uma revisão que já mudou é ignorado                                                   |

### Avisos por WhatsApp (todas propostas)

| #    | Regra                                                                                                                                                      |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AV01 | Reserva criada: avisa o cliente (recebida) e a loja (nova reserva)                                                                                         |
| AV02 | Confirmada no painel: avisa o cliente. Cancelada no painel: avisa o cliente. Cancelada pelo cliente: avisa a loja                                          |
| AV03 | Marcar presença ou falta não envia mensagem                                                                                                                |
| AV04 | Cada aviso sai uma vez por reserva; enviado e incerto contam como enviados                                                                                 |
| AV05 | Aviso que com certeza não saiu pode ser reenviado pelo painel; o incerto, só por decisão de uma pessoa; o enviado, nunca                                   |
| AV06 | Cada aviso pode ser desligado e ter texto próprio no painel de conteúdo; marcador inexistente é recusado                                                   |
| AV07 | Para o cliente vai só o primeiro nome; quebras de linha no nome são removidas do texto                                                                     |
| AV08 | O aviso da loja vai para o WhatsApp cadastrado da unidade; sem número, registra que não foi enviado                                                        |
| AV09 | Na prévia nada é enviado (a reserva nem é criada)                                                                                                          |
| AV10 | Lembrete na véspera: vai para o cliente de reserva confirmada para o dia seguinte (no fuso da loja), feita antes do dia do lembrete, que ainda não recebeu |
| AV11 | O lembrete automático sai da hora configurada (08h a 20h, padrão 10h) até as 21h; fora disso, só pelo botão do painel                                      |
| AV12 | Falhando sempre, o automático tenta três vezes e desiste daquela reserva; o botão do painel ainda tenta                                                    |
| AV13 | O botão "Enviar agora os lembretes de amanhã" respeita todas as outras regras: só confirmadas, só de amanhã, uma vez cada                                  |

### Tempos ao vivo medidos (todas propostas)

| #    | Regra                                                                                                                                             |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| TV01 | Fonte: pedidos do Cardápio Web, só situação e horários. Nome, telefone, endereço, itens e valores não são lidos nem guardados                     |
| TV02 | A hora de cada etapa é a da primeira vez em que o pedido aparece nela: confirmado, pronto, saiu, entregue ou finalizado                           |
| TV03 | Sem "pronto" marcado, a saída vale como limite do tempo de cozinha                                                                                |
| TV04 | "Entrega" (saída até a baixa) e "Na sua casa" (pedido até a baixa) só aparecem se a loja confirmar no painel que dá a baixa quando o pedido chega |
| TV05 | Baixas a 15 s ou menos uma da outra são descartadas: indicam baixa em sequência na tela                                                           |
| TV06 | Média da última hora; com menos de 3 pedidos, média de hoje, dita assim na tela; sem 3 pedidos no dia, nada aparece                               |
| TV07 | Sem leitura do Cardápio Web há mais de 3 minutos, os números somem                                                                                |
