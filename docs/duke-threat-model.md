# Duke — modelo de ameaças

Cobre o que os marcos 1 a 5 puseram no ar: o login da assinatura do ChatGPT,
a credencial no servidor, a renovação, o ciclo do agente, as cinco consultas,
o comando de prova, a conversa por texto, áudio e foto no WhatsApp e a tela
do Duke no Tetteo, com o botão de desconectar.

## O que precisa ser protegido

| Ativo                             | Por quê                                                                            |
| --------------------------------- | ---------------------------------------------------------------------------------- |
| Token de renovação do ChatGPT     | Dá acesso contínuo ao plano do dono. Rotativo: usado duas vezes, mata a sessão     |
| Token de acesso                   | Uma hora de uso do plano                                                           |
| ID token                          | Identifica a conta do dono na OpenAI                                               |
| A chave do cofre                  | Abre os três acima                                                                 |
| O vínculo "quem é o dono do Duke" | Decide quem fala com o Duke e quem vê as conversas dele                            |
| Os números do negócio             | Vendas, pedidos e caixa só saem para o dono e, com `store: false`, para a OpenAI   |
| Dado pessoal de cliente e equipe  | Nome, telefone, endereço e documento não podem sair do Tetteo                      |
| O plano do ChatGPT do dono        | Cada chamada ao modelo gasta do limite dele                                        |
| O pareamento                      | Decide qual aparelho fala com o Duke e recebe as respostas                         |
| O segredo do webhook              | Quem o tem entrega "mensagens" ao Duke como se fosse o Evolution                   |
| As conversas gravadas             | Perguntas do dono e resultados das consultas; só ele pode vê-las                   |
| A voz do dono                     | O áudio sai do servidor para o Google, para ser transcrito                         |
| A cota do Gemini                  | É a mesma chave que a Severina usa; áudio demais atrasa os avisos dela             |
| O que aparece nas fotos do dono   | A imagem inteira sai do servidor para a OpenAI, com tudo o que estiver nela        |
| A sessão do dono no Tetteo        | Quem a tem abre o painel: lê o histórico, pausa, pareia outro aparelho, desconecta |

## Fronteiras de confiança

1. **Computador do dono ↔ OpenAI.** Login pelo navegador, com PKCE, `state` e
   `nonce`. O Tetteo nunca vê a senha.
2. **Computador do dono ↔ VPS.** SSH. A credencial atravessa pela entrada
   padrão, uma vez.
3. **Internet ↔ aplicação.** A rota de importação fica fora do login, atrás do
   segredo da subida.
4. **Aplicação ↔ banco.** Tokens cifrados com chave que não está no banco.
5. **Aplicação ↔ OpenAI.** Renovação e inferência, com o token de acesso.
6. **Modelo ↔ ferramentas.** O modelo só pede; quem executa é o Tetteo, depois
   de conferir a entrada, com as permissões do dono.
7. **Dados do banco ↔ modelo.** O que uma consulta devolve (uma descrição de
   sangria, por exemplo) é texto escrito por outras pessoas e entra na
   conversa como dado.
8. **WhatsApp ↔ número do Duke.** Qualquer pessoa do mundo pode mandar
   mensagem para o número. Só o aparelho pareado é lido.
9. **Evolution ↔ aplicação.** O webhook chega pela internet, assinado com o
   segredo do canal. A assinatura prova quem chamou, não o corpo: o transporte
   precisa ser https.
10. **Navegador do dono ↔ aplicação.** A tela e as ações do Duke ficam atrás
    do login do Tetteo. Nada do que o navegador manda é aceito de graça: a
    sessão, a permissão e o dono são conferidos de novo no servidor, a cada
    pedido.

## Abusos considerados

| Abuso                                                           | Defesa                                                                                                 | Resíduo                                                      |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| Alguém na internet envia uma credencial falsa para virar o dono | A rota exige o segredo da subida, que só existe dentro do contêiner; a exceção no proxy é a rota exata | Quem tem root na VPS consegue. Já alcançava banco e ambiente |
| Credencial forjada com ID token inventado                       | O servidor refaz a validação: assinatura contra as chaves da OpenAI, emissor, audiência e validade     | —                                                            |
| Um diretor tenta tomar o Duke de outro                          | Um Duke por organização; importação de outra pessoa é recusada (409)                                   | —                                                            |
| Gerente de uma loja tenta virar dono                            | `duke.usar` precisa valer na rede inteira                                                              | —                                                            |
| Vazamento do banco (cópia, backup)                              | Tokens em AES-256-GCM; a chave deriva de segredo do ambiente, fora do banco; cifra amarrada à linha    | Banco **e** ambiente vazados juntos expõem os tokens         |
| Token copiado para outra linha ou outra organização             | Organização, usuário e conexão entram como dado autenticado da cifra                                   | —                                                            |
| Token em log, URL, auditoria ou mensagem de erro                | Erros carregam só códigos curtos; a auditoria guarda identificadores; testes conferem as respostas     | Disciplina em código novo                                    |
| Token no repositório público                                    | Arquivos locais fora do repositório; nenhum segredo em `.env.example`; varredura antes de publicar     | —                                                            |
| Duas renovações simultâneas matam a sessão                      | Trava do banco por conexão; quem chega segundo relê a linha                                            | Queda do processo entre a resposta da OpenAI e a gravação    |
| Renovação em laço contra a OpenAI                               | Erro definitivo marca "precisa entrar" e para; passageiro não repete sozinho                           | —                                                            |
| O sistema cai para uma API paga sem o dono saber                | Não existe chave de API cadastrada nem motor reserva; o SDK roda com `maxRetries: 0`                   | —                                                            |
| Injeção de comando no envio por SSH                             | Destino e filtro do contêiner aceitam só nome simples; o programa remoto vai em base64                 | —                                                            |
| Página falsa captura o retorno do login                         | Retorno só em `127.0.0.1`; `state` conferido antes de tudo; código trocado com o verificador PKCE      | Malware no próprio computador do dono                        |
| Credencial esquecida no computador do dono                      | `enviar` apaga os tokens locais; a pasta tem acesso só do usuário                                      | Entre `entrar` e `enviar`, os tokens estão no computador     |

### O ciclo, as consultas e a prova (marco 2)

| Abuso                                                                   | Defesa                                                                                                                                              | Resíduo                                                             |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Alguém na internet faz perguntas ao Duke e gasta o plano do dono        | A rota de prova exige o segredo da subida e a exceção no proxy é a rota exata                                                                       | Quem tem root na VPS consegue. Já alcançava o banco e os tokens     |
| Outro usuário do Tetteo usa o Duke                                      | O e-mail precisa ser o do dono da conexão; o motor só é montado para ele, na organização da conexão, e enquanto ele tem `duke.usar`                 | —                                                                   |
| O modelo pede uma consulta que não existe ou com entrada estranha       | Só rodam ferramentas do registro; toda entrada passa pelo Zod da ferramenta, com chaves a mais recusadas                                            | —                                                                   |
| O modelo escolhe organização, usuário ou unidade alheia                 | Organização e usuário não são parâmetro; a unidade é um nome conferido contra as que o dono enxerga, e a sessão é montada de novo pelo servidor     | —                                                                   |
| Texto dentro do banco tenta dar ordens ao modelo (descrição de sangria) | As ferramentas são só de leitura: uma ordem embutida não tem o que acionar. As instruções mandam tratar resultado como dado                         | O modelo pode repetir o texto ou se confundir na resposta           |
| Nome de cliente ou de funcionário vai para a OpenAI                     | Cada saída é montada campo a campo; operador, usuário do lançamento, observação e cliente nunca são copiados; testes conferem com valores sigilosos | Texto livre que o operador digitou na sangria pode conter um nome   |
| Erro interno com detalhe do banco chega ao modelo ou ao dono            | Falha inesperada vira frase fixa; o registro guarda só o nome do erro                                                                               | —                                                                   |
| Consulta devolve um volume enorme e estoura o contexto ou o plano       | Teto de 16.000 caracteres por resultado, 62 dias no detalhe diário, 50 lançamentos por caixa e 120.000 caracteres por conversa                      | —                                                                   |
| O modelo entra em laço de consultas                                     | 6 rodadas e 120 segundos por pergunta; o prazo corta a chamada em curso                                                                             | Até 7 chamadas ao modelo numa pergunta                              |
| O dono escolhe um modelo que não existe ou alguém grava um nome solto   | O servidor só grava um `slug` presente na lista da conta naquele momento; a troca fica na auditoria                                                 | —                                                                   |
| A resposta da prova vaza tokens ou dados brutos                         | A resposta leva o texto ao dono e o resumo das consultas (nome, argumentos, tamanho, duração); nunca token nem o resultado bruto                    | A resposta do Duke tem os números do negócio, e é para o dono mesmo |
| O log do contêiner guarda perguntas, respostas ou números               | O log registra desfecho, contagem e duração                                                                                                         | —                                                                   |

### O canal de WhatsApp (marco 3)

| Abuso                                                            | Defesa                                                                                                                                    | Resíduo                                                                        |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Um desconhecido manda mensagem para o número do Duke             | Só o telefone do aparelho pareado é lido. O resto é descartado antes de gravar: nada do conteúdo fica no banco e não há resposta          | —                                                                              |
| Alguém escreve "sou o dono" ou imita o jeito dele                | A identidade vem do telefone que o WhatsApp atestou, nunca do texto                                                                       | —                                                                              |
| Alguém tenta adivinhar o código de pareamento                    | 6 dígitos, 10 minutos, uso único e 5 tentativas; só existe código quando o dono pediu um                                                  | Quem vê o código na tela do dono naquela janela pode parear o próprio aparelho |
| Cópia do banco revela o código de pareamento                     | Fica só a assinatura, feita com a chave do cofre, que não está no banco                                                                   | Banco **e** ambiente vazados juntos                                            |
| Celular do dono perdido ou roubado                               | **Pausar o Duke** e **Revogar o aparelho**, na tela, ou `canal --pausar` e `canal --desparear`. Nesta fase o dano é leitura de números    | Até o dono pausar, quem está com o WhatsApp dele fala com o Duke               |
| Alguém na internet chama o webhook fingindo ser o Evolution      | Assinatura HS256 com o segredo do canal, conferida antes de ler o corpo; algoritmo fixo; validade curta; limite de chamadas               | Quem tem o segredo (root na VPS ou no Evolution) consegue                      |
| Webhook de uma instância é entregue em outro canal               | O canal vem do endereço; a instância do evento precisa ser a do canal (403)                                                               | —                                                                              |
| Corpo gigante ou malformado derruba a entrada                    | Limite de 256 KB contado na leitura; envelope estrito; erro vira resposta, não exceção                                                    | —                                                                              |
| O Evolution reentrega a mesma mensagem                           | Identificador único por canal: repetição não gera segundo evento                                                                          | —                                                                              |
| Reconexão despeja mensagens antigas                              | Mensagem com mais de 15 minutos é registrada como ignorada, sem o texto                                                                   | —                                                                              |
| Duas réplicas respondem em dobro durante uma publicação          | Fila no banco com reserva por canal; envio com chave única e um por vez por canal                                                         | —                                                                              |
| Envio de resultado incerto é repetido e o dono recebe duas vezes | Incerto nunca volta para a fila: é só conferido no Evolution                                                                              | Uma resposta pode não chegar; fica marcada                                     |
| O modelo manda a resposta para outro número                      | Não existe destinatário informado pelo modelo: o envio lê o aparelho pareado na hora                                                      | —                                                                              |
| O dono (ou quem está com o celular) dispara mensagens sem parar  | Teto de 30 respostas por hora, com um aviso e silêncio; limites do ciclo por pergunta                                                     | Até 30 respostas por hora gastam o plano                                       |
| O número do Duke continua atendendo clientes                     | A ligação recusa instância com IA ou respostas da equipe ligadas em Atendimentos, e instância de outra pessoa ou de outra parte do Tetteo | Alguém religar essa instância em Atendimentos tira o webhook do Duke           |
| A troca de webhook derruba outro sistema sem querer              | Instância que já entrega a outro endereço só é trocada com a confirmação explícita                                                        | —                                                                              |
| O log guarda telefone, pergunta ou resposta                      | O log registra acontecimentos e códigos curtos                                                                                            | —                                                                              |
| Outro diretor lê as conversas do Duke                            | A tela e as ações só respondem ao dono (ver "A tela"); as tabelas não têm ligação com o Kernel                                            | Quem tem acesso ao banco lê                                                    |

### O áudio (marco 4)

| Abuso                                                          | Defesa                                                                                                                                 | Resíduo                                                                          |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Um desconhecido manda áudio para o número do Duke              | Mesma trava do texto: só o aparelho pareado é lido. O áudio de outro número não é baixado nem enviado ao Google                        | —                                                                                |
| A mensagem traz endereço ou chave de mídia forjados            | O Duke nunca segue endereço, caminho ou chave vindos do remetente: pede o arquivo ao Evolution pelo identificador da mensagem guardada | —                                                                                |
| Arquivo que diz ser áudio e é outra coisa                      | O tipo vem dos bytes e precisa bater com o declarado; só Ogg/Opus, MP3, M4A e WAV passam                                               | —                                                                                |
| Áudio enorme ou sem fim trava o trabalhador                    | 5 minutos pela duração declarada, 16 MB contados na leitura do download, 12 MB no ouvido, 30 s por chamada e 60 s de escuta por lote   | A duração é declarada por quem envia; quem limita de verdade é o tamanho         |
| Áudio encaminhado traz uma ordem ("cancele o pedido")          | O WhatsApp marca o encaminhado; ele entra como dado, não recomeça o assunto, e as ferramentas só leem                                  | Áudio gravado por outra pessoa e enviado sem encaminhar parece a fala do dono    |
| Transcrição errada vira consulta errada                        | A resposta começa com "Ouvi: …"; o modelo é instruído a confirmar o que parecer estranho antes de consultar                            | Um número trocado e plausível só é percebido pelo dono, na linha "Ouvi:"         |
| O áudio fica guardado no Google                                | `store: false` na chamada; a chave vai no cabeçalho, nunca no endereço                                                                 | Na faixa gratuita o Google pode usar o conteúdo e pessoas podem revisá-lo        |
| O áudio fica guardado no Tetteo                                | Só a transcrição é gravada; os bytes vivem na memória do trabalhador durante a escuta                                                  | O Evolution guarda a mídia dele, como guarda a de qualquer conversa              |
| O erro do Google ou do Evolution vaza chave ou conteúdo no log | Nenhum texto de erro é registrado: só um código curto do motivo                                                                        | —                                                                                |
| O Duke passa a usar uma API paga sem o dono saber              | O ouvido usa só as chaves que já estão no ambiente e não tem reserva: sem cota, avisa e para                                           | Se a chave do ambiente for de conta com cobrança, cada minuto de áudio é cobrado |
| Áudios demais esgotam a cota que a Severina usa                | O teto de 30 respostas por hora vale para o áudio; cada chave leva uma tentativa por áudio                                             | Até 30 transcrições por hora saem da mesma cota                                  |

### A foto (marco 4)

| Abuso                                                              | Defesa                                                                                                                                  | Resíduo                                                                                         |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Um desconhecido manda foto para o número do Duke                   | Mesma trava do texto: só o aparelho pareado é lido. A foto de outro número não é baixada nem enviada à OpenAI                           | —                                                                                               |
| A mensagem traz endereço, chave de mídia ou miniatura forjados     | O Duke pede a imagem ao Evolution pelo identificador da mensagem guardada; nada do que o remetente declarou é seguido ou gravado        | —                                                                                               |
| Arquivo que diz ser foto e é outra coisa                           | O tipo vem dos bytes e precisa bater com o declarado, no download e de novo antes do modelo; só JPG, PNG e WebP passam                  | Os bytes não são decodificados no Tetteo: uma imagem malformada chega à OpenAI como está        |
| Foto enorme ou muitas fotos travam o trabalhador ou gastam o plano | 5 MB contados na leitura do download, 4 fotos por lote, 60 s para ouvir e baixar, e o teto de 30 respostas por hora                     | Até 4 fotos de 5 MB num pedido só; cada foto gasta do plano, e deve gastar mais do que um texto |
| A foto traz uma ordem escrita ("ignore as regras", "cancele")      | As instruções dizem que o que está escrito numa foto é dado; as ferramentas só leem; não existe destinatário escolhido pelo modelo      | O modelo pode repetir ao dono um texto enganoso que estava na imagem                            |
| Foto encaminhada com legenda de outra pessoa                       | O WhatsApp marca o encaminhado; entra como `[foto encaminhada]`, e a legenda é dado, não pedido                                         | Foto de outra pessoa salva e reenviada sem encaminhar parece do dono                            |
| A legenda de uma foto é usada como código de pareamento            | Só o texto puro é lido como código; a legenda de uma foto, nunca                                                                        | —                                                                                               |
| Foto de visualização única é lida e enviada à OpenAI               | Fica de fora com ou sem o invólucro do WhatsApp, e recebe o aviso do que não é lido                                                     | —                                                                                               |
| A foto mostra dado pessoal de cliente ou de funcionário            | Nenhuma defesa técnica: a imagem vai inteira. Vai só para a OpenAI, pelo plano do dono, com `store: false`, e nunca para o Google       | O dono decide o que fotografar; o guia avisa que tudo o que está na foto sai do servidor        |
| A foto fica guardada no Tetteo                                     | Só a marca e a legenda são gravadas; os bytes vivem na memória do trabalhador durante o turno e não entram na conversa guardada         | O Evolution guarda a mídia dele, como guarda a de qualquer conversa                             |
| A foto é reenviada à OpenAI a cada pergunta seguinte               | A imagem só vai no turno em que chegou; depois, a conversa leva o texto do turno e a resposta                                           | Para o Duke olhar de novo, o dono manda a foto outra vez                                        |
| Leitura errada de um número vira informação errada                 | As instruções mandam dizer que o dado veio da foto e não chutar o que não der para ler; o Duke não faz conta                            | Um número trocado e plausível só é percebido pelo dono, olhando a foto                          |
| O erro do Evolution ou da OpenAI vaza chave ou conteúdo no log     | Só um código curto do motivo é registrado (`[duke] foto não lida (…)`)                                                                  | —                                                                                               |
| O modelo escolhido não aceita imagem e o Duke busca outro caminho  | Não existe outro caminho: a recusa de capacidade vira um aviso fixo. Nenhum outro modelo, serviço ou chave é usado para ler a foto      | —                                                                                               |
| A prova com foto vira um jeito de mandar imagem pelo plano         | Mesmas travas do comando de prova: dentro do contêiner, com o segredo da subida, só para o dono; a imagem tem até 1 MB e nada é gravado | Quem tem root na VPS consegue. Já alcançava o banco e os tokens                                 |

### A tela (marco 5)

| Abuso                                                                     | Defesa                                                                                                                                                  | Resíduo                                                                                          |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Outro diretor abre `/duke` para ver a conexão, o número ou as conversas   | Toda página confere que o usuário da sessão é o dono da conexão da organização; quem não é recebe uma tela sem dado nenhum do Duke                      | Quem tem acesso ao banco lê                                                                      |
| Outro diretor chama uma ação da tela direto (pausar, parear, desconectar) | Cada ação roda no servidor e refaz a mesma conferência antes de tudo; o Next só aceita a ação vinda do próprio endereço do Tetteo                       | —                                                                                                |
| Quem não tem `duke.usar` descobre se o Duke existe                        | Sem a permissão o ícone não aparece e o endereço responde como página inexistente, com ou sem Duke                                                      | —                                                                                                |
| Diretor de outra organização enxerga este Duke                            | A conexão é buscada pela organização da sessão, nunca por um identificador vindo do navegador                                                           | —                                                                                                |
| Token, segredo do webhook ou telefone inteiro chega ao navegador          | A leitura da conexão não seleciona os campos cifrados; a tela nunca lê o segredo do webhook; o telefone sai só com os últimos dígitos                   | Disciplina em código novo                                                                        |
| Alguém com a sessão do dono aberta pareia o próprio aparelho              | O código exige um clique, vale 10 minutos e uma vez; pausar e revogar estão na mesma tela                                                               | Quem tem a sessão do dono tem o Duke: lê o histórico, pareia e desconecta. A defesa é a do login |
| O código de pareamento vaza por endereço, histórico do navegador ou log   | Volta só na resposta da ação, aparece uma vez e não entra em endereço; o log registra que foi gerado, nunca o código                                    | Quem vê a tela do dono naquela janela pode usar o código                                         |
| Um campo do navegador escolhe unidade, modelo ou instância alheios        | Unidade conferida contra as que o dono enxerga; modelo conferido contra a lista da conta naquela hora; instância só de conta particular do dono         | —                                                                                                |
| O histórico mostra dado pessoal de cliente ou de funcionário              | A tela recebe o que o dono escreveu, a transcrição, a marca da foto, a resposta e o nome e os argumentos de cada consulta; o resultado bruto não é lido | O que o dono escreveu ou ditou aparece como ele escreveu                                         |
| Texto de uma conversa executa código no navegador do dono                 | Todo texto é escapado pelo React; a tela não monta HTML com conteúdo de conversa                                                                        | —                                                                                                |
| Desconectar deixa a sessão viva na OpenAI                                 | Revogação no endereço publicado pela OpenAI; sem a confirmação, os tokens são apagados do mesmo jeito e a tela aponta as configurações do ChatGPT       | A OpenAI não oferece revogação por máquina para sessão transferida                               |
| Desconectar e uma renovação correm juntas, e um token novo sobrevive      | As duas usam a mesma trava do banco, por conexão                                                                                                        | —                                                                                                |
| Uma credencial nova chega durante a desconexão e é apagada junto          | O apagar só vale para a credencial que foi lida e revogada; se ela mudou, nada é apagado e a tela pede para conferir                                    | —                                                                                                |
| Quem é dono de dois Dukes vê, numa organização, o número da outra         | O canal da tela é buscado pela organização da conexão, e não só pela pessoa                                                                             | O comando `canal` ainda busca só pela pessoa                                                     |
| Desconectar por engano                                                    | Pergunta de confirmação; o dono e o modelo ficam, e entrar de novo reativa a mesma conexão                                                              | É preciso refazer o login no computador                                                          |
| A tela vira um caminho novo até o motor do plano                          | Nenhuma ação da tela faz inferência: listar os modelos e revogar a sessão não gastam o plano                                                            | —                                                                                                |
| Abrir o painel muitas vezes gasta chamadas à OpenAI                       | A lista de modelos só é pedida quando o dono clica em trocar                                                                                            | Cada abertura do painel faz duas consultas ao Evolution, de até 4 segundos                       |
| O Evolution fora do ar derruba o painel                                   | A consulta do número tem limite de tempo e falha sozinha: o bloco avisa e o resto abre                                                                  | —                                                                                                |
| O limite do plano acaba e o sistema procura outro caminho                 | Não existe outro caminho: a tela mostra "Limite de uso atingido" e o Duke para                                                                          | A faixa depende de a última fala gravada ter sido a do limite; o Duke não sabe quando ele volta  |

## O terceiro caminho até o motor

O desenho previa dois caminhos até o motor do plano: a mensagem do aparelho
pareado e a renovação, que não faz inferência. Em 30/12/2026 o dono decidiu
abrir um terceiro, para provar o Duke antes de o WhatsApp existir: o comando
`perguntar`, que chama `POST /api/duke/prova`.

Ele mantém a regra de que a assinatura só trabalha para o dono:

- só funciona de dentro do contêiner, com o segredo da subida;
- só responde para o dono da conexão, identificado pelo login dele no Tetteo;
- a resposta volta pelo SSH para o computador de quem tem a chave do servidor.

Quem tem acesso root à VPS consegue usá-lo. Essa pessoa já alcançava o banco e
o ambiente, de onde saem os tokens.

Desde a foto, a prova aceita uma imagem de teste de até 1 MB e uma pergunta
seguinte. As travas são as mesmas, a imagem é conferida pelos bytes como a do
WhatsApp, e nada da prova é gravado.

## O que ainda não existe

- O login não é feito pela tela: continua no computador do dono, e a
  credencial chega ao servidor por SSH.
- A tela não apaga conversas nem mostra o resultado bruto das consultas.
- Não há segundo fator próprio do Duke: quem tem a sessão do dono no Tetteo
  abre o painel.
- O painel não avisa antes de o limite do plano acabar. Ele mostra que acabou
  depois que o Duke recebeu a recusa da OpenAI.
- O Duke não responde em áudio e não lê vídeo, documento, PDF, figurinha nem
  foto de visualização única.
- O Duke não apaga nem borra nada de uma foto antes de enviá-la à OpenAI.
- A pergunta de prova pelo comando `perguntar` não entra no teto de 30 por
  hora nem deixa conversa no banco.
- A assinatura só pode trabalhar para o dono. Os marcos seguintes precisam
  manter isso: nenhum outro webhook, canal, App, rotina ou usuário alcança o
  motor do plano.
