# Matriz de testes

Execução de 31/12/2026, neste ambiente (Linux, Chromium 159 sem interface).
**Tudo é emulação. Nenhum teste foi feito em aparelho físico, em Safari ou em Firefox.**

| Tipo                                 | Comando                                | Resultado                                                                               |
| ------------------------------------ | -------------------------------------- | --------------------------------------------------------------------------------------- |
| Typecheck                            | `npm run typecheck`                    | sem erros                                                                               |
| Lint                                 | `npm run lint`                         | sem erros                                                                               |
| Unitários                            | `npm test`                             | 129 aprovados, 0 reprovados                                                             |
| Ponta a ponta                        | `npm run test:e2e`                     | 268 aprovados, 0 reprovados (137 celular 430×932, 131 computador 1440×900)              |
| Build                                | `npm run build`                        | concluído                                                                               |
| Comparação visual                    | `node tools/comparar.mjs`              | 15 pares, divergência máxima 0,067%                                                     |
| Acessibilidade (Lighthouse, celular) | Chrome DevTools MCP                    | 100                                                                                     |
| SEO (Lighthouse, celular)            | Chrome DevTools MCP                    | 100                                                                                     |
| Boas práticas (Lighthouse, celular)  | Chrome DevTools MCP                    | 96; a única falha era o ícone do site ausente, acrescentado depois (não medido de novo) |
| LCP / CLS (laboratório)              | Chrome DevTools MCP, 4G lento e CPU 4× | LCP 3,7 s (acima da meta), CLS 0,02                                                     |

## Cobertura por fluxo

| Fluxo                                                                                                                                       | Unitário    | Ponta a ponta | Observação                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------- | ------------------------------------------------------------------ |
| Navegação inicial e ordem das seções                                                                                                        | —           | ✅            |                                                                    |
| Rolagem horizontal em 8 tamanhos, inclusive deitado                                                                                         | —           | ✅            |                                                                    |
| Âncoras, atualizar, voltar, acesso direto                                                                                                   | —           | ✅            |                                                                    |
| Status de funcionamento (7 horários)                                                                                                        | ✅ 19 casos | ✅            | relógio simulado                                                   |
| Limites de horário, meia-noite, mudança de data                                                                                             | ✅          | ✅            |                                                                    |
| Datas especiais, pausa, vários intervalos, retirada, fuso                                                                                   | ✅          | —             | só regra; a tela usa o mesmo resultado                             |
| Mudança de status sem recarregar                                                                                                            | —           | ✅            |                                                                    |
| Expandir, recolher, várias abertas                                                                                                          | —           | ✅            |                                                                    |
| Animação (duração e curva) e movimento reduzido                                                                                             | —           | ✅            |                                                                    |
| Teclado e foco                                                                                                                              | —           | ✅            |                                                                    |
| Botões de pedido, mapa e WhatsApp                                                                                                           | ✅ links    | ✅            | destinos fictícios; nenhum clique saiu da página                   |
| Indicadores: exibição, atualização, dado indisponível, falha                                                                                | ✅ 10 casos | ✅ 7          |                                                                    |
| Mascote: falas, menu, Esc, clique fora, posição                                                                                             | ✅ 4        | ✅ 6          |                                                                    |
| Sugestão: validação, envio, robô, falha, servidor                                                                                           | ✅          | ✅ 6          | grava em pasta de teste                                            |
| Avaliações: ordem, Ler tudo, setas, sem autoplay                                                                                            | ✅          | ✅ 4          |                                                                    |
| Instagram e links de apoio                                                                                                                  | —           | ✅            |                                                                    |
| Origem e eventos                                                                                                                            | ✅          | ✅ 4          |                                                                    |
| Configuração de demonstração (dados ausentes)                                                                                               | —           | ✅ 5          |                                                                    |
| Reservas: fluxo, lotação, mesas unidas, pedidos simultâneos, bloqueio, cancelar, consulta                                                   | ✅ 21 casos | ✅ 15         | relógio simulado; grava em pasta de teste                          |
| Trabalhe conosco: validação, envio, currículo, arquivo falso, tamanho, freio                                                                | ✅ 4 casos  | ✅ 8          |                                                                    |
| Painel: login, sessão, papéis, freio, reservas, bloqueios, candidaturas, sugestões, auditoria                                               | ✅ 7 casos  | ✅ 15         | usuários de teste gerados na configuração dos testes               |
| Edição de conteúdo: papéis, origem do pedido, marca, lojas, horários, pausa, datas, mesas, listas, imagens, versões, edição simultânea      | ✅ 28 casos | ✅ 14         | cada teste devolve o site ao conteúdo de partida                   |
| Rascunho e prévia: invisível ao público, prévia só com sessão, descartar, acumular mudanças, nada enviado na prévia, horários pelo rascunho | ✅ 3 casos  | ✅ 6          |                                                                    |
| Avisos por WhatsApp: cada mudança de reserva, chave recusada, demora, erro 500, reenvio, texto próprio, aviso desligado, sem configuração   | ✅ 10 casos | ✅ 9          | contra uma Evolution de mentira; nenhuma mensagem real foi enviada |
| Lembrete na véspera: quem recebe e quando, uma vez só, fora do horário, três tentativas, botão do painel, hora configurável                 | ✅ 13 casos | ✅ 5          | agendador do servidor de teste com relógio fixo                    |
| Arrastar o carrossel com o mouse                                                                                                            | —           | —             | implementado, sem teste automatizado                               |
| Toque, gesto de arrastar, teclado virtual, área segura do iPhone                                                                            | —           | —             | exige aparelho                                                     |
| WebKit e Firefox                                                                                                                            | —           | —             | bloqueado: navegadores ausentes                                    |
| Leitor de tela                                                                                                                              | —           | —             | não testado com leitor real                                        |
