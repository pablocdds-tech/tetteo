# Andamento

## 01/01/2027

- Lidos: AGENTS.md, DESIGN.md, READMEs; Notion (Regras para a IA, Tarefas FIN-00…FIN-18, Planejamento do
  financeiro — ainda "proposta em revisão"); Kairu (4 materiais obrigatórios + 14 da biblioteca; Formação
  bloqueada por matrícula; nenhum crédito gasto).
- Auditoria do "antes": 108 capturas e 6 jornadas medidas — ver `AUDIT.md`.
- Migração aditiva `20270102100000_estoque_contagem_producao_cmv` aplicada nos bancos descartáveis.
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

## 01/01/2027 — Estoque: produção, perdas, apresentações, rotinas e correções (agente do Estoque)

Sem migração, sem mexer em manifesto, permissões, CMV, contagem/conferência nem em outros módulos.

- **Produção** — `schemas/producao.ts` (conta pura em inteiros: custo, perda extraordinária, divisão
  POR_QUANTIDADE/POR_PESO fechando no centavo, rendimento, desvio, média ponderada) com 14 testes;
  `services/producao.ts` (`registrarProducao`, `estornarProducao`, `listarProducoes`, `obterProducao`);
  `acoes-da-producao.ts`; telas `/estoque/producao` e `/estoque/producao/nova`. 11 testes de integração.
  Várias saídas viram vários registros `Producao` ligados pelo LOTE: chave `<lote>#1`, `#2`…; consumos e
  perda extraordinária apontam para o `#1`.
- **Perdas rápidas** — `/estoque/perdas/nova` (produto por digitação, quantidade, motivo em botões, tipo e
  lugar já escolhidos, "Registrar outra") e `/estoque/perdas` (semana/mês no calendário da loja).
  `registrarSaida` ganhou `chave` opcional (anotada na auditoria, com trava de aviso) e
  `resumoDePerdas(contexto, de, ate)`; agrupamento puro em `schemas/perdas.ts` (7 testes + 3 de integração).
- **Apresentações** — `/estoque/insumos/[id]` (cadastrar, editar, desativar, exemplo ao vivo da conversão,
  ordem do insumo na contagem por lugar); `services/apresentacoes.ts`; link "Como este insumo é contado"
  no detalhe da Despensa.
- **Rotinas** — responsável, conferente, horário limite, obrigatória, cega, tolerância (% e R$) e produtos
  escolhidos, recolhidos em "Regras da contagem"; `executarRotina` passa `regras` e `insumoIds`, com o
  prazo no fuso da loja. 5 testes de integração.
- **Correções** — prévia do item da nota (25 kg a R$ 11,56, não 250 kg a R$ 1,156) com teste; datas das
  telas de Estoque no fuso da unidade (`schemas/datas.ts`); `/estoque/movimentos?insumo=<id>`.

Verificado: `tsc` e `eslint` limpos; 116 testes puros e 38 de integração do Estoque passando; fluxos
executados no navegador em 390 px e 1440 px, sem erro de console e sem rolagem lateral.

Decisões tomadas (revisar): estornar produção exige `estoque.conferir`; consumir além do saldo avisa e
não bloqueia; saída sem custo não mexe no custo médio; o estorno de perda é um movimento `PERDA` com
quantidade negativa; o motivo da perda é obrigatório na tela rápida.

Pendências: `/estoque/producao` e `/estoque/perdas` ainda não estão na navegação do manifesto (fora do
escopo deste agente); datas digitadas em formulário continuam lidas no fuso do servidor (`lib/data`).

## Financeiro — cartões e faturas, margem por canal, cancelar grupo de parcelas (01/01/2027)

Feito e verificado (142 testes unitários e 50 de integração do Financeiro passando; fluxos executados no
navegador em 390 px e 1440 px, sem rolagem horizontal e sem erro de console; build de produção passa).
Migração `20270103100000_financeiro_cartoes_e_canais` — só acréscimos: cinco tabelas novas com isolamento por linha.

- **Cartões** em `/financeiro/cartoes` (a partir de Cadastros): nome, empresa, dia de fechamento, dia de
  vencimento, conta que paga e limite opcional (informativo; não bloqueia compra).
- **Compra no cartão** em `/financeiro/cartoes/[id]`: à vista ou parcelada, com a prévia de em que fatura cai
  cada parcela. A compra **não é um lançamento**: mora em `compra_no_cartao`, compõe a DRE pela data da compra.
  A divisão em centavos é a mesma do lançamento parcelado (`planejarParcelas`). Conta pura em `schemas/cartoes.ts`.
- **Fatura** por cartão e mês (`?fatura=AAAA-MM`; o mês é o do vencimento): aberta, fechada ou paga, lista de
  compras, total, pagamentos. Cada fatura tem **um** lançamento a pagar, fora do resultado, cujo valor é a soma
  das parcelas — por isso a visão geral e a projeção enxergam a fatura sem mudança e sem duplicar as compras.
- **Pagar a fatura** é uma baixa comum nesse lançamento (inteira ou em parte): uma saída na conta, nenhuma
  despesa nova. Idempotente pela chave do formulário.
- **DRE**: soma as compras no cartão pelas mesmas regras de um lançamento a pagar e diz na tela quanto veio do
  cartão. O lançamento da fatura não pode ser editado nem cancelado à mão (o valor vem das compras).
- **Margem por canal** em `/financeiro/canais` (link na DRE e em Cadastros): por origem da venda (Saipos) e PDV
  do Tetteo — receita, vendas, ticket médio, taxa (% + fixo por pedido, com vigência), sobra depois da taxa,
  CMV rateado e margem de contribuição. As vendas são as mesmas do CMV (origem, dia de operação, base).
  Conta pura em `schemas/canais.ts`; consolidado por soma.
- **Cancelar o grupo de parcelas** de uma vez, no detalhe do lançamento, com confirmação: cancela as em aberto
  sem baixa e preserva as quitadas e as pagas em parte. O parcelamento agora aparece também quando o lançamento
  é aberto direto pelo endereço.

Do Notion (FIN-08 e planejamento do financeiro): a compra fica na categoria dela, sem exigir centro de custo;
a fatura concentra a saída; pagar a fatura não lança despesa; pagamento parcial reduz o saldo (R$ 2.000 em
R$ 700 + R$ 1.300). FIN-17: canal é a origem da venda (pedido do iFood retirado no balcão é iFood); venda sem
origem fica à parte, para conferência. Os dois cartões do Notion continuam "proposta em aberto".

Decisões tomadas na construção (para o dono revisar):

1. A compra feita **no dia do fechamento** entra na fatura que fecha naquele dia. Ao lançar dá para mudar a
   primeira fatura um mês para trás ou para a frente, quando o banco fizer diferente.
2. A fatura se chama pelo **mês do vencimento**. Dia 29, 30 ou 31 em mês curto vira o último dia do mês.
3. Fatura **paga não recebe compra nova** (escolhe-se a seguinte ou estorna-se o pagamento).
4. **Cancelar compra** tira só as parcelas de faturas sem pagamento; as de faturas com pagamento ficam e
   continuam no resultado.
5. O cartão pertence a **uma empresa** e a fatura só é paga por conta dessa empresa (regra da baixa que já
   existia). A empresa do cartão não muda depois de cadastrado.
6. A fatura usa a categoria de sistema "Fatura de cartão de crédito", fora do resultado.
7. Na margem por canal, a **taxa incide sobre o total da venda** (com entrega e serviço); o **CMV é repartido
   pela receita de produtos**. Canal sem taxa, ou com vigência começando no meio do período, não tem margem — e
   o total também não. Canal sem comissão se cadastra com 0%.
8. O PDV do Tetteo é **um canal só**.

Não feito: importar fatura por arquivo; posição de abertura (faturas já em andamento na data de corte);
juros, encargos, estorno e rotativo como linhas próprias; cartão pessoal com itens restritos ao dono;
simulador (FIN-16); estorno do pagamento pela tela do cartão (faz-se na conta a pagar da fatura, pelo diretor);
entrega, embalagem, taxa de pagamento e imposto na margem por canal; iFood por vitrine e CNPJ; link da DRE por
categoria não lista as compras no cartão (elas ficam em Cartões). Empréstimos, folha e tributos seguem
aguardando decisão.

## 01/01/2027 — Estoque: compra sugerida, tolerância própria, motivos, lembretes e validade (agente do Estoque)

Migração aditiva `20270103090000_estoque_compras_tolerancia_validade` (quatro tabelas — `parametro_de_compra`,
`tolerancia_de_contagem`, `motivo_de_perda`, `lote_de_validade` — e a coluna opcional `nota_entrada_item.venceEm`),
escrita à mão e aplicada com `prisma migrate deploy` nos bancos locais. Nenhuma tem chave estrangeira para
`insumo` (o cadastro é do Cardápio). Manifesto, permissões e cálculo do CMV não foram tocados.

- **Sugestão de compra** — `/estoque/compras` (links na visão geral e em Insumos). Conta pura em
  `schemas/sugestao-de-compra.ts`: consumo médio diário (saídas, uso em produção e diferenças de contagem, numa
  janela de 7/14/28/56 dias no endereço) × (prazo de entrega + cobertura) − saldo, com o mínimo como piso,
  arredondada para cima na embalagem de compra. Cada linha traz a memória escrita. Sem consumo medido: "sem
  histórico", campo vazio. A pessoa ajusta, gera a lista em texto (copiar) ou leva para a requisição da loja
  (`criarCotacaoDaDespensa`). Nada é enviado a fornecedor.
- **Tolerância por insumo e por categoria** — quantidade, % e R$; cadastro na ficha do insumo e em
  `/estoque/tolerancias`. Precedência insumo > categoria > contagem/rotina decidida numa função só
  (`toleranciaDoItem`, dentro de `conferir`), usada pela tela de conferência e pela aprovação no servidor.
- **Motivos de perda** — `/estoque/perdas/motivos` (nome, ordem, ativo, "pede explicação"), por organização.
  Sem cadastro valem os nove padrões; a primeira mudança copia os padrões. A perda grava o nome em texto.
- **Lembretes de rotina** — aviso interno na visão geral e em Contagens: perto do limite (60 min) para quem
  conta; atrasada para quem conta e para quem confere. Calculado ao abrir a tela; sem job, cron ou envio.
- **Validade** — lotes em `lote_de_validade`; campo opcional no item da nota (vira lote ao lançar; cancelar a
  nota dá baixa) e registro manual; `/estoque/validades` (vencidos, em até 7 dias, depois) com "dar baixa", que
  só marca o lote — o descarte leva à perda rápida já preenchida. Bloco "Vencendo" na visão geral.
- **Valores em Entradas** — `listarNotas`/`obterNota` devolvem `null` nos valores para quem não tem
  `estoque.custos` nem `estoque.lancar`; lista e detalhe deixam de mostrar as colunas de dinheiro.

Verificado: `tsc` e `eslint` limpos; 160 testes puros e 60 de integração do Estoque passando; fluxos executados
no navegador em 390 px e 1440 px (Diretor, Cozinha e Gerente), sem erro de console e sem rolagem lateral.

Decisões tomadas (revisar):

1. Padrões da sugestão: janela de 28 dias, 2 dias de entrega, 7 de cobertura. Prazo e cobertura por insumo valem
   por loja e exigem `estoque.lancar`.
2. Diferença de contagem conta como consumo ("faltou" soma, "sobrou" abate); devolução, transferência e entrada
   por produção não contam. Insumo com menos dias de história que a janela divide pelos dias que tem, com aviso.
3. O mínimo cadastrado é piso da sugestão; sem histórico e abaixo do mínimo, sugere completar o mínimo.
4. Insumo que entrou por produção no período não entra sozinho na lista (talvez falte produzir, não comprar).
5. A tolerância mais específica vale inteira — não herda campos do nível de baixo. Com mais de um limite
   preenchido, a diferença precisa caber em todos. Cadastrar tolerância e motivos exige `estoque.conferir`.
6. O limite em R$ da tolerância é tratado como regra, não como custo: aparece para quem vê o estoque.
7. Rotina opcional não gera lembrete; contagem enviada (mesmo sem aprovar) encerra o lembrete de quem conta.
8. Lote de validade é aviso, não saldo: dar baixa não mexe no estoque. Anotar e dar baixa exige `estoque.contar`
   ou `estoque.lancar`.
9. Valores da nota: visíveis para `estoque.custos` ou `estoque.lancar` (quem digita a nota).

Pendências: as telas novas não estão no menu (o manifesto fica em seis destinos) — chega-se por links; não há
"desfazer baixa" de lote; o sistema não sabe quando um lote foi consumido; a precedência da tolerância é
recalculada ao reabrir uma contagem já aprovada (a régua de hoje, não a do dia).

## 02/01/2027 — Gerente confere contagens; cartões conforme o FIN-08

Pedido do dono: implementar as duas pendências que estavam com ele.

- **Gerente** ganha `estoque.conferir` pela migração `20270104090000_gerente_confere_contagens` (e no seed).
  Com ela também estorna produção e cadastra tolerâncias e motivos de perda. Custos continuam ocultos.
- **Cartões** (`20270104100000_financeiro_cartoes_pf_abertura`): titular PF ou PJ, banco e final; compra já em
  andamento (só as parcelas que faltam) e pagamento anterior ao controle, ambos fora do resultado; gasto da
  operação, pessoal ou a identificar, compra por compra; juros separados, em Financeiras, com a linha da fatura
  obrigatória; estorno ligado à compra; calendário até a última parcela com o que deixa de vencer.
- Gasto pessoal: só a direção lança, vê ou altera. A equipe vê a soma dentro da fatura.

Decisões anteriores de cartões mantidas: nenhuma contraria o FIN-08.

Ainda de fora do FIN-08: importar a fatura por arquivo (falta escolher o cartão e o formato), e parcelamento da
fatura, rotativo e saldo transportado como contrato próprio (com o simulador, FIN-16). Juros podem ser lançados.
