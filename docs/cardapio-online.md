# Cardápio online próprio

O cliente abre `https://cardapio.vitalianopizzaria.com.br`, monta o pedido com os
produtos e preços do PDV e envia. O pedido chega em **PDV > Pedidos online**, com
aviso sonoro, e só vai para a cozinha quando alguém aceita. Não há cadastro nem
senha para o cliente, e o Cardápio Web continua funcionando no endereço dele.

O porquê de cada decisão está no
[desenho da primeira versão](superpowers/specs/2026-12-30-cardapio-online-design.md).

## O que o cliente faz

1. Escolhe os itens. Na pizza, tamanho, sabores e borda mudam o desenho e o preço
   na hora. A sacola fica guardada no aparelho.
2. Escolhe entrega ou retirada. Na entrega, a taxa vem do **bairro**, pelas áreas
   de entrega do PDV. Bairro fora das áreas não consegue enviar.
3. Informa nome e WhatsApp e escolhe como paga **na entrega ou na retirada**.
4. Acompanha por um link próprio, que muda sozinho conforme o pedido anda.

## O que a equipe faz

- **Pedidos online** (`pdv.vender`): aceitar, recusar com motivo, pausar os
  pedidos por um tempo e marcar produto ou sabor em falta. O cliente lê o motivo
  da recusa na página do pedido.
- Aceitar exige o caixa aberto. O pedido vira venda **Aguardando pagamento** e
  cartão na cozinha, e a taxa segue a que o cliente viu.
- Se quem aceita também tem `crm.ver` e `crm.editar`, o cliente entra no cadastro,
  ou é ligado ao cadastro que já existe com aquele telefone.
- **Cardápio online** (`pdv.configurar`): dados da loja, horários, dias fechados,
  entrega e pagamento, as mais pedidas, ordem das categorias, fotos e textos, e o
  botão que põe ou tira o cardápio do ar.
- **Trazer do Cardápio Web** usa o mesmo arquivo `.json` da importação de
  produtos. Preenche só o que está vazio e baixa fotos somente do endereço de
  arquivos do Cardápio Web.

O aviso sonoro depende de um clique na página depois de abrir, porque o navegador
não deixa tocar som antes disso. O botão **Ligar o som** aparece enquanto falta.

## Ativação

1. Publicar o código com `APP_CARDAPIO_URL` vazia: nada muda para ninguém.
2. DNS: registro **A**, nome **cardapio**, valor **187.77.35.238** (criado em
   30/12/2026).
3. No aplicativo `web` do Dokploy, acrescentar o domínio
   `cardapio.vitalianopizzaria.com.br`, porta 3000, caminho `/`, HTTPS com
   Let's Encrypt e `passHostHeader`.
4. No ambiente do mesmo aplicativo, definir
   `APP_CARDAPIO_URL=https://cardapio.vitalianopizzaria.com.br` e reimplantar.
5. No PDV, cadastrar os bairros de cada taxa em **Áreas de entrega**, preencher
   **Cardápio online** e publicar.

Os passos 1 a 4 foram feitos em 31/12/2026. No passo 5, loja, horários, vitrine,
fotos e textos já estão preenchidos; faltam os bairros de cada taxa e publicar.

Enquanto o cardápio não é publicado, o endereço mostra que ele ainda não está no
ar. Para voltar atrás, use **Tirar do ar**; sem a variável, o endereço deixa de
existir. Pedidos já aceitos são vendas comuns do PDV e não dependem dele.

## Limites conhecidos

- A taxa é por bairro, não pela distância medida.
- Um só cardápio publicado por instalação.
- Sem Pix automático, cupom, cashback, agendamento nem combo em etapas.
- O preço que o cliente viu vale: se ele mudar antes do aceite, o aceite é
  recusado com explicação, em vez de cobrar outro valor.

## Como testar

Os testes com banco rodam em um ambiente descartável **na VPS** (decisão do dono
em 31/12/2026), nunca no banco da loja:

- rede do Docker própria, sem ligação com a rede do Dokploy;
- PostgreSQL próprio, vazio, que só escuta dentro dessa rede; os nomes dos bancos
  terminam em `_test` e a trava de `scripts/ambiente-de-teste.ts` continua valendo,
  porque o banco e os testes dividem o mesmo `127.0.0.1` isolado;
- limite de memória e de processador, com prioridade abaixo da do sistema;
- loja, clientes e senhas fictícios, sorteados ali; nenhuma chave de integração;
- nenhuma porta aberta na internet.

O caminho completo (montar, enviar, aceitar, recusar, pausar, faltar, configurar)
é percorrido por um navegador dentro do mesmo ambiente, sobre a versão compilada.
