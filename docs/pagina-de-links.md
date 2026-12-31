# Página de links

O endereço da bio do Instagram. O cliente vê se a loja está aberta, pede, acha o caminho e
deixa uma sugestão. A equipe edita tudo em **Página de links**, no menu do Tetteo.

## Duas portas

| Quem    | Onde                                      | Login |
| ------- | ----------------------------------------- | ----- |
| Cliente | `APP_LINKS_URL` (precisa ser `links.…`)   | Não   |
| Equipe  | `/pagina-de-links`, no endereço do Tetteo | Sim   |

No endereço do cliente só existe a página, as fotos dela, o envio de sugestão, a contagem de
toques e os tempos. Login, telas e as outras rotas respondem 404 (`src/proxy.ts`). Sem a
variável, o endereço não abre nada.

## Permissões

- `links.ver`: ver o conteúdo, a prévia, as visitas e as sugestões.
- `links.editar`: editar, publicar, tirar do ar, enviar imagem e arquivar sugestão.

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

## O que é guardado

Nome e texto da sugestão. Dos toques, só a soma por dia: nada identifica quem visitou.

## Mudança em andamento

A versão que está em `links.vitalianopizzaria.com.br` ainda é a aplicação separada, em
`servicos/pagina-de-links`. Faltam reservas, avisos, lembretes e candidaturas; só depois
deles o endereço passa para o Tetteo e a aplicação separada é desligada.
