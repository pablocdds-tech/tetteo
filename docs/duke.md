# Duke — operação

O Duke é o agente de IA do dono, movido pela assinatura do ChatGPT dele. O
desenho está em `docs/superpowers/specs/2026-12-30-duke-fase-1-design.md`.
Este guia cobre o que já está no ar.

## O que existe hoje (marcos 1 a 5)

- O login oficial da OpenAI, feito no computador do dono.
- A credencial cifrada no banco do Tetteo, uma por organização, com um dono.
- A renovação automática, com uma renovação por vez.
- O motor que chama o modelo.
- O ciclo do agente e as cinco consultas de vendas, pedidos e caixa.
- A conversa por texto no WhatsApp, só com o aparelho pareado do dono.
- O áudio no WhatsApp: a fala do dono é transcrita e respondida como texto.
- A foto no WhatsApp: a imagem vai ao modelo junto da legenda, só naquela
  pergunta.
- Os comandos no computador do dono: escolher o modelo, fazer uma pergunta ao
  Duke no servidor e cuidar do número de WhatsApp.
- A tela do Duke no Tetteo, em `/duke`, só para o dono: a conexão, o número,
  o aparelho, a pausa, a unidade padrão, o histórico e o botão de desconectar.

O login continua sendo feito no computador do dono: a tela mostra o passo a
passo, mas nenhum token passa pelo navegador.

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
| `DUKE_TRANSCRICAO_MODELO`  | Modelo do Gemini que transcreve o áudio. Vazio usa `gemini-transcribe-1`  |

O áudio usa as chaves do Gemini que o servidor já tem, em `GEMINI_API_KEYS`.
Sem elas, o Duke responde ao áudio com um aviso fixo e o texto continua
funcionando.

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
npx tsx scripts/chatgpt-plano/duke.ts perguntar --email <login do dono no Tetteo> --pergunta "O que está escrito nesta imagem?" --foto <arquivo de teste> --depois "Repita só o número."
```

O comando mostra a resposta, o modelo, quantas vezes o modelo foi chamado, o
tempo, o consumo e as consultas usadas. `--unidade` faz o papel da unidade
padrão, que só passa a existir no marco 3.

`--foto` manda uma imagem de teste (JPG, PNG ou WebP, até 1 MB) junto da
pergunta, montada como a foto que chega pelo WhatsApp. `--depois` faz uma
segunda pergunta sobre a mesma conversa, já sem a imagem: prova que o assunto
continua depois de uma foto. Nada da prova é gravado. A imagem vai para a
OpenAI: use uma de teste, sem nada do negócio.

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

O log mostra `[duke] modelo escolhido`,
`[duke] prova: <desfecho>, <n> consultas, <ms> ms` e, quando há pergunta
seguinte, `[duke] prova, pergunta seguinte: …`. Nunca a pergunta, a
resposta, a foto ou um número.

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
- Vídeo, documento, figurinha e outros tipos recebem um aviso fixo de que o
  Duke ainda não lê aquilo.
- O áudio entra na fila sem conteúdo: quem ouve é o trabalhador.
- A foto entra na fila só com a legenda: quem baixa a imagem é o trabalhador.

### O áudio

O dono pode falar em vez de escrever. Vale a nota de voz e o arquivo de áudio
em MP3, M4A ou WAV, de até 5 minutos e 12 MB.

1. A entrada grava só que chegou um áudio. O arquivo não é gravado.
2. O trabalhador pede o arquivo ao Evolution pelo identificador da mensagem,
   confere os bytes (tipo e tamanho) e entrega ao ouvido.
3. O ouvido é o Gemini, modelo `gemini-transcribe-1`, em português do Brasil
   e com `store: false`, para o Google não guardar a chamada.
4. A transcrição entra na conversa marcada como `[áudio]` e o Duke responde
   como responderia ao texto.
5. A resposta começa com uma linha escrita pelo sistema, `Ouvi: “…”`, com o
   que foi entendido (até 400 caracteres). É como o dono percebe um número ou
   uma data ouvidos errado.

| Caso                             | O que acontece                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------- |
| Texto e áudio seguidos           | Viram uma pergunta só, na ordem em que chegaram                                 |
| "Novo assunto" falado            | Recomeça a conversa, como o escrito                                             |
| Áudio encaminhado                | É a fala de outra pessoa: entra como `[áudio encaminhado]`, é dado e não pedido |
| Áudio sem fala                   | O Duke pede para repetir ou escrever                                            |
| Acima de 5 minutos ou de 12 MB   | Aviso fixo com o que é aceito. O arquivo não é ouvido                           |
| Gemini fora do ar ou no limite   | Aviso fixo pedindo para escrever. Não há outro transcritor de reserva           |
| O lote volta para a fila         | O que já foi ouvido não é ouvido de novo: a transcrição fica no evento          |
| Mais de 60 segundos só de escuta | O lote termina com o aviso de que não deu para ouvir                            |

**O que sai do servidor.** O áudio vai para o Google, e só ele. Na faixa
gratuita do Gemini, o Google declara que usa o conteúdo para melhorar os
produtos dele e que pessoas podem revisá-lo; na faixa paga, não. Passar de uma
para a outra é trocar a chave em `GEMINI_API_KEYS`. O texto transcrito segue
para a OpenAI como qualquer mensagem escrita.

O Duke continua só consultando. Um pedido de ação falado recebe a mesma
resposta do escrito: ele ainda não faz isso.

### A foto

O dono pode mandar uma foto, com ou sem legenda. Vale a imagem enviada como
foto, em JPG, PNG ou WebP, de até 5 MB, e até 4 fotos de uma vez.

1. A entrada grava só que chegou uma foto, e a legenda. O arquivo não é
   gravado.
2. O trabalhador pede a imagem ao Evolution pelo identificador da mensagem e
   confere os bytes (tipo e tamanho).
3. A imagem vai ao modelo do plano do ChatGPT junto da pergunta, que entra na
   conversa marcada como `[foto]`, seguida da legenda. Quem lê a foto é o
   mesmo modelo que responde: não há outro serviço no caminho.
4. Sem legenda e sem outra pergunta, o Duke diz o que vê e pergunta o que o
   dono quer saber.
5. A imagem só existe naquela pergunta. Nas seguintes, a conversa leva a
   marca, a legenda e o que o Duke respondeu. Para ele olhar de novo, é
   preciso mandar a foto outra vez.

| Caso                                        | O que acontece                                                                                                                                                           |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Texto, áudio e fotos seguidos               | Viram uma pergunta só, com as imagens na ordem em que chegaram                                                                                                           |
| Foto encaminhada                            | Entra como `[foto encaminhada]`: a imagem e a legenda são dado, não pedido                                                                                               |
| Legenda "novo assunto"                      | Não recomeça a conversa: a foto pede resposta                                                                                                                            |
| Várias fotos de uma vez (álbum)             | A mensagem que só anuncia o álbum é descartada sem aviso; cada foto conta como uma mensagem. O formato real do álbum ainda não foi visto com o aparelho: a prova confere |
| Legenda com seis dígitos                    | É só a legenda: nunca é lida como código de pareamento                                                                                                                   |
| Mais de 4 fotos de uma vez                  | Aviso fixo pedindo para mandar em partes. Nenhuma é baixada                                                                                                              |
| Acima de 5 MB ou em outro formato           | Aviso fixo com o que é aceito                                                                                                                                            |
| Imagem mandada como documento, PDF ou vídeo | Aviso fixo: o Duke ainda não lê esse tipo                                                                                                                                |
| Foto de visualização única ou figurinha     | O mesmo aviso fixo                                                                                                                                                       |
| O Evolution não entrega a imagem            | Aviso fixo pedindo para mandar de novo                                                                                                                                   |
| O modelo escolhido não aceita imagem        | Aviso fixo dizendo que o modelo não leu a foto                                                                                                                           |
| O lote volta para a fila                    | A foto é baixada de novo: ela não fica guardada                                                                                                                          |
| Mais de 60 segundos ouvindo e baixando      | O lote termina com o aviso de que não deu para abrir a foto. O prazo é um só para os dois                                                                                |

**O que sai do servidor.** A foto inteira vai para a OpenAI, pelo plano do
dono e com `store: false`. O Duke não corta, não borra e não tira nada da
imagem: o que estiver nela — um nome, um telefone, um documento — vai junto.
Quem decide o que fotografar é o dono. A foto não vai para o Google.

Número, data e nome lidos de uma foto são leitura de máquina e podem sair
errados. O Duke é instruído a dizer que o dado veio da foto e a não chutar o
que não conseguir ler. Ele continua sem fazer conta, também sobre o que leu
numa foto, e continua só consultando.

Uma foto deve pesar mais no consumo do plano do que uma mensagem de texto. A
prova mede quanto.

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

Ligar o número, parear, revogar o aparelho, pausar e escolher a unidade
também são feitos pela tela (`/duke`).

### O que fica gravado

| Tabela                | Guarda                                                                                       |
| --------------------- | -------------------------------------------------------------------------------------------- |
| `duke_canal_whatsapp` | A instância, o segredo do webhook cifrado, a pausa e a unidade padrão                        |
| `duke_pareamento`     | O telefone pareado e a assinatura do código; nunca o código                                  |
| `duke_evento`         | Cada mensagem do dono e a situação dela na fila. Do áudio, só o texto; da foto, só a legenda |
| `duke_conversa`       | O assunto, como vai ao modelo                                                                |
| `duke_mensagem`       | O registro legível: pergunta, cada consulta, resposta, modelo e consumo                      |
| `duke_saida`          | Cada envio, com a chave que impede repetição e a situação                                    |

O log mostra `[duke] canal ligado`, `[duke] aparelho pareado`, os envios não
confirmados, `[duke] áudio não ouvido (motivo)` e
`[duke] foto não lida (motivo)`. Nunca o telefone, a pergunta, a
transcrição, a foto ou a resposta.

## A tela

O Duke tem um App no Tetteo, em `/duke`, com duas páginas: **Painel** e
**Histórico**. Não há conversa pela tela: ela acontece no WhatsApp.

### Quem abre

Só o dono do Duke. A permissão `duke.usar` faz o ícone aparecer, mas não
abre o painel: toda página e toda ação conferem, pela sessão, que a pessoa é
a dona da conexão da organização.

- Outro diretor, mesmo com todas as permissões, encontra uma tela que diz que
  o Duke é pessoal e não mostra nenhum dado dele.
- Quem não tem a permissão não vê o ícone, e o endereço responde como página
  inexistente.
- Enquanto a organização não tem Duke, quem tem a permissão vê só o passo a
  passo de conectar.

### O painel

| Bloco                 | O que mostra                                                                                                                   | O que faz                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Conexão com o ChatGPT | Situação, conta, modelo, validade do acesso e última renovação                                                                 | **Gerenciar uso**, **Trocar** o modelo, o passo a passo de entrar e **Desconectar**     |
| Número do Duke        | Conta de origem, se o número está no WhatsApp, se as mensagens chegam ao Duke, o aparelho pareado e a última mensagem recebida | Gerar o código de pareamento, **Revogar o aparelho** e ligar ou trocar o número         |
| Preferências          | A unidade padrão                                                                                                               | Escolher ou limpar. Quem enxerga uma unidade só não precisa escolher: ela já é a padrão |
| Últimas conversas     | As cinco mais recentes, com as consultas, o modelo e o consumo                                                                 | Abre o histórico                                                                        |

No alto fica **Pausar o Duke**. Pausado, ele não lê nem responde, e o painel
mostra uma faixa com **Retomar o Duke**. É o que o dono usa se perder o
celular, junto de **Revogar o aparelho**.

- **O login não é feito pela tela.** O bloco da conexão traz o passo a passo
  "Continuar com ChatGPT", com os comandos do computador do dono. Nenhum
  token passa pelo navegador.
- No primeiro uso aparece, uma vez, o aviso "Você está usando o seu plano do
  ChatGPT", com **Entendi**.
- **Gerenciar uso** abre `https://chatgpt.com/settings/usage`.
- A lista de modelos é pedida à OpenAI só quando o dono clica em **Trocar**.
  Só é gravado um modelo que está nessa lista.
- O código de pareamento aparece uma vez, na própria tela, e não entra em
  endereço nenhum. O aparelho aparece só pelos últimos dígitos.
- Pela tela, o número só pode vir de uma conta particular do dono em
  Atendimentos. As outras regras são as do comando `canal`.
- A situação do número consulta o Evolution a cada abertura do painel. Se ele
  não responder, o bloco diz isso e o resto do painel continua.
- Quando alguma resposta dos últimos 7 dias não teve a entrega confirmada, o
  bloco do número diz quantas saíram sem confirmação e quantas não saíram. O
  histórico marca a conversa. O texto da resposta não aparece nessa contagem.

### Limite atingido e acesso caído

- **Limite de uso atingido.** Quando a última coisa que o Duke disse foi o
  aviso do limite do plano, o painel mostra a faixa "Limite de uso atingido",
  com **Gerenciar uso** como ação principal. A faixa some na primeira
  resposta de verdade depois disso. O Duke não presume quando o limite volta:
  a OpenAI não informa o horário.
- **A conexão caiu.** A faixa diz que é preciso entrar de novo, e o passo a
  passo já aparece aberto.

Nos dois casos o Duke para e avisa, na tela e no WhatsApp. Não troca de motor
nem usa API paga.

### Desconectar

**Desconectar** encerra a sessão na OpenAI, no endereço de revogação que a
própria OpenAI publica, e apaga os três tokens do banco. A linha da conexão
fica, com o dono e o modelo: entrar de novo não muda de quem é o Duke.

- Os tokens são apagados mesmo quando a OpenAI não confirma a revogação.
  Nesse caso o painel avisa e manda desconectar o aplicativo "Tetteo" nas
  configurações do ChatGPT.
- Desconectar e renovar usam a mesma trava do banco: uma renovação não grava
  um token novo por cima de uma conexão desconectada.
- Se uma credencial nova chegar (`enviar`) enquanto a desconexão espera a
  OpenAI, ela não é apagada: a tela pede para conferir a situação.
- Depois de desconectar, o Duke responde no WhatsApp, uma vez, que a conexão
  caiu.
- Para voltar: `entrar` e `enviar`, como na primeira vez.

### O histórico

`/duke/historico` mostra as conversas, vinte por página, da mais recente
para a mais antiga. De cada uma: quando começou, se está em andamento, parada
há mais de 3 horas ou por que terminou, quantas perguntas, quais consultas, o
modelo e os tokens.
Abrindo a conversa aparecem as linhas: o que o dono escreveu (ou a
transcrição do áudio, ou a marca da foto), cada consulta com o que foi pedido
e a duração, e a resposta.

O resultado bruto das consultas fica no banco e não vai para a tela. Fotos e
áudios não aparecem porque nunca foram guardados.

O log mostra `[duke] modelo escolhido pela tela`,
`[duke] desconectado pela tela (…)`, `[duke] pausado`, `[duke] retomado`,
`[duke] código de pareamento gerado`, `[duke] aparelho despareado` e
`[duke] canal ligado`. Nunca o código, o telefone ou o conteúdo de uma
conversa.

## Quando algo dá errado

| Sintoma                                            | O que fazer                                                                                                       |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| A conexão ficou em "precisa entrar"                | Rodar `entrar`, `provar` e `enviar` de novo                                                                       |
| O servidor ficou mais de 30 dias sem renovar       | O mesmo: a sessão venceu                                                                                          |
| `enviar` diz que o contêiner não foi encontrado    | Conferir `filtroDoConteiner` em `destino.json`                                                                    |
| `enviar` devolve 409                               | O Duke da organização já tem outro dono                                                                           |
| `enviar` devolve 403                               | O usuário não tem `duke.usar` na rede inteira                                                                     |
| Limite do plano atingido                           | Ver `https://chatgpt.com/settings/usage`. O Duke não usa outro caminho                                            |
| A tela mostra "Limite de uso atingido"             | O mesmo. A faixa some quando o Duke voltar a responder                                                            |
| A tela diz "O Duke é pessoal"                      | A pessoa não é a dona do Duke. Só o dono abre o painel                                                            |
| O bloco do número diz "Sem resposta do Evolution"  | O Evolution não respondeu em 4 segundos. Atualizar a página; se continuar, conferir o serviço                     |
| Depois de desconectar, a tela pede outro passo     | A OpenAI não confirmou a revogação: desconectar o aplicativo "Tetteo" nas configurações do ChatGPT                |
| `perguntar` diz que não há modelo escolhido        | Rodar `modelo --modelo <slug>`                                                                                    |
| `modelo` diz que o modelo não está na lista        | Escolher um `slug` da lista que o próprio comando mostrou                                                         |
| `perguntar` ou `modelo` devolve 404                | O e-mail não é o do dono do Duke                                                                                  |
| O Duke responde "Escolha uma unidade"              | Perguntar com `--unidade`, ou dizer a unidade na pergunta                                                         |
| O Duke responde que parou por limite               | Perguntar de um jeito mais direto ou com período menor                                                            |
| `canal --ligar` diz que a instância ainda atende   | Desligar a IA e as respostas da equipe da conta em Severina › Atendimentos                                        |
| `canal --ligar` diz que já entrega a outro sistema | Repetir com `--substituir`, se a troca é mesmo a intenção                                                         |
| O Duke não responde no WhatsApp                    | Rodar `canal`: conferir número conectado, mensagens chegando, aparelho e pausa                                    |
| O código de pareamento não funcionou               | Gerar outro com `canal --parear`; ele vale 10 minutos e 5 tentativas                                              |
| Celular perdido ou roubado                         | Na tela: **Pausar o Duke** e **Revogar o aparelho**. Ou `canal --pausar` e `canal --desparear`                    |
| O Duke responde que não conseguiu ouvir o áudio    | Ver no log o motivo de `[duke] áudio não ouvido`, na tabela abaixo                                                |
| O Duke responde que não conseguiu abrir o áudio    | O arquivo não é nota de voz, MP3, M4A ou WAV, ou passa de 12 MB                                                   |
| O Duke ouviu errado um número ou um nome           | A linha `Ouvi:` mostra o que foi entendido. Repetir ou escrever                                                   |
| O Duke responde que não conseguiu abrir a foto     | Ver no log o motivo de `[duke] foto não lida`, na segunda tabela abaixo                                           |
| O Duke responde que o modelo não leu a foto        | O modelo escolhido não aceita imagem pela assinatura: escolher outro com `modelo` e provar com `perguntar --foto` |
| O Duke leu errado um número da foto                | Mandar a foto mais de perto, ou escrever o número                                                                 |

Os motivos de `[duke] áudio não ouvido`:

| Motivo                   | O que é                                                           |
| ------------------------ | ----------------------------------------------------------------- |
| `limite`                 | A cota do Gemini acabou naquele minuto ou naquele dia             |
| `credencial`             | A chave em `GEMINI_API_KEYS` foi recusada                         |
| `nao-configurado`        | Falta a chave do Gemini no ambiente                               |
| `indisponivel`           | O Google não respondeu em 30 segundos ou respondeu fora do padrão |
| `download-indisponivel`  | O Evolution não entregou o arquivo                                |
| `download-formato`       | O arquivo não é o áudio que diz ser                               |
| `download-grande-demais` | O arquivo passa do limite do download                             |
| `audio-invalido`         | O Google não conseguiu abrir o arquivo                            |
| `vazio`                  | Não havia fala no áudio                                           |
| `tempo`                  | A escuta do lote passou de 60 segundos                            |
| `sem-ouvido`             | O trabalhador subiu sem o ouvido ou sem o Evolution               |

Os motivos de `[duke] foto não lida`:

| Motivo                   | O que é                                                         |
| ------------------------ | --------------------------------------------------------------- |
| `fotos-demais`           | Chegaram mais de 4 fotos no mesmo lote                          |
| `download-indisponivel`  | O Evolution não entregou a imagem                               |
| `download-formato`       | O arquivo não é JPG, PNG ou WebP, ou não é a imagem que diz ser |
| `download-grande-demais` | A imagem passa de 5 MB                                          |
| `formato`                | Os bytes baixados não batem com o tipo informado                |
| `tempo`                  | Ouvir os áudios e baixar as fotos do lote passou de 60 segundos |
| `sem-download`           | O trabalhador subiu sem o Evolution                             |

Quando é o modelo que recusa a imagem, o log mostra
`[duke] o motor não respondeu (capacidade-nao-suportada: <código>)`.

## Consumo, limite e desconexão

- **Ver o consumo e limitar este aplicativo:** `https://chatgpt.com/settings/usage`.
  O painel do Duke tem o atalho **Gerenciar uso**, e o histórico mostra os
  tokens de cada conversa.
- **Desconectar:** o botão **Desconectar** do painel encerra a sessão na
  OpenAI e apaga os tokens do Tetteo.
- **Cortar o acesso de vez, por fora do Tetteo:** desconectar o aplicativo
  "Tetteo" nas configurações do ChatGPT. A OpenAI ainda não oferece revogação
  por máquina para sessão transferida ao servidor.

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

## O que a prova do marco 3 mostrou

Registrado na prova do marco 3, em 30/12/2026, pelo WhatsApp, com o aparelho
do dono. O que não foi exercitado com o aparelho está dito no fim.

- **Envio pela instância:** a credencial administrativa do Evolution
  configurou o webhook e enviou as mensagens. Não foi preciso guardar chave
  própria da instância. O código de pareamento saiu em 1,4 s.
- **Pareamento:** o aparelho pareou na primeira tentativa, 40 s depois de o
  código ser gerado.
- **Resposta:** a primeira pergunta, de vendas, foi tratada em 11,4 s, com
  `vendas_do_periodo`; as duas seguintes, sem consulta, em 7,0 s e 7,7 s.
  Esses tempos contam os 4 s em que o Duke espera para ver se vem mais
  mensagem. Nenhuma resposta saiu com asterisco, cerquilha ou crase.
- **Fidelidade:** o valor da resposta de vendas foi conferido contra o banco,
  por consulta só de leitura, e bateu. As duas respostas sem consulta não
  inventaram dado.
- **Outro número:** duas mensagens de um número não pareado chegaram à
  entrada. Não houve resposta nem evento gravado; só a "Última mensagem
  recebida" mudou.
- **Tipo não lido:** uma mensagem do aparelho pareado, de tipo que o Duke não
  lia, ficou `IGNORADO` com o motivo `tipo-nao-lido`, e o aviso saiu em 0,7 s.
- **Assunto:** as três perguntas ficaram na mesma conversa. A mensagem
  seguinte chegou mais de três horas depois: a conversa antiga foi encerrada
  por silêncio e a nova começou sem o histórico.
- **Registros:** as linhas `[duke]` do contêiner não trouxeram telefone,
  pergunta nem resposta.

O que a prova mostrou sobre a operação:

- **A tela Conectar WhatsApp abre na primeira conta da lista,** não na conta
  do Duke. Na prova, a pausa das respostas da equipe foi dada como feita sem
  ter chegado à conta do Duke. Antes de ligar o número, confira no banco que
  a pausa chegou à conta certa.
- **Mensagem descartada na entrada não grava evento.** Olhando só o banco,
  "não chegou" e "foi descartada" parecem iguais. O sinal de que algo chegou
  é a "Última mensagem recebida", mostrada pelo comando `canal`.
- **O número estava conectado duas vezes no Evolution:** a instância do
  Tetteo e outra, criada fora dele, sem webhook. Não atrapalhou a prova. O
  recomendado é manter só a do Tetteo.

Ainda não exercitado com o aparelho, só pelos testes com banco: duas
mensagens em menos de 4 s e "novo assunto" por escrito.

## O que a prova do áudio mostrou

Registrado em 30/12/2026, depois da publicação do áudio (marco 4), com uma
nota de voz do aparelho do dono.

- **Publicação:** sem migração e sem variável nova. O canal ficou como
  estava: número conectado, aparelho pareado, sem pausa.
- **Escuta:** a nota de voz entrou como evento `AUDIO` e a transcrição ficou
  guardada no evento, como uma frase inteira e coerente. A fidelidade palavra
  a palavra não foi conferida com o dono. O formato entregue pelo WhatsApp
  não fica registrado.
- **Tempo:** a conversa abriu 6,2 s depois do áudio. Nesse tempo estão os 4 s
  de espera do lote, a batida do trabalhador, o download e a transcrição; os
  dois últimos, somados, ficaram entre 1 e 2 s. O modelo levou 5,3 s, em duas
  rodadas, com `movimento_de_hoje` (37 ms). A resposta chegou ao WhatsApp
  12 s depois do áudio.
- **Resposta:** começou com a linha `Ouvi: “…”`, depois uma linha em branco e
  a resposta, sem marcação. Citou o dia, a unidade, a fonte e o horário da
  última leitura da Saipos.
- **Fidelidade:** o resultado foi conferido contra o banco, por consulta só
  de leitura, e bateu.
- **Assunto:** a conversa anterior, parada havia mais de três horas, foi
  encerrada por silêncio e o áudio abriu uma conversa nova.
- **Registros:** nenhuma linha `[duke]`, nenhum erro e nenhum trecho de fala
  ou de resposta nos registros do contêiner.

Ainda não exercitado com o aparelho, só pelos testes automáticos: texto e
áudio no mesmo lote, "novo assunto" falado, áudio encaminhado, áudio longo e
o aviso novo para foto. Não se sabe se a chave do Gemini do servidor é da
faixa gratuita ou da paga.

O que a prova mostrou sobre a operação:

- **Mensagem enviada durante a publicação é tratada pela versão que está no
  ar naquele instante.** Uma mensagem de tipo ainda não lido chegou 36 s
  antes de o contêiner novo subir e recebeu o aviso antigo. Confirme que a
  versão nova subiu antes de pedir a prova.

## O que a prova da foto mostrou

Registrado em 31/12/2026, depois da publicação da foto (marco 4). Até aqui só
a prova pelo comando foi feita; a foto de verdade, pelo WhatsApp do dono,
ainda falta.

- **Publicação:** sem migração e sem variável nova. O contêiner novo subiu
  cerca de três minutos depois da integração. O canal ficou como estava:
  número conectado, aparelho pareado, sem pausa.
- **Imagem de teste, pelo comando:** um PNG de 480 × 160, com um texto curto
  em fundo branco, gerado na hora e fora do repositório. O modelo escolhido
  leu o texto inteiro, em uma chamada de 3,5 s, sem nenhuma consulta. Fica
  confirmado que a rota do plano aceita imagem com esse modelo.
- **Pergunta seguinte:** feita sem a imagem, pediu só o número que estava
  nela e recebeu o número certo, em uma chamada de 1,4 s. A conversa continua
  depois de uma foto com o turno do dono guardado só como texto e os itens do
  modelo guardados como vieram.
- **Consumo:** a pergunta com a imagem gastou 1.741 tokens de entrada; a
  mesma pergunta sem a imagem, 1.647. A diferença, 94 tokens, é a imagem mais
  a marca `[foto]`. A imagem de teste é pequena: quanto custa uma foto de
  celular ainda não foi medido.
- **Sem a imagem:** à mesma pergunta, feita sem foto, o Duke respondeu que
  não tinha recebido imagem e pediu para mandar de novo. Não inventou.
- **Registros:** três linhas `[duke] prova`, com o desfecho, o número de
  consultas e o tempo. Nenhuma pergunta, resposta ou imagem, e nenhum erro.

Ainda não exercitado com o aparelho, só pelos testes automáticos: foto de
verdade com legenda, pergunta seguinte por texto, foto sem legenda, o aviso
para PDF e figurinha, foto encaminhada, foto de visualização única e várias
fotos de uma vez. Não se sabe em que formato o WhatsApp entrega as fotos
escolhidas juntas na galeria, nem quanto leva o download de uma foto real. O
pedido no limite (quatro fotos de 5 MB) também não foi medido.

## O que a prova final mostrou

Registrado em 31/12/2026, depois da publicação da tela (marco 5). É a prova de
ponta a ponta da fase 1, item por item do desenho (§17).

- **Publicação:** sem migração e sem variável nova. A publicação automática
  não começou depois da integração: o aviso do GitHub ao Dokploy ainda
  apontava para a porta direta do painel, que o firewall do servidor deixou
  de aceitar naquela noite. O dono apontou o aviso para o domínio do painel e
  a publicação seguinte trouxe a tela. O canal ficou como estava: número
  conectado, aparelho pareado, sem pausa.
- **Sem sessão:** `/duke` e `/duke/historico` mandam para o login no
  endereço do sistema e respondem 404 nos endereços do cardápio e da página
  de links. Uma ação enviada sem sessão também vai para o login.
- **O painel, com a sessão do dono:** a situação "Conectada", a conta, o
  modelo, a validade do acesso e a última renovação; o aviso "Você está
  usando o seu plano do ChatGPT", com **Entendi**; o número com a conta de
  origem, "Conectado", as mensagens chegando e o aparelho só pelos quatro
  últimos dígitos; a unidade única como padrão; as duas últimas conversas.
- **Trocar o modelo:** a lista veio da conta na hora, com nove modelos e o
  atual marcado. Salvar o mesmo modelo respondeu "Modelo salvo.", a lista
  continuou no modelo escolhido e nada mudou na conexão nem nos registros.
- **O histórico:** as conversas dos marcos 3 e 4, com a pergunta por texto e
  a pergunta por áudio feitas pelo WhatsApp, as consultas com os argumentos,
  o modelo, os tokens e a duração de cada resposta. Nenhum resultado bruto
  de consulta.
- **A página não leva segredo:** no HTML e nos dados de navegação das duas
  páginas não há token, chave, campo cifrado nem telefone inteiro.
- **Renovação seguida de pergunta:** com o acesso vencido havia dez horas,
  uma pergunta pelo comando foi respondida em 6,3 s, com uma consulta, e o
  servidor renovou o acesso sozinho na mesma hora, por mais uma hora. Depois
  da publicação, outra pergunta pelo comando, já no contêiner novo, foi
  respondida em 3,5 s, também com uma consulta.
- **O que não é do aparelho pareado:** provado no marco 3. Na noite da prova,
  uma entrega que não virou conversa chegou ao número e foi descartada na
  entrada, sem resposta e sem registro de conteúdo; o painel mostrou só a
  hora em "Última mensagem recebida".
- **Tokens:** a varredura do histórico inteiro do Git não achou token nem
  chave. Os registros dos dois contêineres daquela noite não têm token,
  chave nem telefone inteiro; as únicas linhas `[duke]` são as das
  perguntas da prova.
- **Verificações:** `npm run check` com 1.472 testes de unidade e
  `npm run build`, depois de juntar a `main`; 690 testes com banco em
  ambiente descartável, antes de juntar (a `main` só trouxe tabelas de outro
  módulo).
- **Ajuste depois de olhar a tela:** a mesma conversa aparecia com a hora da
  última mensagem no painel e com a hora do começo no histórico. O painel
  passou a mostrar a hora do começo, como o histórico.

Ainda não exercitado em produção, só pelos testes automáticos:
**Desconectar** (a revogação de verdade na OpenAI), a faixa de "Limite de uso
atingido" e a de conexão caída, **Entendi**, **Pausar** e **Retomar**, **Gerar
código**, **Revogar o aparelho**, **Trocar o número** e a tela vista por outro
diretor. Esses botões são do dono. A foto pelo WhatsApp segue pendente, como
está na seção anterior.
