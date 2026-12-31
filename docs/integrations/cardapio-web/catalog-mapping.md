# De-para

## Produtos e complementos

O vínculo é o código de origem gravado na importação do cardápio
(`PdvProduto.origem = cardapioweb:<item>`), nunca o nome. A conferência e a
importação ficam em **PDV › Catálogo › Importar** (ver `docs/cardapioweb.md`):
mostram o que é novo, o que mudou de preço e o que fica de fora, e só gravam
depois da confirmação. A aba Mapeamentos da integração mostra quantos produtos
do PDV têm vínculo.

A escrita no catálogo da Cardápio Web (criar ou alterar itens) não foi feita.
É uma segunda etapa, com permissão própria e prévia das alterações; produtos do
tipo combo não podem ser criados pela API.

## Formas de pagamento

**Ler formas de pagamento e entregadores** consulta a loja e guarda a lista. O
de-para liga cada forma do PDV (dinheiro, Pix, crédito, débito) a um método da
loja. A tela sugere pelo tipo, mas nada é vinculado sem salvar. Vale, fiado e
pagamento online não têm forma equivalente no PDV hoje.

## Entregadores

Só com conexão OAuth e permissão de entregadores. Liga o entregador do PDV ao
da Cardápio Web; com "Informar o entregador" ligado, o entregador atribuído no
PDV é associado ao pedido enviado.

## Categorias, empresas e canais

Categorias acompanham os produtos na importação. Empresa (CNPJ) e canal de
venda não têm de-para próprio: a unidade do Tetteo é ligada a uma loja da
Cardápio Web na conexão, e o canal é preservado como veio.
