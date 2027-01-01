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

## Financeiro — visão geral, navegação, parcelas, compras e DRE (01/01/2027)

Feito e verificado (116 testes unitários e 37 de integração do Financeiro passando; fluxos executados no
navegador em 390 px e 1440 px, sem rolagem horizontal e sem erro de console):

- **Visão geral** em `/financeiro` (não redireciona mais): disponível, a pagar vencido / hoje / 7 dias / 30 dias,
  a receber, caixa projetado por semana com o primeiro dia negativo e o menor saldo, pendências com contador.
  Cada total é um link para a lista já filtrada; perímetro consolidado ou por empresa no endereço.
  Conta pura em `schemas/visao-geral.ts`; serviço em `services/visao-geral.ts`.
- **Dia do vencimento**: meia-noite UTC exata é data sem hora (vale como escrita); qualquer outro instante é lido
  no fuso da unidade (`diaDoVencimento`). O filtro de banco equivalente (`filtroDeVencimento`) faz o total e a
  lista serem a mesma conta. Era a origem do "um dia de diferença".
- **Navegação**: menu com 5 destinos (Visão geral, Lançamentos, Conciliação, Resultado, Cadastros);
  `/financeiro/cadastros` leva aos oito cadastros; as 10 abas internas saíram (ficou "← Cadastros").
  Todas as rotas antigas respondem 200.
- **Lançamentos**: cartões no celular, filtros rápidos com total (Vencidos, Hoje, 7 dias, A pagar, A receber),
  detalhe e formulário abrem à vista com foco, aviso sempre visível. Lançamento rápido com "Mais detalhes"
  recolhido e **parcelas** (`services/parcelas.ts`, rota `POST /api/financeiro/parcelas`): N lançamentos num
  grupo, soma exata, vencimentos mensais, competência única, idempotente pela chave do formulário.
- **Compras** em `/financeiro/compras`: notas lançadas no Estoque com a situação financeira e "Gerar conta a
  pagar" (com parcelas). Com parcelas, a 1ª carrega `notaEntradaId` (único) e as demais o mesmo `grupoParcelas`.
  Rastreio em `/financeiro/compras/[notaId]`.
- **DRE** em `/financeiro/dre`: cascata por competência (mês atual por padrão, no endereço), % da receita,
  comparação com o período anterior e link por linha e por categoria. O CMV entra pela prop `cmv` de
  `CascataDoResultado`; com `null`, lucro bruto e resultados ficam "—".

Decisões tomadas (para revisão do dono):

1. "7 dias" e "30 dias" começam amanhã; hoje e vencido têm número próprio (30 dias contém os 7).
2. Na projeção, o a pagar vencido sai hoje; o a receber atrasado não entra.
3. "Disponível" soma as contas ativas, sem as de compensação; só o diretor vê saldo (regra que já existia).
4. Conta gerada de nota de entrada nasce com "Compõe o resultado" desmarcado (o custo entra pelo CMV);
   dá para marcar em "Mais detalhes".
5. Vencimento sugerido da nota: recebimento + prazo da pessoa financeira (casada com o fornecedor por
   documento ou nome único); sem pessoa, a condição de pagamento do fornecedor; sem nada, o dia do recebimento.
6. Parcelas não levam "1/2" na descrição: a lista mostra pelo campo `parcela`.
7. DRE só por `competencia`; lançamentos sem competência ficam fora e a tela diz quantos são.

Pendente: cartões/faturas, empréstimos, folhas e tributos (FIN-08, 13, 14, 15, 16 — aguardam decisão do dono);
CMV na DRE e na visão geral (pontos de encaixe prontos); margem por canal; cancelar o grupo de parcelas de uma
vez; o menu lateral acende "Visão geral" nas telas de cadastro e de compras (a regra do item ativo é da casca).
