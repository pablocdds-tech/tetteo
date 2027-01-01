# Refatoração Estoque + Financeiro + CMV — roteiro

Pedido do dono em 01/01/2027 (segunda versão do documento, que substitui a primeira).
Branch: `claude/practical-pasteur-kxzs3r` (o ambiente só publica nela; o nome sugerido
`refactor/estoque-financeiro-cmv-v2` não pôde ser usado). Sem deploy e sem merge na `main`.

## Escopo

Só Estoque, Financeiro e CMV (código, banco, testes, documentação). Nada de PDV, Pedidos,
Cardápio, CRM, casca, menu global, painel principal ou APIs compartilhadas.

## Fases

| Fase  | O quê                                                                          | Situação     |
| ----- | ------------------------------------------------------------------------------ | ------------ |
| 1–3   | Descoberta, auditoria do "antes", planejamento                                 | feito        |
| 4     | Fundação: migração aditiva, aritmética exata, núcleo do CMV                    | feito        |
| 6a    | Contagem no celular (embalagem, cega, fila offline, envio)                     | em validação |
| 6b    | Conferência do gerente e aplicação idempotente                                 | em validação |
| 6c    | Produção, rendimento, várias saídas                                            | pendente     |
| 6d    | Perdas rápidas com motivos                                                     | pendente     |
| 6e    | Visão geral e navegação do Estoque; apresentações por insumo                   | pendente     |
| 7     | CMV: consulta no banco, painel, memória, diagnóstico, fechamento semanal       | pendente     |
| 8     | Financeiro: visão geral, navegação, lançamento parcelado, cartões, DRE com CMV | pendente     |
| 9     | Integração compra ↔ estoque ↔ financeiro, margem por canal                     | pendente     |
| 10–12 | Testes (40 cenários), três rodadas de crítica, regressão, diff                 | pendente     |
| 13    | Entrega: documentação, Notion, PR, relatório                                   | pendente     |

Detalhe de cada tarefa em `TASKS.md`; o que já foi feito em `PROGRESS.md`.
