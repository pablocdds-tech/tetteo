# Passagem de bastão

Estado em 01/01/2027, ramo `claude/practical-pasteur-kxzs3r`, PR 51. **Nada publicado, nada mesclado.**

## O que está entregue

| Área                            | Onde                              | Estado                                 |
| ------------------------------- | --------------------------------- | -------------------------------------- |
| Contagem no celular             | `/estoque/contagens/[id]`         | pronto, testado                        |
| Conferência do gerente          | mesma rota, depois de enviada     | pronto, testado                        |
| Produção e rendimento           | `/estoque/producao`               | pronto, testado                        |
| Perda rápida                    | `/estoque/perdas`                 | pronto; motivos em lista fixa          |
| Apresentações e ordem           | `/estoque/insumos/[id]`           | pronto                                 |
| Rotinas com regras              | `/estoque/contagens/rotinas/nova` | pronto; lembrete automático não existe |
| Visão geral do Estoque          | `/estoque`                        | pronto                                 |
| CMV: painel, conta, diagnóstico | `/estoque/cmv`                    | pronto                                 |
| Fechamento semanal              | `/estoque/cmv/fechamento`         | pronto                                 |
| Configuração do CMV             | `/estoque/cmv/configuracao`       | pronto                                 |
| Visão geral do Financeiro       | `/financeiro`                     | pronto                                 |
| Lançamento rápido e parcelas    | `/financeiro/lancamentos`         | pronto                                 |
| Compras e rastreio              | `/financeiro/compras`             | pronto                                 |
| DRE com CMV                     | `/financeiro/dre`                 | pronto                                 |

## O que não foi feito

- Sugestão de compra com memória de cálculo.
- Tolerância por produto e por categoria (hoje é por contagem e por rotina).
- Motivos de perda configuráveis; lembretes automáticos de rotina.
- Cartões, faturas, empréstimos, folha e tributos (aguardam decisão do dono nos cards FIN do Notion).
- Margem por canal.
- Foto do produto e validade: pedem mudança no cadastro do insumo, fora do escopo autorizado.
- Uso offline completo (service worker): a contagem guarda a fila no aparelho, mas a página precisa ter sido aberta com sinal.
- O caminho do topo e o menu mostram "Visão geral" nas telas internas: a regra está em `src/core/shell`, fora do escopo.
- CMV teórico para vendas da Saipos: elas não são ligadas às fichas técnicas.

## Antes de publicar

1. Rodar a suíte com banco no ambiente de teste da VPS (aqui rodou em PostgreSQL descartável).
2. Conceder `estoque.conferir` ao papel Gerente.
3. Aplicar a migração com `prisma migrate deploy` (só acrescenta; ver `REVERSAO.md`).
4. Revisar `DECISIONS.md` e as decisões de negócio listadas no fim de `PROGRESS.md`.

## Verificação feita

Ver `TESTS.md`. Resumo: tipos, lint e formatação limpos; build de produção passa; 103 testes com banco
e os de unidade passam. `npm run check` termina com erro por 9 testes **cancelados** em
`src/server/agente/ciclo.test.ts` — arquivo que este ramo não altera.
