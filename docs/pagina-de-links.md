# Página de links

O endereço da bio do Instagram. O cliente vê se a loja está aberta, pede, acha o caminho e
deixa uma sugestão. A equipe edita tudo em **Página de links**, no menu do Tetteo.

## Duas portas

| Quem    | Onde                                      | Login |
| ------- | ----------------------------------------- | ----- |
| Cliente | `APP_LINKS_URL` (precisa ser `links.…`)   | Não   |
| Equipe  | `/pagina-de-links`, no endereço do Tetteo | Sim   |

No endereço do cliente só existe a página, as fotos dela, o envio de sugestão, a contagem de
toques, os tempos, as reservas e as candidaturas. Login, telas e as outras rotas respondem 404 (`src/proxy.ts`). Sem a
variável, o endereço não abre nada.

## Permissões

- `links.ver`: ver o conteúdo, a prévia, as visitas e as sugestões.
- `links.editar`: editar, publicar, tirar do ar, enviar imagem, arquivar sugestão e escolher o
  número que envia os avisos.
- `links.reservas`: ver e atender reservas, fechar horário e reenviar aviso.
- `links.candidaturas`: ver candidaturas, baixar currículo e apagar.

As duas últimas precisam também de `links.ver`.

## Conteúdo

Salvar grava um rascunho da unidade; **Publicar** troca o que está no ar e guarda a versão
(últimas 20). Se outra pessoa salvou no meio, o salvamento é recusado. Uma única unidade fica
no ar por vez, porque o endereço é um só.

Imagem só aparece no endereço público se estiver no conteúdo publicado.

## Tempos ao vivo

Médias de cozinha, entrega e "na sua casa", calculadas nos pedidos de entrega do PDV,
inclusive os que chegam do Cardápio Web. A leitura (`src/server/tempos-de-entrega.ts`) não
devolve nome, telefone, endereço, item nem valor.

- Última hora ou, com pouco movimento, média de hoje. Mínimo de 3 pedidos.
- Vale a primeira vez em que o pedido entrou na etapa, não a última atualização.
- Baixas a 15 segundos ou menos uma da outra são descartadas: indicam baixa em sequência.
- Entrega e "na sua casa" só aparecem depois que a equipe confirma, na tela, que a baixa é
  dada quando o pedido chega ao cliente.

## Tempo de entrega, à mão

Em **Página de links → Tempo de entrega**, a equipe toca em Ultra rápida,
Rápida, Prazo mais longo ou Entrega pausada, e a página do cliente muda sozinha na leitura seguinte
(20 s). Não passa por rascunho nem publicação, e pede a permissão
`links.entrega`.

- A escolha vale só no dia de trabalho, que vira às 5h. Esquecida, volta para Rápida.
- Some com a loja fechada ou fora do horário de delivery.
- O cliente recebe o tempo e a hora da confirmação, nunca quem mudou.
- Fica em `links_pagina.entrega`. Uma ligação futura com o Cardápio Web deve
  escrever ali, por `services/entrega.ts`, para a tela e a página não mudarem.

## Vitrine e botões

- **Vitrine de destaques**: até 12 itens com foto, preço, dias da semana e data
  final. Sem link próprio, o toque leva ao pedido da primeira loja.
- **Botões livres**: até 20. Com mais de uma opção, o toque mostra a lista. Um
  telefone no lugar do endereço vira link de WhatsApp.

Os dois passam por rascunho, prévia e publicação, como o resto do conteúdo.

## Números

**Página de links → Números** mostra visitas, toques para pedir e no WhatsApp, de
onde as visitas vêm e os itens mais tocados, com comparação ao período anterior.

- São somas por dia, sem nada que identifique quem visitou. São toques, não vendas.
- A origem vem de `?o=`, `utm_source` ou do site anterior, e só entra em um
  conjunto fechado: um texto desconhecido vira "Outros".
- Cada **parceiro** tem um link `/?o=<código>`. Encerrar guarda os números já feitos.

## Rastreamento

Pixel da Meta, Google Analytics 4 e Tag Manager, só pelo código público de cada um
(**Conteúdo → Rastreamento**). Passa por rascunho e publicação.

- Nenhum endereço da Meta ou do Google é chamado antes do "Pode" do cliente. A escolha
  fica no aparelho dele e pode ser trocada no fim da página.
- Só a página principal é medida. Reservas e vagas ficam em outros endereços, sem script.
- A coleta automática do Pixel fica desligada. O que o Tag Manager faz depende do que
  for configurado dentro dele.
- "Pedir" usa um evento próprio (`TocouEmPedir`), para não somar com a compra que o
  cardápio possa registrar.
- A API de Conversões (envio pelo servidor) não está feita: exige um token secreto.

## Google e Instagram

**Página de links → Google e Instagram**. Os segredos ficam cifrados em
`links_conexao` e não voltam para a tela.

- **Instagram**: API oficial com login do Instagram, só para a conta da própria casa.
  A cada 6 horas busca perfil e posts e copia as 5 primeiras fotos, porque o endereço
  da Meta vence. O acesso (60 dias) é renovado quando faltam menos de 30. Os posts da
  conta entram no lugar dos colocados à mão, se a opção estiver ligada.
- **Google Maps**: Places API (New). As regras proíbem guardar ou adiantar nota e
  avaliações, então a busca acontece quando o cliente toca, no máximo 30 vezes por dia.
  Passou disso, o botão leva ao Google. Aparecem até 5, na ordem do Google, sem filtro.
  Só o identificador do lugar fica guardado.
- `/privacidade` é pública e exigida pelo Google. Diz só o que estiver ligado.

## Análise

**Página de links → Análise** dá uma nota de 0 a 100 e diz o que fazer primeiro,
pelos últimos 30 dias.

- A nota e os achados saem das regras de `pagina/analise.ts`, iguais para os mesmos
  números. Os limites são referências do Tetteo, não média de mercado.
- Com menos de 50 visitas, só a montagem da página é avaliada.
- A IA (Gemini, `GEMINI_API_KEYS` e `GEMINI_MODELO`) escreve o resumo, o gargalo e
  como resolver. Trecho com número, achado ou endereço fora dos dados, ou sobre o que
  a página não mede (venda, pagamento, mercado), é descartado. O filtro não prova que
  o resto está certo, e por isso a tela diz quem escreveu. Sem achado, ela não é chamada.
  Sem resposta dela, valem os textos das regras.
- Vão para a IA só somas e os achados. Nome de parceiro, de cliente ou da equipe, não.
- No máximo 10 análises por unidade em 24 horas. Pedir exige `links.editar`.

## Reservas

O cliente escolhe pessoas, dia e horário, recebe um código e, com ele e os quatro últimos
números do WhatsApp, acompanha ou cancela. A equipe confirma em **Reservas**.

O salão é um só. A conta de mesas junta as reservas da página com as que o atendimento por
WhatsApp já confirmou, e o atendimento conta as da página enquanto a mesa está ocupada
(`src/server/atendimento-reservas.ts`). A reserva do atendimento não tem mesa marcada: na conta,
ocupa a que seria dada a um grupo daquele tamanho (ou as maiores livres, se ele não couber em
nenhuma junção), na primeira loja com reservas.

As regras (mesas, duração, antecedência) ficam em Conteúdo, dentro da loja. Fechar horário não
mexe em quem já reservou.

## Avisos por WhatsApp

Recebida, confirmada, cancelada e lembrete na véspera para o cliente; nova reserva e
cancelamento para a loja. Saem pelo número escolhido em Conteúdo, entre os de atendimento da
unidade conectados por QR Code. **Número particular nunca aparece nem é usado**, e isso é
conferido de novo a cada envio. Sem número escolhido, nada sai.

- Cada aviso sai uma vez. Resultado incerto só se repete se alguém pedir na tela.
- O lembrete sai da hora configurada até as 21h; o relógio do servidor confere de 5 em 5 minutos.
- O registro guarda tipo, destino e resultado; não guarda telefone nem texto.

## Candidaturas

O currículo (PDF ou Word, até 5 MB) fica em `ARQUIVOS_DIR/curriculos`, fora de
`/api/arquivos`. Só sai como download, e cada abertura vai para a auditoria. Apagar remove a
candidatura e o arquivo de vez.

## O que é guardado

Nome e texto da sugestão; nome, WhatsApp e dados da reserva; o que a pessoa escreveu na
candidatura, com o texto que ela autorizou. Dos toques, só a soma por dia: nada identifica quem visitou.

## Mudança em andamento

`links.vitalianopizzaria.com.br` ainda abre a aplicação separada, em `servicos/pagina-de-links`.
Falta passar o endereço para o Tetteo (`APP_LINKS_URL`), conferir no ar e só então desligá-la.
