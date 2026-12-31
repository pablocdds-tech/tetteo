# Publicação

Nada desta entrega foi publicado. O código está no ramo
`claude/integracao-cardapio-web`.

## Antes de publicar

1. `npm run check` e `npm run build` sem erro.
2. Testes com banco na VPS (`npm run test:integracao`). Os da integração já
   rodaram lá em 31/12/2026; repita depois de atualizar o ramo com a `main`.
3. Ensaio da migração em cópia do banco: `prisma migrate deploy` aplica
   `20261231230000_cardapioweb_integracao`, que só cria tabelas e colunas e
   grava a configuração "Gestão" para as unidades já conectadas.
4. Revisar o modelo de ameaças (`docs/tetteo-threat-model.md`): a entrega
   acrescenta escrita em sistema externo e novas tabelas com segredo cifrado.

## Ao publicar

A migração roda sozinha na subida do contêiner. O comportamento em produção
não muda: a unidade conectada continua em Gestão, recebendo e mostrando
pedidos; envio, status, aceite e entregador nascem desligados.

## Depois de publicar

1. Abrir Configurações › Cardápio Web e conferir a aba Visão geral.
2. Confirmar que um pedido novo continua chegando à gestão de pedidos.
3. Só então, em Sandbox, seguir a lista de `testing.md` antes de ligar
   qualquer capacidade que escreve na Cardápio Web.
