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
- [ ] Rotinas: responsável, conferente, horário limite, tolerância, cega, produtos escolhidos
- [ ] Ordem personalizada dos produtos por lugar
- [ ] Apresentações de contagem por insumo (tela de cadastro)
- [ ] Tolerância por produto e categoria
- [ ] Produção (várias saídas, rendimento, perda extraordinária, estorno)
- [ ] Perdas rápidas com motivos configuráveis
- [ ] Sugestão de compra com memória de cálculo
- [ ] Visão geral do Estoque + navegação agrupada
- [ ] Corrigir prévia errada da nota (250 kg × 25 kg) e datas sem fuso

## CMV

- [ ] Painel (mês, semana, 12 semanas, meta, real × teórico, categorias, itens)
- [ ] Memória de cálculo com origem
- [ ] Diagnóstico (fatos, indícios, hipóteses, residual)
- [ ] Fechamento semanal guiado, reabertura com revisão
- [ ] Configuração

## Financeiro

- [ ] Visão geral
- [ ] Navegação sem duplicidade
- [ ] Lançamento rápido com parcelas
- [ ] Nota → conta a pagar com parcelas; rastreio da compra
- [ ] Cartões e faturas (o planejamento no Notion ainda aguarda decisões do dono)
- [ ] DRE com CMV da fonte única; margem por canal

## Qualidade

- [ ] 40 cenários (integração) · 8 larguras · 3 rodadas de crítica · diff · Notion · PR
