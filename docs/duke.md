# Duke — operação

O Duke é o agente de IA do dono, movido pela assinatura do ChatGPT dele. O
desenho está em `docs/superpowers/specs/2026-12-30-duke-fase-1-design.md`.
Este guia cobre o que já está no ar.

## O que existe hoje (marcos 1 a 3)

- O login oficial da OpenAI, feito no computador do dono.
- A credencial cifrada no banco do Tetteo, uma por organização, com um dono.
- A renovação automática, com uma renovação por vez.
- O motor que chama o modelo.
- O ciclo do agente e as cinco consultas de vendas, pedidos e caixa.
- A conversa por texto no WhatsApp, só com o aparelho pareado do dono.
- Os comandos no computador do dono: escolher o modelo, fazer uma pergunta ao
  Duke no servidor e cuidar do número de WhatsApp.

Foto e áudio chegam no marco 4; a tela, no marco 5.

Não existe chave de API da OpenAI em lugar nenhum. Se o limite do plano
acabar ou o acesso cair, o Duke para e avisa; nunca troca para uma API paga.

## Conectar a assinatura

Tudo roda na pasta do projeto, no computador do dono.

1. **Entrar.** Abre a página da OpenAI no navegador; quem entra e autoriza é
   o dono.

   ```bash
   npx tsx scripts/chatgpt-plano/duke.ts entrar
   ```

   A página abre no navegador padrão do sistema. Se a conta do ChatGPT está
   aberta em outro navegador, peça por ele, para não cair em outra conta:

   ```bash
   npx tsx scripts/chatgpt-plano/duke.ts entrar --navegador chrome
   ```

   Os nomes aceitos são `chrome` e `edge`. O login espera 5 minutos; passado
   esse tempo, nada é salvo e basta rodar de novo.

2. **Provar.** Lista os modelos da conta, faz uma pergunta real, força uma
   renovação e pergunta de novo.

   ```bash
   npx tsx scripts/chatgpt-plano/duke.ts provar --modelo <slug da lista>
   ```

3. **Enviar.** Entrega a credencial ao servidor por SSH e apaga os tokens do
   computador.

   ```bash
   npx tsx scripts/chatgpt-plano/duke.ts enviar --email <login do dono no Tetteo>
   ```

`situacao` mostra o que está guardado no computador, sem nenhum token.

### Os arquivos do computador

Ficam em `~/.config/tetteo/chatgpt-plano/`, fora de qualquer repositório, com
acesso só do usuário:

| Arquivo           | Guarda                                                               |
| ----------------- | -------------------------------------------------------------------- |
| `maquina.json`    | O identificador desta máquina (`ext_agent_host_id`)                  |
| `credencial.json` | O registro do login. Depois de `enviar`, só o mapeamento, sem tokens |
| `destino.json`    | Para onde enviar: `ssh`, `chave` e `filtroDoConteiner`. Criado à mão |

`destino.json` nunca entra no Git: o endereço do servidor é do dono.

## No servidor

- A credencial entra por `POST /api/duke/conexao/importar`, que só aceita o
  segredo de importação gerado a cada subida do contêiner. O segredo fica num
  arquivo dentro do contêiner; de fora, ninguém o conhece.
- Um relógio confere a sessão a cada 30 minutos e renova a que está há 24
  horas sem renovar. É o que a mantém viva dentro dos 30 dias.
- O log mostra `[duke] credencial importada` e
  `[duke] sessão do ChatGPT: renovada`. Nunca um token.

### Variáveis

| Variável                   | Efeito                                                                    |
| -------------------------- | ------------------------------------------------------------------------- |
| `DUKE_CREDENTIAL_KEY`      | Chave estável do cofre (32+ caracteres). Sem ela, deriva de `AUTH_SECRET` |
| `DUKE_RELOGIO_ENABLED`     | `false` desliga o relógio da sessão                                       |
| `DUKE_TRABALHADOR_ENABLED` | `false` desliga o trabalhador que responde no WhatsApp                    |

Trocar `AUTH_SECRET` sem ter `DUKE_CREDENTIAL_KEY` torna a credencial
ilegível. O efeito é o dono precisar entrar de novo; nenhum token fica
exposto.

## O Duke responde

Uma pergunta do dono passa por um ciclo: o modelo lê a pergunta, pede as
consultas de que precisa, o Tetteo confere cada pedido, roda a consulta com as
permissões do dono e devolve o resultado; o modelo então escreve a resposta.
Quem calcula é o código do Tetteo. O modelo só redige.

### As consultas

Todas só de leitura. Cada uma reaproveita o serviço da tela e devolve somente
os campos listados.

| Consulta               | O que traz                                                                                                                                                  | Fonte         |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `vendas_do_periodo`    | Total, quantidade, canceladas, ticket médio, canais e modalidades de um período de até 366 dias; detalhe por dia (até 62 dias com venda) ou por mês         | Saipos        |
| `movimento_de_hoje`    | Vendas de hoje hora a hora e a comparação com o mesmo dia da semana passada até o mesmo horário                                                             | Saipos        |
| `pedidos_em_andamento` | Pedidos por etapa, os cinco abertos há mais tempo e as vendas e o faturamento do PDV hoje e nos últimos sete dias                                           | PDV do Tetteo |
| `caixas_recentes`      | Os dez caixas mais recentes da unidade, com o identificador de cada um                                                                                      | PDV do Tetteo |
| `conferir_caixa`       | Um caixa: saldo inicial, total vendido, formas de pagamento, modalidades, suprimentos, sangrias, dinheiro esperado, contado, diferença e até 50 lançamentos | PDV do Tetteo |

Regras que valem para todas:

- Dinheiro sai em centavos e escrito em reais. Horários saem no horário de
  Brasília.
- Toda resposta traz a unidade, a fonte e o horário da leitura.
- Não sai nome de cliente nem de funcionário, nem o operador do caixa.
- Toda consulta aceita uma unidade pelo nome. O nome é conferido contra as
  unidades que o dono enxerga; o Duke não inventa unidade.
- As consultas do PDV exigem uma unidade. As de vendas, sem unidade, somam
  todas as que o dono enxerga.

### Os limites de cada pergunta

| Limite                          | O que acontece ao bater                            |
| ------------------------------- | -------------------------------------------------- |
| 6 rodadas de consulta           | O Duke para e diz que precisou de consultas demais |
| 120 segundos                    | O Duke para e diz que passou do tempo              |
| 16.000 caracteres num resultado | A consulta volta como erro pedindo intervalo menor |
| 120.000 caracteres na conversa  | O assunto é encerrado e o Duke avisa               |

Nada é cortado em silêncio.

### Escolher o modelo

O modelo que o Duke usa fica gravado na conexão, no servidor. Sem modelo, ele
não responde. No computador do dono:

```bash
npx tsx scripts/chatgpt-plano/duke.ts modelo --email <login do dono no Tetteo>
npx tsx scripts/chatgpt-plano/duke.ts modelo --email <login do dono no Tetteo> --modelo <slug da lista>
```

O primeiro comando só mostra a lista da conta e o modelo em uso. O segundo
grava. O servidor só aceita um modelo que esteja na lista da conta naquele
momento.

### Perguntar ao Duke pelo computador

Serve para provar o Duke com o modelo de verdade antes de o WhatsApp existir,
e para conferi-lo depois de um novo login.

```bash
npx tsx scripts/chatgpt-plano/duke.ts perguntar --email <login do dono no Tetteo> --pergunta "Quanto vendi ontem?"
npx tsx scripts/chatgpt-plano/duke.ts perguntar --email <login do dono no Tetteo> --pergunta "Tem pedido parado?" --unidade "<nome da unidade>"
```

O comando mostra a resposta, o modelo, quantas vezes o modelo foi chamado, o
tempo, o consumo e as consultas usadas. `--unidade` faz o papel da unidade
padrão, que só passa a existir no marco 3.

Cada pergunta gasta do plano do ChatGPT do dono, como uma mensagem no
ChatGPT.

### As rotas internas

| Rota                              | Para quê                                    |
| --------------------------------- | ------------------------------------------- |
| `POST /api/duke/conexao/importar` | Receber a credencial depois do login        |
| `POST /api/duke/conexao/modelo`   | Listar os modelos da conta e gravar um      |
| `POST /api/duke/prova`            | Fazer uma pergunta ao Duke, a mando do dono |
| `POST /api/duke/canal`            | Ligar o número, parear, pausar e a unidade  |

As quatro ficam fora do login e só aceitam o segredo gerado a cada subida do
contêiner, que fica num arquivo dentro dele. Os comandos chegam a elas por
`ssh … docker exec`. De fora do contêiner, ninguém as usa.

A quinta rota fora do login é a entrada do WhatsApp,
`POST /api/duke/whatsapp/<canal>`. Quem a chama é o Evolution, pela internet,
e cada chamada é assinada com o segredo do canal.

O log mostra `[duke] modelo escolhido` e
`[duke] prova: <desfecho>, <n> consultas, <ms> ms`. Nunca a pergunta, a
resposta ou um número.

## O Duke no WhatsApp

O Duke conversa por texto com um aparelho só: o do dono. O número dele é uma
instância do Evolution exclusiva, que não atende clientes.

### Ligar o número

```bash
npx tsx scripts/chatgpt-plano/duke.ts canal --email <login do dono no Tetteo>
npx tsx scripts/chatgpt-plano/duke.ts canal --email <login do dono no Tetteo> --ligar <instância> --substituir
```

O primeiro comando mostra a situação e as contas particulares do dono em
Atendimentos, com o nome da instância de cada uma. O segundo liga o Duke à
instância e aponta o webhook dela para o Duke.

- O Tetteo recusa a instância que ainda atende numa conta de Atendimentos:
  antes, desligue a IA e as respostas da equipe dessa conta.
- `--substituir` confirma a troca quando a instância já entregava as
  mensagens a outro sistema. Sem ele, nada é trocado.
- O servidor fala com o Evolution usando a credencial administrativa que já
  está no ambiente (`EVOLUTION_URL` e `AV_EVOLUTION_API_KEY`). Nenhuma chave é
  digitada.
- Ligar de novo troca o segredo do webhook.

### Parear o aparelho

```bash
npx tsx scripts/chatgpt-plano/duke.ts canal --email <login do dono no Tetteo> --parear
```

O comando mostra um código de 6 dígitos. O dono envia só esse código, do
WhatsApp dele, para o número do Duke.

- O código vale 10 minutos e serve uma vez. Cinco tentativas erradas o
  invalidam.
- O aparelho pareado é o telefone que o WhatsApp atestou naquela mensagem. O
  que a mensagem diz não prova quem é a pessoa.
- Há um aparelho por vez. Parear de novo troca o aparelho quando o código novo
  é confirmado. `--desparear` revoga o atual.

### Como uma mensagem é tratada

A entrada confere, nesta ordem: a assinatura do Evolution, o tamanho e o
formato, a instância, se é grupo ou mensagem do próprio número, **se veio do
aparelho pareado**, se o Duke está pausado, se a mensagem tem menos de 15
minutos e se o identificador é novo.

- Mensagem de quem não é o aparelho pareado é descartada: nada do conteúdo é
  gravado e não há resposta.
- A entrada só grava a mensagem na fila e responde ao Evolution. O modelo roda
  depois, no trabalhador.
- Foto, áudio, figurinha e outros tipos recebem um aviso fixo de que o Duke
  ainda não lê aquilo.

### Como ele responde

| Regra                      | O que acontece                                                              |
| -------------------------- | --------------------------------------------------------------------------- |
| Mensagens seguidas         | O Duke espera 4 segundos de silêncio e responde ao conjunto                 |
| Mensagem no meio           | A resposta que estava sendo feita não sai; a nova leva as duas perguntas    |
| Assunto                    | Recomeça depois de 3 horas de silêncio ou com a mensagem "novo assunto"     |
| Teto de uso                | 30 respostas por hora. Passando disso, um aviso e silêncio até a hora virar |
| Resposta comprida          | Acima de 3.500 caracteres sai em partes, com 1 segundo entre elas           |
| Marcação                   | `**negrito**` vira `*negrito*`; título, tabela e cerca de código somem      |
| Uma unidade só             | Quem enxerga uma unidade só tem essa unidade como padrão                    |
| Conexão com o ChatGPT caiu | O Duke avisa uma vez e fica em silêncio até a conexão voltar                |
| Três falhas seguidas       | Desiste daquela mensagem com um aviso fixo                                  |

As respostas só vão para o aparelho pareado. Não existe destinatário
informado pelo modelo.

### Entrega

O Evolution não aceita chave de idempotência no envio, então a regra é uma só:
envio de resultado incerto nunca é repetido. Ele fica marcado, é conferido no
Evolution por até 30 minutos e, se não for achado, continua marcado. O que
comprovadamente não saiu é tentado até 3 vezes.

### Pausar e a unidade padrão

```bash
npx tsx scripts/chatgpt-plano/duke.ts canal --email <login do dono no Tetteo> --pausar
npx tsx scripts/chatgpt-plano/duke.ts canal --email <login do dono no Tetteo> --retomar
npx tsx scripts/chatgpt-plano/duke.ts canal --email <login do dono no Tetteo> --unidade "<nome>"
npx tsx scripts/chatgpt-plano/duke.ts canal --email <login do dono no Tetteo> --sem-unidade
```

Pausado, o Duke não lê nem responde. É o que o dono usa se perder o celular.

### O que fica gravado

| Tabela                | Guarda                                                                  |
| --------------------- | ----------------------------------------------------------------------- |
| `duke_canal_whatsapp` | A instância, o segredo do webhook cifrado, a pausa e a unidade padrão   |
| `duke_pareamento`     | O telefone pareado e a assinatura do código; nunca o código             |
| `duke_evento`         | Cada mensagem do dono e a situação dela na fila                         |
| `duke_conversa`       | O assunto, como vai ao modelo                                           |
| `duke_mensagem`       | O registro legível: pergunta, cada consulta, resposta, modelo e consumo |
| `duke_saida`          | Cada envio, com a chave que impede repetição e a situação               |

O log mostra `[duke] canal ligado`, `[duke] aparelho pareado` e os envios não
confirmados. Nunca o telefone, a pergunta ou a resposta.

## Quando algo dá errado

| Sintoma                                            | O que fazer                                                                    |
| -------------------------------------------------- | ------------------------------------------------------------------------------ |
| A conexão ficou em "precisa entrar"                | Rodar `entrar`, `provar` e `enviar` de novo                                    |
| O servidor ficou mais de 30 dias sem renovar       | O mesmo: a sessão venceu                                                       |
| `enviar` diz que o contêiner não foi encontrado    | Conferir `filtroDoConteiner` em `destino.json`                                 |
| `enviar` devolve 409                               | O Duke da organização já tem outro dono                                        |
| `enviar` devolve 403                               | O usuário não tem `duke.usar` na rede inteira                                  |
| Limite do plano atingido                           | Ver `https://chatgpt.com/settings/usage`. O Duke não usa outro caminho         |
| `perguntar` diz que não há modelo escolhido        | Rodar `modelo --modelo <slug>`                                                 |
| `modelo` diz que o modelo não está na lista        | Escolher um `slug` da lista que o próprio comando mostrou                      |
| `perguntar` ou `modelo` devolve 404                | O e-mail não é o do dono do Duke                                               |
| O Duke responde "Escolha uma unidade"              | Perguntar com `--unidade`, ou dizer a unidade na pergunta                      |
| O Duke responde que parou por limite               | Perguntar de um jeito mais direto ou com período menor                         |
| `canal --ligar` diz que a instância ainda atende   | Desligar a IA e as respostas da equipe da conta em Severina › Atendimentos     |
| `canal --ligar` diz que já entrega a outro sistema | Repetir com `--substituir`, se a troca é mesmo a intenção                      |
| O Duke não responde no WhatsApp                    | Rodar `canal`: conferir número conectado, mensagens chegando, aparelho e pausa |
| O código de pareamento não funcionou               | Gerar outro com `canal --parear`; ele vale 10 minutos e 5 tentativas           |
| Celular perdido ou roubado                         | `canal --pausar` e `canal --desparear`                                         |

## Consumo, limite e desconexão

- **Ver o consumo e limitar este aplicativo:** `https://chatgpt.com/settings/usage`.
- **Cortar o acesso de vez:** desconectar o aplicativo "Tetteo" nas
  configurações do ChatGPT. A OpenAI ainda não oferece revogação por máquina
  para sessão transferida ao servidor.

## O que a prova mostrou

Registrado na prova do marco 1, em 30/12/2026, com a conta do dono. O plano
do ciclo (marco 2) parte daqui.

- **Login:** no navegador padrão do computador, o dono entrou e a OpenAI
  mostrou um erro (o texto não foi registrado). No navegador em que a conta
  do ChatGPT já estava aberta (`entrar --navegador chrome`), concluiu na
  primeira tentativa.
- **Escopos concedidos:** os seis pedidos, incluindo
  `chatgpt.tokens.use.direct`.
- **Modelos liberados na conta:** `gpt-6.3-astra`, `gpt-6.2-astra`,
  `gpt-6.2-sol`, `gpt-6.1-terra`, `gpt-6.1-sol`, `gpt-6-astra`, `gpt-6-sol`,
  `gpt-6-luna` e `gpt-5.6-luna`.
- **Modelo escolhido pelo dono:** `gpt-6.2-sol`.
- **Pergunta real:** o modelo devolveu o texto pedido; a resposta informou 29
  tokens de entrada e 9 de saída.
- **Pedido de ferramenta:** o nome veio puro (`eco`) e o campo `espaco` veio
  preenchido (`tetteo`). Os argumentos chegam como texto JSON
  (`{"texto":"teste"}`) e o identificador da chamada tem a forma `call_…`.
- **Itens de saída:** só `function_call`. Nessa chamada não veio item
  `reasoning` nem `message`.
- **Renovação:** o acesso vale 1 hora (`expires_in: 3600`). A OpenAI informa
  `earliest_refresh_at` 54 minutos depois de emitir o token, tanto no login
  quanto na renovação. A documentação não define esse campo. Na prova, uma
  renovação pedida 37 minutos depois do login, antes desse horário
  (`provar --renovar-ja`), foi aceita: vieram acesso, token de renovação e ID
  token novos, e a pergunta seguinte foi respondida. O servidor continua
  esperando o horário informado antes de renovar; nos minutos entre a margem
  de 10 minutos e esse horário ele segue com o acesso ainda válido.

## O que a prova do marco 2 mostrou

Registrado na prova do marco 2, em 30/12/2026, com a conta do dono, pelo
comando `perguntar`. Foram três perguntas: vendas e ticket médio do dia
anterior, movimento do dia e pedidos com a conferência do último caixa. O
plano do canal (marco 3) parte daqui.

- **Ida e volta com ferramenta:** funcionou. O modelo pediu a consulta,
  recebeu o resultado devolvido pelo Tetteo e escreveu a resposta. O formato
  de devolução do marco 1 (`function_call_output` com o identificador da
  chamada) foi aceito sem ajuste.
- **Várias consultas:** na pergunta sobre pedidos e caixa o modelo pediu duas
  consultas na mesma rodada (`pedidos_em_andamento` e `caixas_recentes`) e, na
  rodada seguinte, `conferir_caixa` com o identificador que veio da anterior.
  Foram 3 chamadas ao modelo.
- **Tempo e consumo:** as três perguntas levaram 5,1 s, 7,2 s e 8,3 s. O
  consumo informado foi de 3.083, 4.695 e 5.178 tokens de entrada e 132, 147 e
  222 de saída. Cada consulta ao banco levou de 12 a 443 ms.
- **Fidelidade:** os valores das três respostas foram conferidos contra o
  banco, por consulta só de leitura, e bateram: total e quantidade de vendas,
  ticket médio, movimento do dia até o horário lido da Saipos, pedidos em
  andamento e a conferência do caixa. O modelo citou período, unidade e fonte
  e avisou que o dia estava em andamento.
- **Itens de saída:** a rota de prova não devolve os tipos dos itens. Não foi
  observado se vieram itens `reasoning` nas rodadas com ferramenta.
- **Modelos pelo servidor:** a lista da conta veio igual à do marco 1, agora
  com o token guardado no servidor, e o modelo `gpt-6.2-sol` foi gravado.
- **Renovação pelo servidor:** o registro mostrou
  `[duke] sessão do ChatGPT: renovada` na primeira batida do relógio depois do
  horário liberado pela OpenAI.

O que a prova mostrou e fica para o plano do marco 3:

- **Negrito.** O modelo usou `**negrito**` numa resposta. No WhatsApp isso
  aparece com os asteriscos. As instruções precisam proibir marcação, ou a
  saída precisa convertê-la.
- **Unidade preenchida sem pedido.** Sem unidade padrão, o modelo informou a
  unidade em todas as consultas, embora as instruções digam para só fazer
  isso a pedido. O dono enxerga uma unidade só, então o resultado foi o
  mesmo. Quando há uma unidade só, o sistema deve tratá-la como a padrão.
- **Consulta repetida.** Na pergunta sobre o movimento do dia o modelo chamou
  a mesma consulta duas vezes, com os mesmos argumentos, e gastou uma chamada
  a mais ao modelo. As instruções devem dizer que repetir não muda o
  resultado.
- **Rotas atrás do login, vistas de dentro do contêiner.** Chamadas por
  `127.0.0.1`, as rotas que não são exceção respondem 400 (o login recusa o
  endereço), e não o redirecionamento 307 visto de fora. As três rotas
  internas respondem 401 sem o segredo.
