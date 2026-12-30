# Duke — modelo de ameaças

Cobre o que o marco 1 pôs no ar: o login da assinatura do ChatGPT, a
credencial no servidor e a renovação. O canal de WhatsApp, as ferramentas e a
tela entram aqui quando forem construídos.

## O que precisa ser protegido

| Ativo                             | Por quê                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------ |
| Token de renovação do ChatGPT     | Dá acesso contínuo ao plano do dono. Rotativo: usado duas vezes, mata a sessão |
| Token de acesso                   | Uma hora de uso do plano                                                       |
| ID token                          | Identifica a conta do dono na OpenAI                                           |
| A chave do cofre                  | Abre os três acima                                                             |
| O vínculo "quem é o dono do Duke" | Decide quem fala com o Duke e quem vê as conversas dele                        |

## Fronteiras de confiança

1. **Computador do dono ↔ OpenAI.** Login pelo navegador, com PKCE, `state` e
   `nonce`. O Tetteo nunca vê a senha.
2. **Computador do dono ↔ VPS.** SSH. A credencial atravessa pela entrada
   padrão, uma vez.
3. **Internet ↔ aplicação.** A rota de importação fica fora do login, atrás do
   segredo da subida.
4. **Aplicação ↔ banco.** Tokens cifrados com chave que não está no banco.
5. **Aplicação ↔ OpenAI.** Renovação e inferência, com o token de acesso.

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

## O que o marco 1 não faz

- Não há inferência no servidor: o motor existe, mas nada o chama ainda.
- Não há tela nem botão de desconectar: a revogação é feita nas configurações
  do ChatGPT.
- A assinatura só pode trabalhar para o dono. Os marcos seguintes precisam
  manter isso: nenhum outro webhook, canal, App, rotina ou usuário alcança o
  motor do plano.
