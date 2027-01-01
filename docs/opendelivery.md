# Open Delivery: receber pedidos de aplicativos

O Tetteo recebe pedidos de aplicativos de entrega que usam o padrão
**Open Delivery 1.7.1**, da Abrasel. O pedido entra **direto na cozinha, com
aceite automático**, vira venda no PDV, e o aplicativo é avisado de cada etapa
(aceito, pronto, saiu, entregue, cancelado).

O padrão não é um serviço: não existe um servidor central. Cada aplicativo
entrega as próprias chaves e é ligado separadamente, por unidade. Esta é a
primeira etapa; chamar entregadores pelo padrão (logística) fica para a segunda.

O porquê de cada decisão está no
[desenho aprovado](superpowers/specs/2026-12-31-open-delivery-design.md).

## Como ligar um aplicativo

Tudo em **Configurações › Open Delivery** (permissão
`configuracoes.opendelivery`), com a unidade escolhida no topo.

1. **CNPJ da unidade.** Precisa estar em Configurações › Unidades, com 14
   números. Sem ele a loja não ganha identificação.
2. **Dados da loja para os aplicativos.** Razão social, descrição, e-mails,
   telefone, tipo de loja, tempo médio de preparo e endereço com latitude e
   longitude (no Google Maps, toque e segure em cima da loja e copie os dois
   números). Ao salvar, nasce a **Identificação da loja**, que nunca muda.
3. **O que falta para publicar o cardápio.** A tela lista o que ainda impede:
   logo, horários, produtos visíveis. Os produtos, fotos, horários e a pausa são
   os mesmos do cardápio online do PDV (**PDV › Cardápio online**); a loja não
   precisa estar publicada no endereço próprio.
4. **Ligar um aplicativo.** Preencha com o que o aplicativo entregou:

   | O aplicativo entrega            | Campo na tela                          |
   | ------------------------------- | -------------------------------------- |
   | Endereço da API dele            | Endereço do aplicativo                 |
   | Endereço do token, se for outro | Endereço de autorização (opcional)     |
   | `clientId`                      | Código de acesso (Client ID)           |
   | `clientSecret`                  | Senha de acesso (Client Secret)        |
   | `AppId`, se informar            | Identificação do aplicativo (opcional) |

   Se o aplicativo não envia avisos e pede para ser consultado, marque
   "Este aplicativo não envia avisos; consultar de tempos em tempos".

5. **Entregue ao aplicativo** os quatro valores que a tela mostra:

   | Valor                        | Onde aparece                                                |
   | ---------------------------- | ----------------------------------------------------------- |
   | Endereço do cardápio         | Aplicativos ligados (`…/api/opendelivery/<id>/v1/merchant`) |
   | Endereço de aviso de pedidos | Aplicativos ligados (`…/api/opendelivery/<id>/v1/newEvent`) |
   | Identificação da loja        | Aplicativos ligados                                         |
   | Chave de leitura do cardápio | Mostrada **uma única vez**, logo depois de ligar            |

   Perdeu a chave? **Gerar nova chave de leitura** cria outra e desliga a
   anterior na hora.

**Pausar** segura os pedidos daquele aplicativo sem apagar nada. **Remover**
apaga a conexão; se ela já recebeu pedidos, fica guardada só como histórico,
sem nenhum segredo. Trocar um dos endereços do aplicativo exige informar a
senha de acesso de novo.

## Como o pedido anda

1. O aplicativo chama o endereço de aviso. O Tetteo confere a assinatura, guarda
   o aviso e responde na hora. Aviso repetido não entra duas vezes.
2. A cada 5 segundos o relógio busca o pedido **no endereço cadastrado do
   aplicativo** (nunca no endereço que veio no aviso), confere que é desta loja
   e tenta aceitar.
3. Aceitar precisa do **caixa aberto**. A venda é registrada em nome de quem
   abriu o caixa, com a observação de que veio do aplicativo. Vale o total do
   aplicativo: diferença de preço entra como taxa ou desconto.
   - Pago no aplicativo: venda concluída (crédito, débito ou Pix, o mais próximo).
   - A pagar na entrega: venda aguardando pagamento.
4. O pedido aparece no quadro do PDV como qualquer outro. Quando a equipe marca
   **pronto**, **saiu para entrega** e **entregue**, o aplicativo é avisado.
   Cancelar a venda no PDV pede o cancelamento ao aplicativo.
5. Se um aviso ao aplicativo falha, o Tetteo tenta de novo sozinho, com espera
   crescente.

## Quando o aceite automático não dá certo

O pedido aparece em **PDV › Pedidos online**, em "Pedidos de aplicativos", e o
PDV toca o mesmo aviso sonoro dos pedidos online. O cartão diz o que houve e
mostra itens, total e pagamento, sem dado do cliente.

| Situação                                                                                                  | Botões                                                 |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Não deu para aceitar (caixa fechado, item que não existe mais, adicional repetido, contas que não fecham) | **Tentar de novo** · **Recusar** (com motivo)          |
| O aplicativo pediu para cancelar um pedido já aceito                                                      | **Aceitar cancelamento** (cancela a venda) · **Negar** |
| O aplicativo cancelou e a venda ficou aberta                                                              | **Cancelar a venda** · **Manter a venda**              |
| Um aviso foi recusado de vez pelo aplicativo                                                              | **Tentar de novo** · **Deixar assim**                  |

Cancelar a venda usa a sessão de quem clicou e exige `pdv.cancelar`; o restante
usa `pdv.vender`. Como no quadro do PDV, os ingredientes só voltam ao estoque se
o pedido ainda não saiu da cozinha. Cada decisão deixa uma linha na auditoria
(`OpenDeliveryPedido`), sem dado do cliente.

## Limites conhecidos

- Não existe forma de pagamento "aplicativo" no PDV: pedido pago no aplicativo
  aparece como Pix, crédito ou débito, com a forma real na observação.
- Adicional repetido ("2x") e item vendido por peso não cabem no PDV: esses
  pedidos vão para a equipe.
- A área de entrega não é publicada: a taxa do Tetteo é por bairro e o padrão só
  descreve raio ou polígono. Quem define o alcance é o aplicativo.
- Pedido agendado entra como imediato, com o horário na observação.
- Ao negar um cancelamento, o padrão só aceita dois códigos ("já está pronto" e
  "já saiu"); o Tetteo escolhe o código pelo andamento do pedido e manda o
  motivo escolhido como texto.
- O limite por endereço de rede fica na memória de cada cópia do servidor.
- O ambiente oficial de testes do padrão exige conta no portal do Open
  Delivery. Nenhum aplicativo de verdade foi ligado ainda: a prova desta etapa
  usa um simulador próprio.

## Onde está no código

| Pasta ou arquivo                                          | O que faz                                           |
| --------------------------------------------------------- | --------------------------------------------------- |
| `src/connectors/opendelivery/`                            | Protocolo, fila, segurança e tabelas próprias       |
| `src/modules/pdv/services/pedidos-aplicativo.ts`          | O que o PDV oferece a qualquer aplicativo           |
| `src/lib/pedido-aplicativo.ts`                            | O formato neutro entre os dois                      |
| `src/app/api/opendelivery/_costura/`                      | Junta conector e PDV; relógio; decisões da equipe   |
| `src/app/api/opendelivery/[conexao]/`                     | As três rotas de máquina                            |
| `src/app/(shell)/configuracoes/integracoes/opendelivery/` | Tela de configuração                                |
| `src/app/(shell)/pdv/pedidos-online/`                     | Painel "Pedidos de aplicativos" e contagem do aviso |
| `prisma/schema/opendelivery.prisma`                       | Loja, conexão, evento, pedido e ação                |

Conector não importa módulo e módulo não importa conector: o que precisa dos
dois mora em `src/app`.

## Variáveis de ambiente

| Variável                      | Para quê                                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `OPENDELIVERY_ENCRYPTION_KEY` | Opcional, 64 caracteres hexadecimais. Protege senhas, tokens e pedidos guardados. Sem ela, a chave é derivada de `AUTH_SECRET`. |
| `OPENDELIVERY_WORKER_ENABLED` | `false` desliga o relógio. Os avisos continuam sendo guardados; nada é aceito nem avisado.                                      |
| `APP_URL`                     | Endereço público do Tetteo. É dele que saem os endereços mostrados na tela e os das fotos.                                      |

Trocar `AUTH_SECRET` sem ter definido `OPENDELIVERY_ENCRYPTION_KEY` torna
ilegíveis as senhas dos aplicativos e os pedidos guardados. Antes de trocar,
defina a chave própria ou esteja pronto para informar as senhas de novo.

## Como desligar

- **Um aplicativo:** Pausar, na tela. As rotas dele passam a responder como se
  não existissem.
- **O processamento inteiro:** `OPENDELIVERY_WORKER_ENABLED=false` e reiniciar.
  A tela avisa que está desligado.
- **De vez:** remover as conexões. Sem conexão ativa, nenhuma rota responde, o
  relógio não tem o que fazer e Pedidos online fica como era.

## Como testar

- `npm run check` roda os testes sem banco: montagem do cardápio (conferida com
  o arquivo oficial do contrato), assinatura, mapeamento do pedido, contas do
  total, o cartão do painel e o simulador conversando com o cliente de verdade.
- `tests/opendelivery/simulador.ts` é um aplicativo de mentira (**teste local**):
  escuta só em `127.0.0.1`, numa porta livre, com dados fictícios. Entrega token
  e pedido, recebe as sete ações, manda aviso assinado e pode responder 401, 422
  ou 500 uma vez. O endereço `http://127.0.0.1` só é aceito numa conexão quando
  `NODE_ENV` é `test`.
- Os testes com banco rodam **só no ambiente descartável da VPS**, nunca no
  computador nem no banco da loja (veja
  [como testar o cardápio online](cardapio-online.md#como-testar)):
  - `src/app/opendelivery.integracao.ts`: ponta a ponta, com as rotas, a fila e
    o PDV de verdade e o simulador como aplicativo;
  - `src/connectors/opendelivery/fila.integracao.ts`: caixa de entrada,
    concessão, estados, caixa de saída e isolamento;
  - `src/modules/pdv/services/pedidos-aplicativo.integracao.ts`: o lado do PDV.

## Modelo de ameaças, em resumo

**O que fica exposto.** Três rotas sem login, por conexão, liberadas no
`proxy.ts` como exceções exatas (UUID da conexão no caminho):

| Rota                   | Quem pode                                                 |
| ---------------------- | --------------------------------------------------------- |
| `GET …/v1/merchant`    | Quem tem a chave de leitura (`X-API-KEY`) daquela conexão |
| `POST …/v1/newEvent`   | Quem assina o corpo com a senha de acesso daquela conexão |
| `GET …/foto/<arquivo>` | Qualquer um, mas só fotos da vitrine daquela unidade      |

**Defesas.**

- **Aviso:** `X-App-Signature` é o HMAC-SHA256 dos bytes recebidos, com a senha
  de acesso; comparação em tempo constante. Conferem também `X-App-MerchantId`
  e, se cadastrado, `X-App-Id`. Corpo limitado a 16 KB e a 1,5 s de leitura. A
  resposta é a mesma para conexão inexistente e assinatura errada.
- **Chave de leitura:** aleatória, guardada só como SHA-256, mostrada uma vez.
  Não vai para o endereço da página, cookie nem log: volta na resposta da ação
  e fica no estado do componente.
- **Endereço do aplicativo (SSRF):** só `https`, sem usuário, senha ou
  parâmetros, sem `localhost` e sem IP de rede interna; redirecionamento não é
  seguido; resposta limitada a 1 MB e 10 s. O pedido é buscado sempre no
  endereço cadastrado, nunca no `orderURL` do aviso. Limite que fica: um nome
  público que resolva para endereço interno não é barrado.
- **Dados guardados:** senha de acesso, token e o detalhe do pedido (nome,
  telefone e endereço do cliente) ficam cifrados com AES-256-GCM, amarrados à
  organização, à unidade e à conexão. O resumo que o painel lê não tem dado do
  cliente.
- **Isolamento:** toda consulta leva organização e unidade. A chave e a senha
  de uma conexão não servem em outra; o pedido precisa trazer a identificação
  da loja daquela conexão.
- **Duplicidade:** aviso único por conexão e evento; pedido único por conexão;
  a venda tem chave estável derivada do pedido, então repetir não cria duas.
- **Limite por endereço de rede** nas três rotas (`freio-por-endereco`): 60
  leituras de cardápio, 600 avisos e 600 fotos por minuto.
- **Permissões:** a tela exige `configuracoes.opendelivery`; o painel,
  `pdv.vender`; cancelar venda, `pdv.cancelar`, sempre com a sessão de quem
  clicou. O aceite automático age como quem abriu o caixa e para se essa pessoa
  perder a permissão de vender.

**O que é registrado.** Log: uma linha curta e fixa por falha, sem detalhe. Na
conexão: só um código curto do último erro. Auditoria: quem criou, alterou,
pausou ou removeu uma conexão e quem decidiu sobre um pedido, sem segredo, sem
endereço do aplicativo e sem dado do cliente.

**Risco aceito.** Quem tiver a senha de acesso de uma conexão consegue criar
pedidos naquela loja; por isso ela só é aceita do aplicativo, nunca é mostrada,
e **Pausar** ou **Remover** corta o acesso na hora.
