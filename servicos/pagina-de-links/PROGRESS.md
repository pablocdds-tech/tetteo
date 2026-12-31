# Progresso

Atualizado em 31/12/2026.

| Fase                       | Situação                                                            | Evidência                                                                                                                                    |
| -------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 01 Diagnóstico do ambiente | Concluída                                                           | Ferramentas: Playwright MCP, Chrome DevTools MCP, frontend-design, Playwright Test, Pixelmatch e Sharp funcionando. Firecrawl não conectado. |
| 02 Descoberta de páginas   | Concluída para links; parcial para reservas; pendente para trabalhe | `docs/discovery/paginas.md`                                                                                                                  |
| 03 Mapeamento funcional    | Concluída para links                                                | `FUNCTIONAL_INVENTORY.md`, `INTERACTION_MAP.md`                                                                                              |
| 04 Mapeamento visual       | Concluída para links                                                | `VISUAL_INVENTORY.md`, `docs/screenshots/reference`                                                                                          |
| 05 Design System           | Concluída                                                           | `src/styles/tokens.css`, `docs/design-system`                                                                                                |
| 06 Arquitetura             | Concluída                                                           | `README.md`, `DECISIONS.md`                                                                                                                  |
| 07 Componentes             | Concluída para links                                                | `src/components`                                                                                                                             |
| 08 Páginas                 | Links, reservas e trabalhe conosco concluídas                       | `src/app`                                                                                                                                    |
| 09 Regras de negócio       | Concluída para links                                                | `src/domain`, `BUSINESS_RULES.md`                                                                                                            |
| 10 Integrações             | Encaminhamentos prontos; fontes reais pendentes                     | `INTEGRATIONS.md`                                                                                                                            |
| 11 Testes funcionais       | Concluída para o que foi implementado                               | `TEST_MATRIX.md`                                                                                                                             |
| 12 Comparação visual       | Concluída (rodada r1)                                               | `docs/reports/comparacao-visual.md`                                                                                                          |
| 13 Correções               | Uma rodada: validação do servidor para corpo que não é objeto       | `CHANGELOG.md`                                                                                                                               |
| 14 Revisão final           | Parcial                                                             | `docs/reports/cobertura.md`, `PENDING.md`                                                                                                    |

## Onde parou

A página de links, as reservas, o trabalhe conosco e o painel da loja, agora com edição de conteúdo, estão prontos e testados com dados fictícios. O próximo passo depende do dono: cadastrar os dados reais do Vitaliano pelo painel e definir a identidade visual. Depois: ligar os avisos por WhatsApp a uma instância real, banco de dados e fonte medida dos indicadores.

## Problemas encontrados

- A rede do ambiente bloqueava o site de referência e o banco público dele; liberados pelo dono.
- As imagens do Instagram da referência ficam em outro endereço, não liberado; foram tratadas como região excluída.
- O mascote da referência balança sem parar, e o clique automatizado precisou ser forçado.
- O servidor de sugestões aceitava corpo JSON que não era objeto; corrigido e coberto por teste.
- O formatador do repositório (Prettier com o plugin do Tailwind) removeu espaços de nomes de classe montados com texto, quebrando o layout; os testes de ponta a ponta acusaram. As classes passaram a ser montadas por `classes()`, e a comparação visual foi repetida em 430×932 e 1440×900 depois da correção: 0,053% e 0,012%, com a página na mesma altura.
