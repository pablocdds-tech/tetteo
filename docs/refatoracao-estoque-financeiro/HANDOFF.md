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

## Entregue na segunda rodada

| Área                                              | Onde                                             |
| ------------------------------------------------- | ------------------------------------------------ |
| Sugestão de compra com a conta escrita            | `/estoque/compras`                               |
| Tolerância por insumo e por categoria             | `/estoque/tolerancias` e ficha do insumo         |
| Motivos de perda cadastráveis                     | `/estoque/perdas/motivos`                        |
| Lembrete interno de rotina                        | alto de `/estoque` e `/estoque/contagens`        |
| Validade (lotes)                                  | `/estoque/validades`, item da nota e visão geral |
| Folha de contagem reabre sem rede                 | service worker restrito a `/estoque/contagens/`  |
| Valores das notas só para quem vê custos ou lança | `/estoque/entradas`                              |
| Cartões e faturas                                 | `/financeiro/cartoes`                            |
| Margem por canal                                  | `/financeiro/canais`                             |
| Cancelar parcelas em grupo                        | detalhe do lançamento                            |

As telas novas não estão no menu (seis destinos no Estoque, cinco no Financeiro): chega-se a elas
por links da visão geral, de Insumos, de Movimentos, da DRE e de Cadastros.

## O que não foi feito

- Empréstimos, folha e tributos (aguardam decisão do dono nos cards FIN do Notion).
- Cartões: importar fatura por arquivo; parcelamento da fatura e rotativo como contrato próprio.
  As telas antigas de resultado (`/financeiro/resultado` e os quadros antigos) não somam as compras
  no cartão; só `/financeiro/dre` soma.
- Margem por canal: entrega, embalagem, taxa da maquininha e imposto ficam de fora.
- Validade: não há "desfazer baixa", e o sistema não sabe quando um lote foi consumido.
- Numa contagem já aprovada, a conferência mostra a régua com as tolerâncias de hoje, não as do dia.
- A sugestão de compra não usa o prazo de entrega do fornecedor cadastrado em Compras.
- "Levar para a requisição" foi exercitado só até o erro esperado (não havia rodada de compra aberta
  no banco de teste); o caminho até a requisição não foi visto.
- Foto do produto: pede mudança no cadastro do insumo, fora do escopo autorizado.
- CMV teórico para vendas da Saipos: o conector guarda só o total da venda, não os itens. Exige mudar
  a integração, fora do escopo.
- O aviso geral de "sem conexão" da casca diz que nada será salvo, o que não vale para a contagem.
  O caminho do topo mostra "Visão geral" nas telas internas. As linhas da lista de Insumos têm 32 px
  de altura no celular. Os três vêm de `src/core` e `src/design-system`, fora do escopo.

## Antes de publicar

1. Rodar a suíte com banco no ambiente de teste da VPS (aqui rodou em PostgreSQL descartável).
2. (feito em 02/01/2027, por migração) `estoque.conferir` no papel Gerente.
3. Aplicar as três migrações com `prisma migrate deploy` (só acrescentam; ver `REVERSAO.md`).
4. Revisar `DECISIONS.md` e as decisões de negócio listadas no fim de `PROGRESS.md`.

## Verificação feita

Ver `TESTS.md`. Resumo: tipos, lint e formatação limpos; build de produção passa; 103 testes com banco
e os de unidade passam (números atualizados em `TESTS.md`). `npm run check` termina com erro por 9 testes **cancelados** em
`src/server/agente/ciclo.test.ts` — arquivo que este ramo não altera.
