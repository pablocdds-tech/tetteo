# Cardápio online próprio: desenho da primeira versão

Decisão do dono em 30/12/2026: ter um cardápio próprio, em
`cardapio.vitalianopizzaria.com.br`, com o pedido caindo no PDV. O Cardápio Web
continua no domínio principal, ligado, até os testes com pedido real terminarem.

## O que entra

1. O cliente abre o endereço, vê os produtos e preços do PDV e monta o pedido.
2. Escolhe entrega (taxa pela área do bairro) ou retirada.
3. Informa nome e WhatsApp, sem criar conta, e como vai pagar **na entrega ou na
   retirada**: dinheiro (com troco), Pix, crédito ou débito.
4. O pedido chega em `/pdv/pedidos-online`, com aviso sonoro em todo o PDV.
   Alguém com `pdv.vender` aceita ou recusa.
5. Aceito, vira venda **Aguardando pagamento** e cartão na cozinha, pelo mesmo
   caminho do balcão. O cliente acompanha por um link próprio.

Ficam para depois: Pix automático, cupom, cashback, agendamento, combos em
etapas, avaliação e origem do pedido por link.

## Decisões

**O pedido espera em uma tabela própria** (`pdv_pedido_online`) até a equipe
aceitar. Ele não é `PdvVenda` antes disso: a venda exige caixa aberto, operador
e baixa de estoque, e nada disso pode ser disparado por alguém sem conta. Também
não é `PedidoRecebido`: aquele caminho é de plataforma que cobra e gerencia por
conta própria, sem venda nem estoque no Tetteo.

**Aceitar é uma transação só.** `finalizarVenda` ganha uma versão que roda dentro
de uma transação já aberta. Aceitar trava o pedido, cria a venda com
`pagamentoPendente`, confere que o total é o que o cliente viu e liga os dois. Se
algo falhar, nada fica pela metade; repetir o clique devolve a mesma venda.

**O preço que o cliente viu é o que vale.** O servidor recalcula tudo ao receber
(o navegador só manda escolhas e o total que mostrou). Se o total não bater, o
cliente é avisado antes de enviar. Se o preço mudar entre o envio e o aceite, o
aceite é recusado com explicação; nunca se cobra outro valor em silêncio. O frete
segue congelado no pedido.

**A taxa vem das áreas do PDV, por bairro.** Medir a distância do endereço exige
um serviço pago de mapas ou a localização do celular, que falha para quem pede de
outro lugar. A área do PDV já é o que o caixa usa e o servidor confere.

**Um cardápio publicado por instalação.** O endereço público é um só; a tabela
garante uma única unidade publicada. Outra unidade não consegue publicar por cima.

**Foto e descrição ficam fora do catálogo** (`pdv_vitrine`), por produto ou pelo
nome do sabor. O mesmo sabor existe em três tamanhos, com identificadores
diferentes: uma foto de Calabresa serve aos três. "Em falta" usa a mesma chave,
então marcar Calabresa pausa o sabor em todos os tamanhos.

**O endereço público só enxerga o cardápio.** No host `cardapio.` o proxy libera
exatamente: a página, o acompanhamento, as fotos da vitrine e duas rotas de API.
Todo o resto responde 404, inclusive o login. Não há cookie nem sessão ali. Nos
outros endereços, as rotas internas do cardápio não abrem.

## Dados

- `pdv_loja_online`: uma por unidade. Publicada, nome, contato, endereço de
  retirada, horários por dia, dias fechados, pausa até, modalidades, formas de
  pagamento, pedido mínimo, tempo de retirada, destaques, ordem e visibilidade
  das categorias, itens em falta, versão.
- `pdv_vitrine`: chave (`produto:<id>`, `opcao:<nome>` ou `loja:logo`), descrição
  e arquivo da foto.
- `pdv_pedido_online`: resumo do pedido, contato, entrega, forma de pagamento,
  valores, estado `NOVO | ACEITO | RECUSADO`, resumo SHA-256 do código de
  acompanhamento, resumo do conteúdo, venda ligada, quem decidiu.

## Regras do recebimento

Loja publicada, aberta agora (horário de `America/Sao_Paulo`, dias fechados e
pausa) e modalidade aceita; itens à venda, visíveis e fora da lista de falta;
opções dentro dos limites do grupo; bairro coberto por área ativa; mínimo
atingido; total igual ao mostrado; troco maior ou igual ao total. O código nasce
no aparelho do cliente e identifica a tentativa: o mesmo código com o mesmo
conteúdo devolve o mesmo pedido, com outro conteúdo é recusado, e uma resposta
perdida não deixa o cliente sem o link.

Contra abuso: limite por endereço de rede, no máximo três pedidos esperando por
telefone e cem por unidade, corpo de até 32 KB, origem conferida.

## Privacidade

O código de acompanhamento tem 256 bits e o banco guarda só o resumo dele. A página
mostra primeiro nome, itens, valores e etapa; nunca telefone ou endereço. Todas
as respostas do acompanhamento saem sem cache e fora dos buscadores. O aviso no
PDV conta os pedidos; endereço e telefone aparecem só em `/pdv/pedidos-online`.

## Visual

A pizza que se monta enquanto o cliente escolhe os sabores é o elemento da
página: metade de cada lado, com o preço mudando junto. O resto fica quieto:
vermelho da marca, fundo claro, tipografia do próprio celular (nenhum arquivo de
fonte para baixar em 4G), alvo de toque de 44 px, 360 px de largura mínima.

## Provas

Testes puros para horário, chaves da vitrine, montagem do cardápio público e
validação do pedido; testes com banco para receber, repetir, aceitar, recusar,
concorrência, isolamento e limite; testes do proxy para o host público; e o
caminho completo no navegador com uma loja fictícia, no celular e no computador.
