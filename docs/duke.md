# Duke — operação

O Duke é o agente de IA do dono, movido pela assinatura do ChatGPT dele. O
desenho está em `docs/superpowers/specs/2026-12-30-duke-fase-1-design.md`.
Este guia cobre o que já está no ar.

## O que existe hoje (marco 1)

- O login oficial da OpenAI, feito no computador do dono.
- A credencial cifrada no banco do Tetteo, uma por organização, com um dono.
- A renovação automática, com uma renovação por vez.
- O motor que chama o modelo, ainda sem conversa: o WhatsApp chega nos marcos
  seguintes.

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

| Variável               | Efeito                                                                    |
| ---------------------- | ------------------------------------------------------------------------- |
| `DUKE_CREDENTIAL_KEY`  | Chave estável do cofre (32+ caracteres). Sem ela, deriva de `AUTH_SECRET` |
| `DUKE_RELOGIO_ENABLED` | `false` desliga o relógio da sessão                                       |

Trocar `AUTH_SECRET` sem ter `DUKE_CREDENTIAL_KEY` torna a credencial
ilegível. O efeito é o dono precisar entrar de novo; nenhum token fica
exposto.

## Quando algo dá errado

| Sintoma                                         | O que fazer                                                            |
| ----------------------------------------------- | ---------------------------------------------------------------------- |
| A conexão ficou em "precisa entrar"             | Rodar `entrar`, `provar` e `enviar` de novo                            |
| O servidor ficou mais de 30 dias sem renovar    | O mesmo: a sessão venceu                                               |
| `enviar` diz que o contêiner não foi encontrado | Conferir `filtroDoConteiner` em `destino.json`                         |
| `enviar` devolve 409                            | O Duke da organização já tem outro dono                                |
| `enviar` devolve 403                            | O usuário não tem `duke.usar` na rede inteira                          |
| Limite do plano atingido                        | Ver `https://chatgpt.com/settings/usage`. O Duke não usa outro caminho |

## Consumo, limite e desconexão

- **Ver o consumo e limitar este aplicativo:** `https://chatgpt.com/settings/usage`.
- **Cortar o acesso de vez:** desconectar o aplicativo "Tetteo" nas
  configurações do ChatGPT. A OpenAI ainda não oferece revogação por máquina
  para sessão transferida ao servidor.
