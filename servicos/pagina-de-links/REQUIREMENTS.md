# Requisitos

Situação: ✅ atendido e testado · 🟡 parcial · ⬜ pendente.

## Funcionais

| ID   | Requisito                                                                                                     | Situação                                                                              |
| ---- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| RF01 | Mostrar marca, slogan e nota consolidada pesada pelo número de avaliações                                     | ✅                                                                                    |
| RF02 | Listar lojas na ordem cadastrada, com foto, região, nota, selo e status                                       | ✅                                                                                    |
| RF03 | Abrir sozinha a primeira loja em funcionamento                                                                | ✅                                                                                    |
| RF04 | Permitir várias lojas abertas ao mesmo tempo, com animação de altura                                          | ✅                                                                                    |
| RF05 | Calcular o status pelo horário, com turno que passa da meia-noite, delivery separado do salão e dias fechados | ✅                                                                                    |
| RF06 | Mostrar por loja as ações com destino cadastrado (pedir, mapa, WhatsApp), em nova aba                         | ✅                                                                                    |
| RF07 | Mostrar indicadores de tempo só com loja aberta e dado confiável; atualizar sozinho                           | ✅ (fontes de demonstração e previsão)                                                |
| RF08 | Calcular indicadores a partir de eventos de pedido reais                                                      | 🟡 regra pronta e testada; falta a fonte (Saipos)                                     |
| RF09 | Links de apoio: trabalhe, reserva (com estado "Em breve"), sugestão                                           | ✅                                                                                    |
| RF10 | Receber sugestões com validação na tela e no servidor, com registro e status                                  | ✅ (arquivo local)                                                                    |
| RF11 | Carrossel de avaliações positivas, uma de cada loja primeiro, com "Ler tudo"                                  | ✅                                                                                    |
| RF12 | Grade com até 5 posts do Instagram                                                                            | ✅ exibição; ⬜ integração com a conta                                                |
| RF13 | Mascote com falas por contexto e menu de contato                                                              | ✅                                                                                    |
| RF14 | Barra fixa de pedido                                                                                          | ✅                                                                                    |
| RF15 | Registrar origem do tráfego e eventos de clique, sem dado pessoal                                             | ✅ (arquivo local)                                                                    |
| RF16 | Reservas: unidade, pessoas, dia, ambiente, horário, dados, aceite, código, acompanhar e cancelar              | ✅ (arquivo local)                                                                    |
| RF17 | Trabalhe conosco: candidatura com currículo e consentimento                                                   | ✅ (arquivo local)                                                                    |
| RF18 | Painel da loja para reservas, candidaturas e sugestões, com login e papéis                                    | ✅ (administração pelo Tetteo, multiempresa e edição de conteúdo continuam pendentes) |

## Não funcionais

| ID   | Requisito                                                       | Situação                                                                                 |
| ---- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| RN01 | Sem rolagem horizontal de 320 a 1920 px                         | ✅                                                                                       |
| RN02 | Respeitar `prefers-reduced-motion`                              | ✅                                                                                       |
| RN03 | Divergência visual < 2% nas regiões equivalentes                | ✅ máximo medido 0,067%                                                                  |
| RN04 | Lighthouse Acessibilidade ≥ 95 e SEO ≥ 95                       | ✅ 100 e 100 (laboratório)                                                               |
| RN05 | Lighthouse Performance ≥ 90                                     | ⬜ não medido (a ferramenta usada não dá essa nota)                                      |
| RN06 | LCP ≤ 2,5 s                                                     | 🟡 3,7 s em laboratório com 4G lento e CPU 4× mais lenta; sem medição em condição normal |
| RN07 | CLS ≤ 0,1                                                       | ✅ 0,02 (laboratório)                                                                    |
| RN08 | INP ≤ 200 ms                                                    | ⬜ não medido                                                                            |
| RN09 | Conteúdo, tema e regras configuráveis, sem valor fixo no código | ✅                                                                                       |
| RN10 | Testes em WebKit e Firefox                                      | ⬜ bloqueado: só há Chromium neste ambiente                                              |
