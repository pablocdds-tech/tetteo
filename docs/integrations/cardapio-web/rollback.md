# Como voltar atrás

## Sem publicar nada

- **Desligar uma capacidade:** Configurações › Cardápio Web › Configurações.
- **Parar de escrever na Cardápio Web:** voltar o modo para Observação ou
  Gestão. Envios na fila ficam parados e nada é reenviado.
- **Parar todo o processamento:** `CARDAPIOWEB_WORKER_ENABLED=false`. O
  webhook continua gravando os eventos; nada é perdido.

## Voltando o código

A migração só acrescenta tabelas e colunas com valor padrão. A versão anterior
do código funciona com o banco novo: ela ignora o que não conhece. Não é
preciso (nem recomendado) desfazer a migração.

Atenção ao voltar o código: a versão anterior mostra no PDV todo pedido de
produção, sem olhar o modo. Uma unidade que estava em Observação passaria a
ver os pedidos na gestão de pedidos.

## Remover as tabelas

Só se for decidido abandonar a entrega, em janela própria e com cópia de
segurança. `cardapioweb_saida` pode conter corpo de pedido cifrado; as demais
não guardam dado pessoal. Nunca usar `migrate reset` em produção.
