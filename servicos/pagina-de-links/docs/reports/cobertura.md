# Relatório de cobertura — 31/12/2026

| ID      | Funcionalidade              | Observada                           | Implementada  | Testada | Status                                                   |
| ------- | --------------------------- | ----------------------------------- | ------------- | ------- | -------------------------------------------------------- |
| CMP-001 | Cabeçalho                   | Sim                                 | Sim           | Sim     | Reproduzida                                              |
| CMP-002 | Nota consolidada            | Sim                                 | Sim           | Sim     | Reproduzida                                              |
| CMP-003 | Instagram do topo           | Sim                                 | Sim           | Sim     | Reproduzida                                              |
| CMP-004 | Herói                       | Sim                                 | Sim           | Visual  | Reproduzida                                              |
| CMP-005 | Pedir agora (herói)         | Sim                                 | Sim           | Sim     | Reproduzida                                              |
| CMP-006 | Título das lojas            | Sim                                 | Sim           | Sim     | Reproduzida                                              |
| CMP-007 | Cartão de loja              | Sim                                 | Sim           | Sim     | Reproduzida                                              |
| CMP-008 | Status de funcionamento     | Sim                                 | Sim           | Sim     | Reproduzida e ampliada                                   |
| CMP-009 | Selo de destaque            | Sim                                 | Sim           | Sim     | Reproduzida                                              |
| CMP-010 | Faixa de tempo              | Sim                                 | Sim           | Sim     | Reproduzida; sem fonte medida                            |
| CMP-011 | Quadro ao vivo              | Sim                                 | Sim           | Sim     | Parcial: falta a fonte medida                            |
| CMP-012 | Ações da loja               | Sim                                 | Sim           | Sim     | Reproduzida                                              |
| CMP-013 | Serviços                    | Sim                                 | Sim           | Sim     | Reproduzida                                              |
| CMP-014 | Horários e aviso            | Sim                                 | Sim           | Sim     | Reproduzida                                              |
| CMP-015 | Trabalhe (link)             | Sim                                 | Sim           | Sim     | Reproduzida                                              |
| CMP-016 | Reserva (link e "Em breve") | Sim                                 | Sim           | Sim     | Reproduzida                                              |
| CMP-017 | Sugestão                    | Sim, sem enviar                     | Sim           | Sim     | Reproduzida; grava em arquivo                            |
| CMP-018 | Carrossel de avaliações     | Sim                                 | Sim           | Sim     | Parcial: conteúdo manual, sem integração                 |
| CMP-019 | Ler tudo                    | Sim                                 | Sim           | Sim     | Reproduzida                                              |
| CMP-020 | Setas                       | Sim                                 | Sim           | Sim     | Reproduzida                                              |
| CMP-021 | Instagram                   | Sim, sem as imagens                 | Sim           | Sim     | Parcial: conteúdo manual, sem integração                 |
| CMP-022 | Mascote                     | Sim                                 | Sim           | Sim     | Reproduzida com desenho próprio                          |
| CMP-023 | Falas                       | Sim, menos uma                      | Sim           | Sim     | Reproduzida                                              |
| CMP-024 | Menu do mascote             | Sim                                 | Sim           | Sim     | Reproduzida                                              |
| CMP-025 | Barra fixa                  | Sim                                 | Sim           | Sim     | Reproduzida                                              |
| CMP-026 | Carregando / erro de carga  | Sim                                 | Não se aplica | —       | Diferença intencional                                    |
| CMP-027 | Registro de cliques         | No código                           | Sim           | Sim     | Reproduzida; grava em arquivo                            |
| CMP-028 | Reservas                    | Primeira tela; resto lido no código | Sim           | Sim     | Implementada com regras próprias; falta o painel da loja |
| CMP-029 | Trabalhe conosco            | Lido no código                      | Sim           | Sim     | Implementada em versão enxuta; falta o painel de leitura |
| CMP-030 | Site institucional          | Só títulos                          | Não           | Não     | Fora do escopo desta fase                                |

## Totais

| Medida                                      | Valor                                                                                                 |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Páginas encontradas                         | 4 (links, reservas, atalho do trabalhe, institucional)                                                |
| Páginas reproduzidas                        | 3 (links, reservas, trabalhe)                                                                         |
| Componentes identificados                   | 30                                                                                                    |
| Componentes implementados                   | 28 (CMP-001 a 025, 027, 028 e 029)                                                                    |
| Interações identificadas na página de links | 24                                                                                                    |
| Interações testadas automaticamente         | 22 (faltam arrastar o carrossel e pressionar a ação)                                                  |
| Regras de negócio                           | 14 confirmadas, 4 inferidas, 11 propostas                                                             |
| Integrações                                 | 8 observadas; 7 canais próprios funcionando por configuração; 6 dependem de credencial ou confirmação |
| Testes aprovados                            | 116 unitários + 258 de ponta a ponta                                                                  |
| Testes reprovados                           | 0                                                                                                     |
| Funcionalidades bloqueadas                  | 2 (WebKit/Firefox; imagens do Instagram da referência)                                                |
| Cobertura funcional                         | 28 de 30 componentes (93%); contando só os totalmente reproduzidos, sem os 3 parciais, 25 de 30 (83%) |
| Comparação visual                           | 15 pares, divergência máxima 0,067%                                                                   |
| Desempenho                                  | LCP 3,7 s e CLS 0,02 em laboratório com rede lenta; nota de Performance não medida                    |
| Acessibilidade                              | Lighthouse 100 (laboratório)                                                                          |

As duas que faltam entram na conta: o site institucional e o estado de carregamento (este por decisão).
