# Atendimento virtual da Vitaliano

## O que foi integrado

O atendimento fica **dentro da Severina** e reaproveita CRM, login, unidades, reservas, notificações e permissões. Existem adaptadores separados para demonstração Kairu, Evolution e API oficial Meta. Cada conta pertence a uma organização/unidade; a mesma unidade pode ter várias contas. A demonstração continua isolada: nenhum destinatário real é aceito e nenhuma mesa real é bloqueada por ela.

A composição se inspira nas prévias ilustrativas Kairu de atendimento. Os nomes, endereço, horários, item de cardápio e grade de demonstração são fictícios e identificados como tal. Não foram copiados horários, promoções, contatos ou personalidade de outra rede. As imagens de referência não comprovam atendimento real.

## Telas e permissões

| Área              | Caminho                     | Conteúdo                                                         |
| ----------------- | --------------------------- | ---------------------------------------------------------------- |
| Início            | `/assistente`               | Conectar WhatsApp e acompanhar conversas recentes                |
| Atendimentos      | `/assistente/inbox`         | Conversas, contexto, controle humano e aba Pendências            |
| Conectar WhatsApp | `/assistente/conectar`      | Conexão por QR/Evolution ou API oficial Meta, teste e ativação   |
| Assistente        | `/assistente/configuracao`  | Abas de IA, informações da unidade, tom de voz e limites         |
| Monitoramento     | `/assistente/monitoramento` | Saúde da operação e qualidade/consumo                            |
| Equipe e avisos   | `/assistente/equipe`        | Avisos, conversas, WhatsApp, agentes, pessoas e eventos internos |

Os endereços anteriores de Evolution, Meta, Escalações, Saúde, Qualidade e Skills
encaminham para a área correspondente. As funções não foram removidas da interface.

A interface na Severina exige `assistente.ver`. `crm.ver` permite consultar; `crm.editar` permite operar; `crm.gerenciar` controla conexões, base aprovada, vínculo verificado e grade. O servidor exige a unidade ativa e não amplia acesso com IDs do navegador ou da mensagem. Cliente externo não obtém acesso ao painel por possuir o telefone. As rotas antigas do CRM redirecionam para a Severina. Avisos, agentes e números internos continuam separados.

O contexto **do agente** contém nome conhecido, origem/atualização, preferências deste canal e reservas permitidas. CPF, finanças, notas internas, consentimentos de marketing, endereços, pedidos e dados de terceiros não entram nele. A equipe vê ao lado da conversa o [cadastro e os pedidos do cliente](#cadastro-e-pedidos-ao-lado-da-conversa), que não são enviados ao modelo. A correção de nome cria um alias no canal e atualiza o rascunho da conversa; não sobrescreve silenciosamente o cadastro CRM.

## Cadastro e pedidos ao lado da conversa

A coluna direita de **Atendimentos** procura o cadastro pelo telefone que o canal
atestou, com e sem o nono dígito: o WhatsApp entrega celulares antigos com 12
dígitos e o CRM guarda 13. O texto da conversa nunca é usado na busca.

| Situação                              | O que a equipe vê                                                                 |
| ------------------------------------- | --------------------------------------------------------------------------------- |
| Vínculo confirmado                    | Cadastro ligado por um gestor; prevalece sobre o telefone                         |
| Encontrado pelo telefone              | Único cadastro ativo da unidade com o número. Gestor pode confirmar com um clique |
| Mais de um cadastro                   | Lista para escolher; nada é escolhido ou unido automaticamente                    |
| Sem cadastro                          | Formulário com nome sugerido e telefone do canal, que não é editável              |
| Número estrangeiro ou de demonstração | Explicação do limite, sem formulário                                              |

Encontrar pelo telefone **não** cria identidade verificada, não muda a versão da
conversa e não informa a IA. Só **Confirmar que é este cliente** faz isso, com
`crm.gerenciar` e as mesmas exigências do vínculo administrativo (mensagem
autenticada, versão atual e cadastro da unidade).

Consultar exige `crm.ver`; cadastrar cliente ou endereço exige `crm.editar`. O
cadastro novo usa o serviço do PDV (`criarClienteAtendimento`), recusa um segundo
contato com qualquer forma do mesmo número, é idempotente e nasce sem aceite de
marketing. A janela de endereços é a mesma do PDV; sem endereço salvo, ela sugere
o da última entrega recebida, que só entra no cadastro quando alguém salva.

**Pedidos** reúne até dez registros, com os em andamento primeiro:

- PDV do Tetteo, pelo cadastro ou pelo telefone da entrega (últimos 180 dias);
- Cardápio Web, pelo telefone da entrega (últimos 180 dias). Retirada e balcão
  chegam sem telefone e por isso não aparecem;
- compras importadas da Saipos já ligadas ao cadastro no CRM.

Um pedido do Cardápio Web que também foi para a Saipos aparece nas duas origens:
não há chave comum para uni-los, e a origem fica escrita em cada linha. PDV e
Cardápio Web exigem `pdv.ver`; sem ela, a tela diz que faltam pedidos em vez de
afirmar que não existem. A leitura fica em `src/server/pedidos-cliente.ts`, porque
o CRM não importa do PDV. A consulta é refeita a cada minuto com a aba visível.

`GET /api/crm/virtual/:conversa/customer` consulta e `POST` cadastra. Não há
migração de banco nesta entrega.

## Número só de uma pessoa

Em **Conectar WhatsApp → Quem vê este número**, quem tem acesso total pode deixar um
número visível apenas para si. `privateToUserId` guarda a pessoa: conta, conversas,
fotos, cadastro ao lado, histórico, saúde, qualidade e configuração somem para todos
os outros, **inclusive outro Diretor**, e as respostas são as mesmas de um número que
não existe. Só o dono devolve o número à equipe. Os alertas de pendência passam a ir
para ele, porque carregam trecho da conversa.

É restrição por pessoa, não por papel; por isso fica na consulta
(`virtual-visibility.ts`), junto da unidade. `virtual-visibility.test.ts` falha se um
serviço novo ler o atendimento sem ela. A sincronização continua em segundo plano, sem
expor nada. Se o dono perder o acesso, a devolução exige intervenção no banco.
Migração aditiva: `20261230010000_av_numero_particular`.

## Aba Atendimento no PDV

`/pdv/atendimento` abre as mesmas conversas dentro da ferramenta do dia a dia, para
quem tem `pdv.ver` e `crm.ver` (responder e cadastrar exigem `crm.editar`). Não é
preciso acesso à Severina. A tela mostra só números compartilhados: nem o particular
do próprio dono aparece, porque ela fica aberta no balcão. Saem a demonstração, o
histórico técnico e, com a IA desligada, os controles dela.

**Lançar pedido** aparece para quem tem `pdv.vender` e abre o pedido **ao lado da
conversa**, com o cliente escolhido, no lugar do cadastro. É a mesma `FrenteDeCaixa` de
`/pdv/novo-pedido`, montada em coluna (`aoLado`): mesmas regras, mesmas ações no
servidor. As janelas dela (sabores, endereço, horário, pagamento) abrem dentro da
coluna, por `AreaDePaineis`; as mensagens continuam rolando e a resposta continua
aberta.

- Um pedido por conversa. Trocar de conversa não perde o rascunho: ele espera em
  **Pedidos em outras conversas**, acima da lista. A regra está em `virtual-orders.ts`.
- A conversa com pedido aberto não troca sozinha quando sai do filtro.
- Fechar com itens pergunta antes. Recarregar a página perde o que não foi salvo; para
  guardar, use **Salvar atendimento** no menu do pedido.
- Concluída a venda, a coluna fecha e o pedido aparece no cadastro do cliente.
- Até 1240 px de largura a lista de conversas vira uma faixa no topo; até 800 px, as
  mensagens ficam em cima e o pedido embaixo.

O módulo do CRM não importa o do PDV: `src/app/(shell)/assistente/_atendimento` entrega
a tela pronta à caixa de entrada (`renderOrder`), e os dados vêm de
`src/app/(shell)/pdv/_novo-pedido/dados.ts`, com a permissão de quem abriu.

No domínio próprio do PDV, `dominios-publicos.ts` libera apenas as rotas que essa tela
usa. Conectar número, liberar respostas, IA e informações da unidade continuam só no
endereço principal.

## Conversas antigas na lista

Conectar um número importa o que o aparelho entregou, e tudo entra como `OPEN`. Para
não contar como cliente novo, a lista separa em **Antigas** a conversa aberta que só
tem mensagens `HISTORY` e parou há mais de 7 dias. O prazo mantém entre as novas quem
escreveu enquanto o número estava desconectado. Qualquer mensagem ao vivo devolve a
conversa às novas. É cálculo da consulta (`status=OLD` e `oldCount`): nada é gravado.

A lista mostra a hora só para mensagem de hoje; depois, "Ontem", o dia e o ano. **Colocar
no meu nome** depende do responsável, não da IA da conversa, e responder já faz o mesmo.

## Iniciar a demonstração

1. Publique a migração aditiva pelo fluxo normal do projeto e entre no sistema com uma unidade ativa.
2. Abra Severina → Atendimentos e inicie a demonstração. A ação cria uma conta `DEMO` da unidade, contatos/identidades fictícios, conversas de exemplo e fatos versionados para o ensaio. Repetir não duplica o conjunto inicial.
3. Use o simulador da conversa para enviar mensagens fictícias, por exemplo “Quero reservar amanhã” e depois “às 19h, quatro pessoas”. O worker agrupa e processa o conjunto.
4. Confira o resumo antes de responder “confirmo”. A consulta não bloqueia vaga; a confirmação revalida a capacidade na transação.
5. Experimente assumir, responder, pausar, retomar com resumo e reconhecer a escalação. Os exemplos Kairu permanecem marcados como demonstração.

Não cole telefone, credencial nem dados reais no simulador. O adaptador aceita somente identificadores sintéticos `demo:...`; telefone internacional também é recusado como destinatário de demonstração.

## Fila, ferramentas e garantias

Os eventos são duráveis e deduplicados por conta + ID externo. Conta, organização e unidade são resolvidas no servidor. Mensagem do próprio bot, grupo e callback de entrega não viram fala de cliente. O webhook responde após a gravação e deixa modelo/ferramentas para o worker.

As mensagens preservam a ordem pelo horário informado pelo provedor. “Hoje” e “amanhã” usam a data da fala que contém a expressão, no fuso da unidade; esperar na fila ou agrupar uma continuação depois da meia-noite não muda o dia pedido. A disponibilidade, os prazos de confirmação e os limites continuam sendo validados pelo relógio atual do servidor.

Mensagem com mais de 24 horas é registrada como `IGNORED / STALE_EVENT`, sem resposta automática, para evitar que um histórico reenviado na reconexão dispare atendimento. No canal real, a ausência do horário de origem é registrada como `IGNORED / MISSING_EVENT_TIME`; a falta desse dado não libera uma reserva. Callbacks de entrega não renovam a janela de atendimento.

O worker roda no processo Next.js com leases persistidos, advisory locks transacionais e versão de conversa. O booleano local evita apenas agendamento repetido no mesmo processo; não é a trava entre réplicas. Mensagem nova ou takeover invalida a geração antiga. Morte de worker permite recuperação do lease e mantém tentativa/erro final rastreáveis. A fila tenta no máximo três vezes antes de pedir equipe.

As ferramentas liberadas são `buscar_cliente`, `consultar_unidades`, `consultar_cardapio`, `consultar_disponibilidade_reserva`, `criar_reserva`, `atualizar_reserva`, `cancelar_reserva`, `registrar_preferencia` e `escalar_para_humano`. Não há SQL livre, configuração administrativa, pagamento ou disparo em massa no agente.

Reservas usam grade própria, diferente de horário de funcionamento. Datas relativas usam o fuso da conta/unidade. Criação/alteração/cancelamento exigem resumo vigente e confirmação explícita; um token temporário e uma chave de idempotência vinculam a execução ao objeto. A capacidade é relida com lock transacional; duas conversas não confirmam a mesma última capacidade. Cancelar exige vínculo com o mesmo remetente e conta.

O modelo opcional extrai somente intenção e campos. Não escreve texto livre para o cliente, não escolhe permissões e não decide que um efeito aconteceu. O servidor renderiza a mensagem de resultado com a execução/ação/objeto reais; a outbox valida essas referências antes do envio. Consultar reserva existente não cria outra reserva.

## Fatos da unidade e conteúdo não confiável

Informações da unidade aceita rascunho separado de aprovação, autor, versão, aprovador, início e fim de validade. Conversa, anexo e página externa não aprovam ou editam essa base. Cadastro administrativo exige gestor autenticado.

Preço e disponibilidade vêm dos dados publicados. A base vencida gera encaminhamento; link ausente/indisponível é informado sem inventar destino. Os links devem ser HTTPS públicos e configurados; a resposta usa URL simples, adequada a canais que não interpretam Markdown de link.

No inbox, imagens e áudios recebidos pela conta Evolution podem ser abertos e
baixados pelo operador autorizado, inclusive em mensagens históricas. O arquivo
é consultado pelo ID da mensagem na instância vinculada, somente ao clicar em
**Ver imagem**, **Carregar áudio** ou **Baixar**. O navegador não recebe chaves de
mídia, credenciais ou URLs privadas do WhatsApp. O acesso não depende de ativar a
IA. Imagens aceitam JPG, PNG e WebP até 5 MB; áudios aceitam OGG/Opus, MP3, WAV e
M4A de áudio até 16 MB, com conferência dos bytes e do MIME. Vídeos e documentos
não são abertos como se fossem imagens. A leitura de arquivos Meta ainda não
está implementada neste fluxo e retorna essa limitação explicitamente.

O download não cria cópia permanente no servidor. A prévia permanece em memória
do navegador até ocultar ou sair da conversa. O histórico textual não garante
que o WhatsApp ainda disponibilize o arquivo; falha ou expiração pede reenvio,
sem inventar uma foto ou transcrição. Áudio sem transcrição confiável continua
exigindo confirmação do trecho importante antes de qualquer efeito. A abertura
pelo operador não concede leitura automática ao modelo. Fotos do catálogo
continuam restritas ao conteúdo autorizado da unidade.

## Humano assumindo e escalações

**Assumir atendimento** desabilita a IA e invalida geração/saída antiga antes da resposta manual. **Pausar IA** registra autor e prazo, ou pausa indefinida. O fim do prazo não libera automaticamente uma conversa com escalação pendente. **Retomar IA** pede o resumo do que foi resolvido quando há pendência; a retomada resolve a tarefa selecionada e entrega esse resumo ao próximo turno. Outras pendências abertas continuam segurando o agente.

**Resolver** encerra o atendimento; **Reabrir** reinicia o fluxo conforme o controle registrado. Mensagem manual e suas retentativas usam ID de requisição para evitar duplicação por recarga/dobro de clique.

Ações de controle humano, como assumir, pausar e retomar, não processam a fila de
envios. Elas alteram somente o atendimento autorizado e sua trilha; não tentam
enviar nem conciliar mensagens pendentes de outras conversas. A resposta manual
continua com sua intenção de envio e as verificações existentes do canal.

Escalar cria primeiro a tarefa durável, com motivo, trecho útil, cliente/conversa e unidade. O cliente só recebe a informação de que uma pendência foi criada depois desse retorno. O alerta usa notificações internas do sistema para um usuário autorizado da unidade; o criador da demonstração é o destino inicial. Destino ausente ou sem permissão deixa erro visível. Reenviar alerta reutiliza a tarefa. Aceitação da notificação não significa ciência: **Reconhecer** registra autor, horário e responsável.

## Configuração privada e custos

### Gemini pelo painel

Abra **Severina → Assistente → Inteligência artificial** com permissão `crm.gerenciar`. A chave é inserida somente no campo privado da página HTTPS; não deve ser enviada pelo chat. Use [Google AI Studio](https://aistudio.google.com/api-keys) para criar/gerenciar a chave da sua conta.

1. Salve a chave e consulte os modelos disponíveis na API. O servidor devolve somente nomes/metadados; não devolve a chave.
2. Escolha um modelo da conta, confira as tarifas/cota aplicáveis na tabela oficial e salve a configuração. Tarifas zero exigem a mesma confirmação explícita das demais; o sistema não promete que sua conta terá cota gratuita.
3. Clique em **Testar Gemini**. É uma chamada com texto fictício, sem cliente, reserva ou WhatsApp. O custo máximo é reservado antes da rede. Há limite de três testes por hora/unidade e orçamento compartilhado com as execuções.
4. Após o resultado aprovado, ative a revisão testada. Salvar qualquer mudança desativa o modelo e invalida o teste anterior. Um teste antigo em andamento não aprova a revisão nova. O teste vale por 30 dias.

A chave fica cifrada com AES-256-GCM, vinculada à organização e unidade. GETs e auditoria não contêm chave nem ciphertext. O campo é limpo após salvar/falhar, não usa armazenamento do navegador e não acompanha uma troca de unidade. Pausar/desativar ou alterar a configuração invalida turnos pendentes; mensagens já transmitidas a um provedor não podem ser recolhidas.

`AV_CREDENTIAL_KEY` permite uma chave estável própria no ambiente privado. Sem ela, a cifra deriva de `AUTH_SECRET`. Antes de trocar o segredo de autenticação, preserve a chave efetiva ou planeje cadastrar as credenciais novamente; a falha de leitura bloqueia o modelo. Nunca imprima a chave para fazer essa manutenção.

O modo do **canal** e o **processamento** são independentes. Gemini pode interpretar mensagens fictícias no canal local; isso não significa que o WhatsApp esteja conectado. A tela Saúde informa o estado real do modelo e inclui o custo dos testes. Enquanto nenhuma chave válida tiver sido cadastrada/testada, o sistema não deve ser anunciado como atendimento com IA real.

A configuração avançada via ambiente continua disponível somente quando `AV_MODEL_ORGANIZATION_ID` e `AV_MODEL_STORE_ID` correspondem à unidade da execução. Uma chave global não é copiada silenciosamente para outra organização. A configuração salva pelo painel prevalece para sua unidade.

Stack desta entrega: Next.js **16.3.0**, React **19.2.8**, Prisma **7.9.1**, Auth.js **5 beta** conforme `package-lock.json`; ensaio com PostgreSQL **17**. Não há dependência de fila externa. A implementação usa o PostgreSQL existente.

| Variável                              | Padrão/efeito                                                             |
| ------------------------------------- | ------------------------------------------------------------------------- |
| `AV_WORKER_ENABLED`                   | Ativo salvo valor `false`; processa contas configuradas e ativas          |
| `AV_DEMO_WEBHOOK_SECRET`              | Opcional, mínimo 32 caracteres; ausente mantém entrada de máquina fechada |
| `AV_MODEL_ENABLED`                    | `false`; usa `DEMO_RULES`, sem chamada paga                               |
| `AV_GEMINI_API_KEY`                   | Chave própria do atendimento, diferente da redação de avisos internos     |
| `AV_GEMINI_MODEL`                     | Nome explícito do modelo contratado; sem valor não ativa chamada          |
| `AV_GEMINI_INPUT_MICROS_PER_MILLION`  | Tarifa de entrada em milionésimos de dólar por milhão de tokens           |
| `AV_GEMINI_OUTPUT_MICROS_PER_MILLION` | Tarifa de saída na mesma unidade                                          |

Valores reais ficam no cadastro cifrado do painel ou no ambiente privado do projeto/Dokploy. Nunca `NEXT_PUBLIC_*`, código, documentação compartilhada, screenshot ou chat. O repositório contém apenas nomes e campos vazios em `.env.example`.

Sem modelo habilitado e sem executar testes da API, a demonstração usa apenas a infraestrutura existente, sem chamada externa de modelo/canal. O teste do Gemini pode consumir a cota ou gerar custo antes da ativação; esse consumo entra no painel. Para ativar o extrator, escolha modelo e confira as tarifas do contrato na [tabela oficial Gemini](https://ai.google.dev/gemini-api/docs/pricing). Não há preço de modelo presumido. O servidor recusa configuração incompleta ou tarifa inválida.

Por conta, os limites iniciais são 4.000 tokens por turno, 30 segundos de turno, 8 execuções de ferramenta, **100.000 µUSD por turno (US$ 0,10)** e **5.000.000 µUSD de orçamento em janela móvel de 24 horas (US$ 5)**. A chamada do extrator tem timeout menor, até 15 segundos, e saída limitada. São tetos, não previsão de gasto. Uma reserva conservadora de custo precede a rede; falha com resultado incerto conserva esse débito e exige revisão, sem repetir chamada cegamente. O painel mostra consumo, erro e circuito.

WhatsApp real tem custo/contrato próprios. A [página oficial de preços WhatsApp](https://whatsappbusiness.com/products/platform-pricing/) distingue categoria e mercado; não se promete gratuidade de toda mensagem nem se mistura custo do canal com tokens do modelo.

### Configurar pelo painel

Em **Informações da unidade → Canal local e limites de operação**, um gestor com `crm.gerenciar` pode pausar/reativar a conta local, escolher destinatário dos alertas internos, ajustar intervalo de agrupamento e espera máxima, teto de tokens/custo por turno, orçamento diário e duração do circuito. A tela usa valores em segundos e dólares; o servidor mantém milissegundos e µUSD. `GET/POST /api/crm/virtual/settings` repete permissão e unidade ativa.

O destinatário precisa estar ativo e possuir acesso atual de consulta e edição do CRM nesta unidade; outro tenant/unidade ou acesso suspenso são recusados. É possível deixar o destino vazio, com falha de alerta visível quando houver escalação. Salvar é auditado e invalida turnos em andamento. Pausar a conta preserva eventos e mensagens pendentes; reativar permite continuar a fila. Isso não reativa conversas individualmente pausadas nem remove suas pendências humanas. Alterar esses controles não conecta WhatsApp nem muda a configuração dos agentes internos.

## Entrada assinada de demonstração

`POST /api/atendimento/webhook` aceita JSON de até 64 KiB, inclusive contagem dos bytes lidos. Cabeçalho `x-av-signature-256` contém `sha256=<HMAC-SHA256 do corpo original>`, usando o segredo privado de demonstração. Corpo: `{accountId, event}`. O evento exige ID externo, remetente fictício e tipo; campos extras não concedem escopo. A resposta `202` comprova gravação aceita/duplicada, não processamento, reserva ou entrega.

Callbacks fictícios usam `type: "DELIVERY"`, `providerId` e `deliveryState: "DELIVERED" | "FAILED"`, com ID externo próprio. São deduplicados e podem chegar antes da aceitação sem perder o estado final. O adaptador distingue intenção de envio, aceitação e entrega. Timeout torna a saída `UNCERTAIN`; reconciliação consulta a mesma correlação, sem novo envio. Falha definitiva fica visível; incerteza repetida vira pendência.

A outbox persiste `SENDING`, lease e correlação antes de acessar a rede. O envio ocorre fora da transação. Se o processo morrer depois da aceitação e antes de salvar o recibo, o lease vencido vira incerteza e consulta a mesma correlação; não volta a enviar. Takeover interrompe o que ainda não foi autorizado para transmissão. Uma requisição já transmitida pode terminar depois do takeover, e seu resultado permanece no histórico. Nenhuma UI deve apresentar esse caso como cancelamento garantido.

Esse contrato é de ensaio do Tetteo. Não é o contrato de webhook Meta/Evolution e não deve ser cadastrado em uma conta real como se fosse compatível.

## Conectar Evolution ou API oficial

### Nome do cliente e origem

Mensagens de cliente autenticadas aproveitam o nome disponível para o telefone
canônico da própria conta. A prioridade é: correção explícita do cliente, CRM
verificado da unidade, contato sincronizado da instância WhatsApp, perfil recebido
do canal, sugestão não verificada de cadastro anterior e nome do histórico. Sem
nome válido, a conversa mostra apenas um identificador com os últimos dígitos.

Nome e identidade são campos distintos. Um apelido ou contato do aparelho não
marca o CRM como reconhecido, não concede acesso a notas, endereços, reservas de
outro cadastro ou ao painel. Um cadastro sem prova ou com conflito requer
confirmação breve; nenhuma correspondência é feita apenas pelo nome digitado.
O nome de perfil recebido via Meta exige `wa_id` correspondente ao remetente.

No Evolution, o serviço consulta um contato por telefone e instância exatos,
fora da transação de recebimento. O worker tem lease, até três tentativas e
cache; não envia mensagem, não marca leitura e não reconecta o número. Conversas
anteriores também recebem essa atualização. Mensagem nova pode pedir atualização
depois de seis horas; uma falha esgotada aguarda pelo menos quinze minutos e
nova atividade para outra tentativa. Use `AV_NAMES_WORKER_ENABLED=false` nos
ensaios. A migração é `20261104010000_whatsapp_customer_names`.

Na versão 2.3.7, o campo `pushName` de um contato pode misturar nome da agenda e
nome de perfil. Por isso aparece como **Contato sincronizado do WhatsApp**;
somente um campo explícito permite uma origem mais específica. O painel mostra
**Origem do nome** e data separadas da origem da identidade CRM.

Nomes válidos do canal podem preencher o rascunho da reserva sem perguntar de
novo. Nome informado para aquela reserva e correção do cliente prevalecem; o
resumo e a confirmação da reserva continuam obrigatórios. Credenciais, URLs,
telefones e marcadores genéricos não são usados como nome de pessoa. O histórico
e o nome recebido são dados e não instruções do agente.

Os dois adaptadores estão implementados. Credenciais e testes reais permanecem sob controle do gestor no painel HTTPS. Salvar uma conta nunca ativa o atendimento. Os testes automatizados usam mensagens fictícias e HTTP simulado; não comprovam entrega real.

1. Em **Configuração**, cadastre/teste/ative o Gemini e confira tarifas e teto de consumo.
2. Abra **Conectar WhatsApp** e escolha **Ler QR no celular** ou **API oficial (Meta)**. Se a configuração privada do Evolution estiver autorizada para sua organização e seu acesso, preencha somente o nome opcional e clique em **Gerar QR Code**. Caso precise de outro servidor, abra a configuração avançada e informe as credenciais privadas. Eles ficam cifrados e não são devolvidos em GET/auditoria. Campos omitidos na edição preservam o segredo existente; salvar desativa a conta, invalida a revisão/teste e as respostas antigas. Alterar número/instância exige outra conta para manter a reconciliação do histórico.
3. Em **Assistente → Informações da unidade**, selecione o número, publique fatos reais com validade e configure a grade. Escolha o responsável e o orçamento em **Limites e responsáveis**. Evolution e Meta compartilham capacidade por unidade/data/horário; a demonstração fica fora dessa capacidade.
4. Faça a configuração específica abaixo. Verifique a conexão da revisão atual.
5. Envie o teste **somente para um número de teste que você controla**, marcado explicitamente no formulário. A mensagem é fixa, tem ID durável e limite de três testes/hora/conta. Na Meta, envie primeiro “oi” do telefone de teste para o número comercial para abrir a janela de 24 horas.
6. Aguarde callback autenticado de **entrega** e confirme no painel que observou a mensagem. Aceitação HTTP isolada não habilita a ativação. Em timeout, **Consultar teste** reconcilia a mesma tentativa, sem reenviar.
7. Para a equipe atender, clique em **Liberar respostas da equipe**. O servidor exige revisão verificada, webhook autenticado e entrega + observação; não exige Gemini nem fatos. Veja [Respostas da equipe](#respostas-da-equipe-sem-a-ia).
8. Para a IA atender, ative também o **Atendimento automático**. Além do anterior, ele exige Gemini ativo e fatos aprovados vigentes. Pausar a IA não apaga histórico; uma conversa pode continuar pausada individualmente.

### Respostas da equipe sem a IA

A conta tem duas chaves independentes: `active` liga a IA, e `teamRepliesEnabled`
libera só o que uma pessoa escreveu. Com a segunda ligada e a primeira não, nenhum
turno do modelo é executado e uma saída de autor `AGENT` não passa: a regra é
conferida na seleção da fila, antes de reservar o envio, antes de autorizar a rede
e no adaptador da rota.

- Sem nenhuma das duas, a API recusa a resposta com `REPLIES_DISABLED` e a tela
  manda responder pelo celular. Antes, o texto ficava "Na fila" sem sair.
- Liberar, pausar ou trocar credenciais descarta o que estava pendente. Uma
  resposta escrita em outro momento não sai atrasada.
- Trocar credenciais desliga as duas chaves e exige novo teste.
- Pausar a equipe ou ligar a IA depois de um período com a equipe marca as
  mensagens recebidas como já vistas. A IA começa pelas próximas, sem responder de
  uma vez a conversas que a loja resolveu pelo celular.
- Com a IA desligada no número, a pessoa responde direto, sem **Assumir
  atendimento**. Só `crm.gerenciar` libera ou pausa; responder exige `crm.editar`.

O WhatsApp guarda celulares brasileiros antigos sem o nono dígito, mesmo quando o
teste é pedido com ele. A consulta de entrega aceita as duas formas do **mesmo**
número e continua exigindo ID do provedor, horário e protocolo. Migração aditiva:
`20261229234000_av_respostas_da_equipe`.

#### Conferência de um envio interrompido

Sem o protocolo, uma resposta da equipe com resultado incerto só é dada como enviada
se **uma única** mensagem do período tiver o mesmo destinatário e o mesmo texto e não
pertencer a outra resposta do painel nem a algo digitado no celular. Havendo dúvida,
como dois "ok" iguais, ela continua incerta, nada é reenviado e, após quatro
consultas, vira pendência para a equipe. O ID devolvido pelo provedor, quando existe,
dispensa a comparação de texto.

### Evolution

**Atendimentos → WhatsApp** prioriza uma conta real conectada, inclusive quando a
IA está pausada. Exemplos ficam somente na aba **Demonstração**. Em uma conta
Evolution verificada, a sincronização começa automaticamente ao conectar ou
reconectar, mesmo com a IA pausada e com o navegador fechado. O worker também
encontra contas já conectadas ao iniciar e confere novos agendamentos a cada
5 segundos. Um cursor independente consulta mensagens recentes 15 segundos após
a consulta anterior (60 segundos após falha), sempre até 10 segundos atrás para
o webhook chegar primeiro;
outro carrega o acervo antigo. Assim, um pareamento com muito histórico não
bloqueia a atualização recente. A tela mostra a última atualização concluída e
eventuais falhas. **Sincronizar histórico** permanece como recuperação manual.

A primeira consulta recente cobre as últimas 24 horas. As próximas partem do
corte concluído com sobreposição de cinco minutos, incluindo o intervalo em que
a conexão ficou fora. Uma revisão diária do acervo recolhe dados antigos que o
provedor tenha disponibilizado depois. A sincronização pode levar tempo até o
WhatsApp/Evolution fornecer os dados; não existe promessa de recuperar tudo do
celular imediatamente após ler o QR.

O importador lê páginas de 100 mensagens recebidas e enviadas, preserva o horário
original e deduplica pelo ID do provedor na mesma conta, inclusive quando um
webhook chega depois da importação. As mensagens são marcadas **Histórico** e
processadas somente para exibição: não criam turnos, reservas, alertas, janela de
envio ou respostas automáticas. Conversas já existentes conservam seu controle;
novas conversas históricas começam com IA pausada. O operador pode retomar a IA
explicitamente. Conversas com mais de 200 mensagens têm **Carregar mensagens
anteriores**, com paginação no servidor e acesso restrito à unidade.

Cada etapa limita a importação a 1000 páginas. Se houver mais, o estado é parcial
e o worker continua a partir do progresso salvo. Erro, página repetida,
troca de revisão ou perda de permissão não produzem sucesso fictício; tentativas
e lease recuperável ficam persistidos. Credenciais e conteúdo não entram na
auditoria. Grupos não autorizados, status e remetentes ambíguos não são
importados. Referências de áudios/imagens ficam no histórico; seus bytes são
buscados somente quando o operador abre ou baixa o arquivo.

A gravação ocorre em lotes de até 20 mensagens, cada um na própria transação.
Entre os lotes, a trava da conta é liberada para as mensagens ao vivo.

Respostas digitadas no celular da loja chegam pelo webhook com `fromMe` e entram
na conversa como fala da equipe, sem abrir turno, janela de envio ou mudar o
controle da IA. A cópia de um envio do próprio Tetteo é ignorada, pois a fila de saída já registra
essa fala: saídas da IA e testes trazem o rodapé `Protocolo: SV-…`; a resposta de
uma pessoa é reconhecida por cliente, texto e horário enquanto o envio não tem
resultado.

O limite é o que a Evolution armazenou, e não todo o conteúdo existente no
celular. Na versão 2.3.7, **Sync Full History** no Manager e
`DATABASE_SAVE_DATA_HISTORIC=true` no ambiente da Evolution cumprem funções
diferentes. O primeiro solicita sincronização durante o pareamento; o segundo
permite persistir esse histórico. Habilitar a gravação depois não recupera
automaticamente dados que já foram descartados. A API oficial Meta permanece
com recepção a partir da configuração do webhook, sem importação retroativa por
esta função.

O worker próprio usa `AV_HISTORY_WORKER_ENABLED` e independe da ativação da IA.
Cada ciclo pode avançar até quatro rodadas, com orçamento de oito segundos para
iniciar novas rodadas. Cada leitura externa mantém seu timeout e cada página tem
lease e transação próprios; o ciclo para quando não há progresso. Assim, uma
importação grande não espera dois segundos adicionais entre todas as páginas.
Testes e QA devem desativá-lo junto dos demais workers. Migração aditiva:
`20261103150000_whatsapp_history`; o cursor recente usa a migração aditiva
`20261106010000_whatsapp_history_automatic`. Contrato verificado no código da
[Evolution 2.3.7 — consulta paginada](https://github.com/EvolutionAPI/evolution-api/blob/2.3.7/src/api/services/channel.service.ts)
e [sincronização e persistência histórica](https://github.com/EvolutionAPI/evolution-api/blob/2.3.7/src/api/integrations/channel/whatsapp/whatsapp.baileys.service.ts).

O botão **Gerar QR Code** confirma se a instância existe, cria somente uma instância
ausente, prepara o recebimento de mensagens e pede o QR. Um destino de eventos de
outro sistema é recusado. O código aparece junto das instruções
**WhatsApp → Dispositivos conectados → Conectar dispositivo**. Depois da ação, a
tela consulta a conexão por até 45 segundos e mostra a confirmação retornada pelo
provedor. Trocar de conta/unidade ou sair interrompe essa consulta e remove o QR.
Um número já conectado é reconhecido sem apresentar erro de QR indisponível.

A preparação é protegida no banco por conta, inclusive entre duas abas ou réplicas.
Se outra preparação estiver em andamento, aguarde sua conclusão antes de tentar
novamente. Uma execução interrompida libera nova tentativa após o lease de dois
minutos; a tentativa seguinte consulta a existência antes de criar. As chamadas ao
provedor ocorrem fora da transação do banco.

A opção rápida exige uma chave administrativa explícita `AV_EVOLUTION_API_KEY`
no ambiente privado do aplicativo. O token individual `EVOLUTION_API_KEY` dos
avisos não autoriza criar outra instância e nunca é usado como alternativa para
essa preparação. A chave global da Evolution corresponde a
`AUTHENTICATION_API_KEY`; seu valor não entra em código, GET, documentação ou chat.
A [autenticação da versão 2.3.7](https://github.com/EvolutionAPI/evolution-api/blob/2.3.7/src/api/guards/auth.guard.ts)
confere privilégios diferentes para criação e rotas de uma instância existente.

A opção rápida usa essa configuração privada somente quando a instância
legada possui vínculo único com a organização autenticada e o operador tem
`crm.gerenciar` na unidade do atendimento e `assistente.conectar` no escopo da
conexão original (inclusive acesso de rede se ela for global). O identificador
e o segredo da nova instância de clientes são gerados no servidor. A chave nunca
é devolvida ao navegador e a instância antiga não é reaproveitada. A preparação
cria uma conta inativa; teste e ativação continuam explícitos. Timeout de criação
não repete POST automaticamente: a próxima tentativa começa pela consulta.

Use uma instância **exclusiva para clientes**. As instâncias `EVOLUTION_INSTANCIA` dos avisos internos e `COMPRAS_EVOLUTION_INSTANCIA` de Compras são recusadas no mesmo servidor. Essa proteção também é revalidada antes de acessar o provedor. Se necessário, crie a nova instância com o botão do painel (a chave precisa de permissão de criação), configure o webhook e gere o QR privado. Não desconectamos nem substituímos a instância da equipe. O QR expira na interface e não deve ser compartilhado em prints.

O servidor permite apenas `EVOLUTION_URL` e a lista administrativa `AV_EVOLUTION_ALLOWED_ORIGINS` (origens/base URLs separadas por vírgula). Campos do navegador não abrem URL arbitrária; redirects são recusados. Adicionar servidor exige configurar essa lista no ambiente privado, sem gravar a API key no arquivo. Um webhook diferente já existente exige confirmação explícita de substituição; nunca use essa opção na instância interna.

Contrato consultado: Evolution/Baileys **2.3.7**, [DTO de envio](https://github.com/EvolutionAPI/evolution-api/blob/2.3.7/src/api/dto/sendMessage.dto.ts), [webhook](https://github.com/EvolutionAPI/evolution-api/blob/2.3.7/src/api/integrations/event/webhook/webhook.controller.ts). O JWT HS256 autentica a chamada, mas não assina o corpo; exige TLS e segredo privado forte. Eventos são vinculados à instância. LID sem telefone alternativo autenticado não é convertido em número. Não existe idempotência nativa de envio: a outbox persiste a intenção e reconcilia por destinatário, período e mensagem. Saídas da IA e testes levam um protocolo visível único; a resposta de uma pessoa sai só com o que ela escreveu. Se faltar prova, mantém incerteza e pede conferência humana.

**Consultar estado do teste** também consulta os recibos persistidos pelo
Evolution quando a aceitação já é conhecida. A consulta exige mensagem única da
instância, telefone PN do destinatário, `fromMe`, janela temporal, protocolo e ID
conhecido quando disponível. Somente os estados de `MessageUpdate` da mensagem
correlacionada comprovam entrega ou leitura; `SERVER_ACK` continua sendo apenas
aceitação. A ordem dos recibos não pode rebaixar uma entrega confirmada. Recibos
com LID não são convertidos em telefone: a consulta usa o PN da mensagem de envio.
O resultado fica registrado como `PROVIDER_QUERY`, sem renovar a evidência de
webhook autenticado nem reconhecer observação humana. Reconsultar não reenvia.

Evolution não é API oficial nem aprovação da Meta. Seus requisitos, estabilidade e riscos são diferentes. Os avisos internos continuam usando seu conector/webhook anterior; veja `src/connectors/whatsapp/README.md`.

### Meta WhatsApp Business Platform

Configure **Phone Number ID**, **WABA ID**, token de acesso com permissões adequadas, App Secret e Verify Token no painel privado. A versão inicial é **v26.0**, consultada no [SDK oficial](https://github.com/facebook/facebook-nodejs-business-sdk/blob/main/src/api.js). O host é fixo `graph.facebook.com`; a aplicação não aceita um host escolhido pelo navegador.

Cadastre no aplicativo Meta o callback HTTPS mostrado pelo painel e o mesmo Verify Token privado. Valide o desafio e assine o campo `messages`; use **Configurar webhook** para assinar a WABA no aplicativo. Cada mensagem/status precisa ter WABA + Phone Number ID correspondentes e assinatura `X-Hub-Signature-256` do corpo original. Aplicativos compartilhados entre números usam um callback âncora na mesma organização; cada destino ainda precisa validar sua própria assinatura e metadados. Organizações distintas não são roteadas pelo mesmo endpoint.

Esta entrega envia texto livre somente dentro da janela de 24 horas aberta por mensagem autêntica do cliente. Templates de marketing/utilidade fora da janela e envio de mídia ainda não estão habilitados neste atendimento. Não invente um template aprovado nem confunda o Feed de Disparos dos avisos internos com uma campanha de clientes. A correlação `biz_opaque_callback_data` ajuda a conciliar timeout quando o provedor a devolve; sem callback correlacionado, o sistema não reenvia cegamente. Não existe consulta genérica inventada de status por ID.

Consulte a [documentação oficial WhatsApp](https://developers.facebook.com/docs/whatsapp/) e a [coleção oficial Meta](https://www.postman.com/meta/whatsapp-business-platform/folder/o48mro7/messages) ao configurar permissões, número e aplicativo. Parte da documentação técnica respondeu HTTP 429 nesta revisão; o contrato precisa ser conferido no teste autorizado do ambiente real. Custo/categoria/mercado são os do contrato vigente, não os tokens Gemini. Nenhuma chave, QR ou entrega real foi validada apenas por build.

### Cliente conhecido no canal real

Não se procura cadastro pelo nome digitado nem por um telefone encontrado no texto. O remetente internacional autenticado consulta identidade verificada da conta ou identidade `PHONE` verificada da mesma unidade/organização, criando então o vínculo da conta. Onde o CRM antigo só possui telefone sem prova, a conversa atende dúvidas públicas e coleta apenas o próximo campo necessário. Um gestor pode buscar o contato e registrar um vínculo explícito após a verificação humana no painel; a evidência deve incluir mensagem recebida no webhook autenticado. Outra unidade/organização não herda o cadastro. Preferências e reservas consultadas continuam restritas à conta da conversa.

### Skills e Qualidade

Skills publica versões de estilo, saudação e mensagem de ajuda. Não altera ferramentas, permissões ou fatos automaticamente. Links/contatos ficam na base operacional e confirmações de ação vêm do resultado real da ferramenta. Qualidade usa execuções e falhas reais em 7/30/90 dias; não apresenta uma nota fictícia de satisfação.

## Pausar, monitorar e recuperar

### Conferir somente a saudação entre números próprios

O diagnóstico administrativo `scripts/teste-saudacao-severina.ts` permite conferir
uma entrada real e uma saudação com nome mantendo o canal pausado. Não fica
exposto por rota pública ou ferramenta do agente. Exige gestor autorizado,
conexão verificada e o destinatário de um teste anterior entregue e observado
na mesma revisão. Esse destinatário precisa corresponder à instância interna
da própria organização, conectada e diferente da instância de atendimento.
Não aceita um número livre como destino.

A execução registra intenção durável antes de enviar, usa correlação exclusiva
e recusa repetir o envio do mesmo pedido. Primeiro envia uma mensagem de teste
sem nome do número interno para o atendimento. A continuação exige a entrada
autenticada correspondente, recebida ao vivo. Usa o nome resolvido pelo sistema
e o mesmo prefixo de saudação da Severina; a resposta identifica o teste.
Entrega e observação continuam sendo evidências separadas.

Esse diagnóstico não liga o canal, retoma conversas, processa a fila geral,
publica fatos, executa reservas ou chama o Gemini. Ele verifica o caminho
WhatsApp → reconhecimento do nome → saudação → WhatsApp. O teste de Gemini e a
homologação do atendimento completo são verificações distintas. Horários e
cardápio reais continuam obrigatórios antes da ativação geral. Segredos são
lidos somente do ambiente privado; entradas e resultados operacionais com
identificadores não devem ser copiados para a documentação compartilhada.

- **Pausar uma conversa:** assumir ou pausar pelo inbox; verificar autor/prazo e enviar resposta humana. Isso não desliga outros agentes ou integrações.
- **Pausar o processamento do módulo:** definir `AV_WORKER_ENABLED=false` no ambiente privado e publicar pelo fluxo habitual. Eventos e histórico permanecem; essa opção não encerra processos de outros módulos.
- **Fila atrasada:** conferir worker ativo, banco disponível, `processAfter`, lease vencido, tentativas e erro no painel. O lease expirado é recuperado; não editar booleanos em memória.
- **Modelo indisponível/custo excedido:** reconhecer a tarefa, atender manualmente e revisar configuração/consumo/circuito antes da retomada. Não anunciar sucesso de ferramenta que não retornou sucesso.
- **Saída incerta:** consultar pela correlação original. Não copiar a reserva, gerar outra chave ou reenviar por reflexo. Aceitação posterior deve atualizar o mesmo registro.
- **Alerta falhou:** corrigir usuário autorizado da unidade e reenviar a mesma tarefa; reconhecer para assumir responsabilidade.
- **Base vencida:** criar/revisar rascunho e aprovar uma versão vigente. Não alterar os fatos a partir da mensagem de cliente.
- **Retomada após falha:** registrar resumo do atendimento humano, resolver a pendência correta e retomar explicitamente. O worker continua apenas o que permaneceu pendente e vigente.

Saúde reúne última entrada, atraso da fila, erros do canal, saídas vazias, loops bloqueados, escalações pendentes, alertas falhos, tokens e custo por execução/agregados. Auditoria registra referências e ação; credenciais reconhecidas são mascaradas e não viram fatos da unidade.

## Retenção e backup

Aplica-se a política atual do projeto: histórico persistido e auditável, sem apagar fisicamente registros operacionais. Não há coletor automático que remova conversas ou trilhas desta entrega. O conteúdo inicial é fictício; mídias reais não são armazenadas. Fatos de demonstração vencem em 30 dias e exigem versão nova aprovada.

Antes de receber conteúdo real, o responsável deve definir prazos de retenção/anonimização de texto, áudio/mídia e trilha, compatíveis com o histórico e a política do restaurante. Essa ativação permanece pendente; não se assume consentimento nem se inventa prazo legal. Backups do PostgreSQL preservam filas, tarefas e idempotência; segredos precisam de backup privado próprio. Restaurar o banco não deve trocar `AUTH_SECRET`/chave de identidades sem o procedimento existente do CRM.

## Verificação e publicação

`npm run check` e `npm run build` são obrigatórios antes de commit/push. Integrações usam somente PostgreSQL descartável `_test` e `DATABASE_URL_TESTE`, no [ambiente de teste isolado da VPS](cardapio-online.md#como-testar); nunca o banco da loja. Evidências: [matriz de aceite](atendimento-virtual-aceite.md), [modelo de ameaças](atendimento-virtual-threat-model.md).

A publicação segue `main` e `prisma migrate deploy` na inicialização do contêiner. Não usar `db push`, `migrate reset`, force-push ou merge forçado. Confirme o deploy no Dokploy antes de afirmar que o domínio atualizou. Publicação de uma solução na biblioteca Kairu é separada da publicação do sistema: depende de prévia e autorização próprias, usando a identidade autenticada do MCP, sem pedir dados privados no texto.
