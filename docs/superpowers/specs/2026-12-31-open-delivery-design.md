# Open Delivery, etapa 1: receber pedidos de aplicativos

Decisões do dono em 31/12/2026:

1. O Tetteo deve receber pedidos de aplicativos **e** chamar entregadores pelo
   padrão. São duas etapas; esta é a primeira. A segunda (logística) terá
   desenho próprio.
2. Nenhum aplicativo foi escolhido ainda: "só deixar pronto".
3. O pedido entra **direto na cozinha, com aceite automático**, e vira venda.

Contrato: Open Delivery **1.7.1** (`https://abrasel-nacional.github.io/opendelivery/`,
lido em 31/12/2026). O Tetteo ocupa o papel de **Software Service**. A versão
2.0 ainda é candidata e fica de fora.

## O que cada lado hospeda

O padrão não tem servidor. O aplicativo (Ordering Application) hospeda o token,
os eventos, o detalhe do pedido e as ações. O Tetteo hospeda duas rotas por
conexão:

| Rota do Tetteo                                   | Quem chama | Proteção                                 |
| ------------------------------------------------ | ---------- | ---------------------------------------- |
| `GET /api/opendelivery/<conexao>/v1/merchant`    | aplicativo | cabeçalho `X-API-KEY`                    |
| `POST /api/opendelivery/<conexao>/v1/newEvent`   | aplicativo | `X-App-Signature` (HMAC-SHA256 do corpo) |
| `GET /api/opendelivery/<conexao>/foto/<arquivo>` | aplicativo | só fotos da vitrine daquela unidade      |

`<conexao>` é o UUID da conexão (um aplicativo em uma unidade).

O Tetteo chama, no aplicativo: `POST /oauth/token`, `GET /v1/orders/{id}`,
`POST /v1/orders/{id}/confirm|readyForPickup|dispatch|delivered|requestCancellation|acceptCancellation|denyCancellation`
e, quando a conexão usa consulta, `GET /v1/events:polling` e
`POST /v1/events/acknowledgment`.

## Camadas

As regras de importação do `eslint.config.mjs` valem: conector não importa
módulo, módulo não importa conector. A ligação fica em `_costura`.

- `src/connectors/opendelivery/` — protocolo e tabelas próprias.
- `src/modules/pdv/services/pedidos-aplicativo.ts` — o que o PDV oferece a
  qualquer aplicativo, sem saber de Open Delivery.
- `src/app/api/opendelivery/_costura/` — junta os dois e roda o relógio.
- `src/app/(shell)/configuracoes/integracoes/opendelivery/` — tela.
- `src/app/(shell)/pdv/pedidos-online/` — painel dos pedidos que esperam a equipe.

## Dados (arquivo `prisma/schema/opendelivery.prisma`)

- `OpenDeliveryLoja` — um por unidade. `merchantId` (CNPJ + "-" + UUID, fixo),
  `dados Json` (o que o padrão exige e o Tetteo não tem: razão social,
  descrição, e-mail, endereço estruturado com latitude e longitude, categorias,
  tempo médio de preparo).
- `OpenDeliveryConexao` — um aplicativo em uma unidade: `nome`, `appId?`,
  `baseUrl`, `authBaseUrl?`, `clientId`, `clientSecretCifrado`, `apiKeyHash`,
  `tokenCifrado?`, `tokenExpiraEm?`, `ativa`, `usarPolling`, concessão do
  trabalhador (`concessaoDono`, `concessaoAte`), `ultimoErro`, datas.
- `OpenDeliveryEvento` — caixa de entrada durável, única por
  `[conexaoId, eventId]`.
- `OpenDeliveryPedido` — único por `[conexaoId, orderId]`: `estado`, `motivo`,
  `detalheCifrado` (tem dados do cliente), `resumo Json` (sem dados do
  cliente), `vendaId?`, `statusEnviado?`, `cancelamentoPedido`.
- `OpenDeliveryAcao` — caixa de saída, única por `[pedidoId, tipo]`.

Segredos: AES-256-GCM, chave `OPENDELIVERY_ENCRYPTION_KEY` (64 hex) ou derivada
de `AUTH_SECRET` por HKDF com o rótulo `opendelivery:v1`. A chave de leitura do
cardápio é guardada só como SHA-256 e mostrada uma vez.

### Estados do pedido

`RECEBIDO` → `ACEITO` (venda criada) → `CONCLUIDO`
`RECEBIDO` → `AGUARDANDO_EQUIPE` (não deu para aceitar sozinho; `motivo`)
`AGUARDANDO_EQUIPE` → `ACEITO` (tentar de novo) ou `RECUSADO`
qualquer → `CANCELADO_APP` (o aplicativo cancelou)

## Cardápio (`GET /v1/merchant`)

Montado dos mesmos dados do cardápio próprio: `catalogo`, vitrine, `emFalta`,
horários e pausa de `PdvLojaOnline`, mais `OpenDeliveryLoja.dados`.

- Os identificadores do padrão são UUID. O Tetteo gera UUID v5 estáveis a partir
  de `merchantId + tipo + id interno`. O `externalCode` leva o id interno, e é
  por ele que o pedido volta ao produto.
- Um menu, uma categoria por categoria visível, um `item` e um `itemOffer` por
  produto, um `optionGroup` por grupo de cada produto. Cada opção vira um `item`
  próprio e uma `option` com `maxPermitted: 1`.
- `calculo: MEDIA` vira `priceMethod: AVG`; `SOMA` vira `SUM`.
- Serviços: `DELIVERY` e `TAKEOUT`, conforme a loja aceita. Sem `serviceArea`: a
  taxa do Tetteo é por bairro, e o padrão só descreve raio ou polígono.
- `status: UNAVAILABLE` quando a loja está pausada; produto ou opção em falta
  sai `UNAVAILABLE`.
- Faltando dado obrigatório (endereço, coordenadas, logo…), a rota responde 503
  e a tela lista o que falta. Não se publica documento inválido.
- `TTL` de 600 segundos.

## Pedido

1. `POST /v1/newEvent`: confere tamanho (16 KB), `X-App-MerchantId`, assinatura
   sobre os bytes recebidos e, se cadastrado, `X-App-Id`. Grava o evento e
   responde 204. Repetido responde 204 sem gravar de novo.
2. O relógio (5 s) pega a conexão com concessão de 45 s, como o do Cardápio Web.
3. Evento `CREATED`: busca `GET {baseUrl}/v1/orders/{orderId}` — o endereço vem
   sempre da conexão, nunca do `orderURL` do evento. Confere `merchant.id`.
   Grava o pedido `RECEBIDO` e tenta aceitar.
4. Aceite automático (`registrarPedidoDeAplicativo` no PDV):
   - precisa de caixa aberto; o responsável pela venda é quem abriu o caixa
     (`contextoDeFundo`), com a observação "Aceito automaticamente";
   - cada item volta ao produto pelo `externalCode`; opção com quantidade maior
     que 1, item fracionado ou código desconhecido impedem o aceite;
   - vale o total do aplicativo: frete = taxas `DELIVERY_FEE`; outras taxas e
     preço maior que o do PDV entram em `taxaCentavos`; descontos e preço menor
     entram em `descontoCentavos`. Se a conta não fechar, não aceita;
   - todo pago no aplicativo: venda `CONCLUIDA`, com a forma mais próxima
     (`CREDIT`/`CREDIT_DEBIT` → crédito, `DEBIT` → débito, demais → Pix) e a
     forma real na observação; tudo a pagar na entrega: venda `PENDENTE`; pago em
     parte: `PENDENTE`, com o valor já pago na observação;
   - `chave` da venda = UUID v5 do pedido, então repetir não cria duas vendas.
5. Aceitou: enfileira `confirm`. Não aceitou: `AGUARDANDO_EQUIPE` com o motivo;
   o painel em Pedidos online mostra **Tentar de novo** e **Recusar**.
6. Andamento: o relógio lê o `PdvPedido` da venda e enfileira o que mudou —
   `AGUARDANDO_COLETA` → `readyForPickup`, `SAIU_ENTREGA` → `dispatch`,
   `ENTREGUE` → `delivered` (só se o pedido trouxe `sendDelivered`),
   `CANCELADO` → `requestCancellation`.
7. `ORDER_CANCELLATION_REQUEST`: o painel mostra **Aceitar cancelamento**
   (cancela a venda com a sessão de quem clicou e envia `acceptCancellation`) e
   **Negar** (`denyCancellation`). `CANCELLED`: o painel avisa e oferece
   cancelar a venda.
8. A caixa de saída tenta de novo com espera crescente; 401 renova o token uma
   vez; 4xx de contrato para e mostra o erro; 422 conta como já feito.
9. Conexão com consulta: o relógio chama `events:polling` a cada 30 s, grava e
   confirma os eventos lidos.

### O que foi ajustado na construção

- Ação da caixa de saída ganhou o estado `DISPENSADA`: a equipe viu a falha e
  escolheu deixar assim, e o aviso sonoro para.
- `statusEnviado = "CANCELADO"` em um pedido `CANCELADO_APP` marca que a venda
  já foi cancelada ou que a equipe já viu o aviso.
- Provado em 31/12/2026 no ambiente descartável da VPS: 35 testes com banco
  (PDV, conector e ponta a ponta com o simulador) e as telas abertas em
  navegador sobre a versão compilada.

## Segurança

- Rotas de máquina entram no `proxy.ts` como exceções exatas.
- Endereço do aplicativo: só `https`, sem usuário e senha, sem IP literal de
  rede interna; redirecionamento não é seguido. Em teste, `http://127.0.0.1` é
  aceito quando `NODE_ENV === "test"`.
- Limite por endereço (`freio-por-endereco`) nas três rotas.
- Nada de segredo, token ou dado de cliente em log, auditoria ou `ultimoErro`.
- Permissão nova `configuracoes.opendelivery` para a tela; o painel em Pedidos
  online usa `pdv.vender` e, para cancelar venda, `pdv.cancelar`.
- Toda consulta leva `organizacaoId` e `unidadeId`.

## Limites conhecidos

- Não existe forma de pagamento "aplicativo" no PDV; pedido pago no aplicativo
  aparece como Pix, crédito ou débito.
- Adicional repetido ("2x") e item por peso não cabem no PDV: vão para a equipe.
- Área de entrega não é publicada; quem define o alcance é o aplicativo.
- Agendamento do aplicativo entra como pedido imediato, com o horário na
  observação.
- O ambiente oficial de testes exige conta no portal do Open Delivery; a prova
  desta etapa é feita com um simulador próprio, marcado como teste.

## Como provar

- Testes puros: montagem do cardápio (conferida contra o arquivo oficial do
  contrato), assinatura, mapeamento do pedido, contas do total.
- Testes com banco (na VPS): aviso assinado e adulterado, evento repetido em
  paralelo, aceite com e sem caixa, pago e a pagar, andamento até entregue,
  cancelamento dos dois lados, isolamento entre unidades.
- `tests/opendelivery/simulador.ts`: um aplicativo falso em `127.0.0.1`.
