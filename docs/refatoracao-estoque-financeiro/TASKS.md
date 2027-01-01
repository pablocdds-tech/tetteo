# Tarefas

Legenda: [x] feito e verificado · [~] escrito, falta validar · [ ] pendente

## Fundação

- [x] Migração aditiva
- [x] Aritmética exata + calendário operacional + apuração (testes)
- [ ] `src/server/cmv/consulta.ts` (leitura do banco), diagnóstico, fechamento

## Estoque

- [~] Contagem no celular: item a item, embalagens, não contado × zero × não localizado × a confirmar,
  avariado, observação, busca, filtros, progresso, fila offline, conflito, revisão, envio
- [~] Conferência: exceções primeiro, impacto em R$, justificar, corrigir, recontagem, aprovar, histórico
- [x] Rotinas: responsável, conferente, horário limite, tolerância, cega, produtos escolhidos
- [x] Ordem personalizada dos produtos por lugar
- [x] Apresentações de contagem por insumo (tela de cadastro)
- [ ] Tolerância por produto e categoria
- [x] Produção (várias saídas, rendimento, perda extraordinária, estorno)
- [x] Perdas rápidas (motivos em lista fixa — torná-los configuráveis fica pendente)
- [ ] Sugestão de compra com memória de cálculo
- [x] Visão geral do Estoque + navegação agrupada
- [x] Corrigir prévia errada da nota (250 kg × 25 kg) e datas sem fuso

## CMV

- [x] Painel (mês, semana, 12 semanas, meta, real × teórico, categorias, itens)
- [x] Memória de cálculo com origem
- [x] Diagnóstico (fatos, indícios, hipóteses, residual)
- [x] Fechamento semanal guiado, reabertura com revisão
- [x] Configuração

## Financeiro

- [x] Visão geral
- [x] Navegação sem duplicidade
- [x] Lançamento rápido com parcelas
- [x] Nota → conta a pagar com parcelas; rastreio da compra
- [ ] Cartões e faturas (o planejamento no Notion ainda aguarda decisões do dono)
- [x] DRE com CMV da fonte única
- [ ] Margem por canal

## Qualidade

- [x] 8 larguras · 3 rodadas de crítica · diff auditado · Notion · PR
- [ ] 40 cenários: cobertos em parte (ver TESTS.md)
