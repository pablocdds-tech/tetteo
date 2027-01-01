# Andamento

## 01/01/2027

- Lidos: AGENTS.md, DESIGN.md, READMEs; Notion (Regras para a IA, Tarefas FIN-00…FIN-18, Planejamento do
  financeiro — ainda "proposta em revisão"); Kairu (4 materiais obrigatórios + 14 da biblioteca; Formação
  bloqueada por matrícula; nenhum crédito gasto).
- Auditoria do "antes": 108 capturas e 6 jornadas medidas — ver `AUDIT.md`.
- Migração aditiva `20270102090000_estoque_contagem_producao_cmv` aplicada nos bancos descartáveis.
- `src/lib/exato.ts`, `src/server/cmv/{periodo,apuracao}.ts` com 41 testes (inclui o teste matemático).
- Estoque: `schemas/{conversao,conferencia}.ts` (34 testes), `services/{folha,conferencia,saldo-no-corte,fuso}.ts`,
  `contagens.ts` (aprovação pelo corte), `acoes-da-contagem.ts`, telas `components/contar/*` e
  `components/conferencia/*`, página `/estoque/contagens/[id]`.
- Typecheck e lint limpos nos arquivos tocados. **Ainda não validado no navegador.**

## Próximo passo

Dados de demonstração → testar contagem e conferência no navegador (390 px e 1440 px) → corrigir →
testes de integração → consulta e painel do CMV.
