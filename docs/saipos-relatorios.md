# Relatórios Saipos: taxas, pagamentos, entrega, salão e histórico

Complementa `saipos.md` (vendas e conferência) e `saipos-operacoes.md` (itens e
status). Só consulta por GET; nada é criado, alterado ou cancelado no PDV.

## O que a API oferece

Documentação relida em 29/12/2026. "Observado" = já confirmado com dados reais em
outubro. "Documentado" = consta na documentação, ainda sem conferência real aqui.

| Dado                               | Endpoint                        | Campos                                                          | Situação               | Limitação                                                |
| ---------------------------------- | ------------------------------- | --------------------------------------------------------------- | ---------------------- | -------------------------------------------------------- |
| Venda, turno, cancelamento, total  | `search_sales`                  | `id_sale`, `shift_date`, `created_at`, `updated_at`, `canceled` | Observado              | `total_amount` real vem fora de `totals`                 |
| Canal e atendimento                | `search_sales`                  | `partner_sale`, `id_sale_type`                                  | Observado              | Sem parceiro = não informado                             |
| Descontos e acréscimos             | `search_sales`                  | `totals.total_discount`, `totals.total_increase`                | Documentado            | Lidos dentro ou fora de `totals`                         |
| Taxa, bairro, responsável, motoboy | `search_sales`                  | `delivery`, `delivery_man`                                      | Documentado            | `delivery_man` só na página de campos                    |
| Mesa, pessoas, taxa de serviço     | `search_sales`                  | `table_order`                                                   | Documentado            | Código interno; pode não ser o número da mesa            |
| Pagamentos                         | `search_sales`                  | `payments`                                                      | Documentado            | Não comprova recebimento                                 |
| Maquininha e TEF                   | `search_sales`                  | `payment_transaction_smartpos`, `payment_transaction_tef`       | Documentado            | Só transações integradas                                 |
| Produtos, sabores e complementos   | `sales_items`                   | `items`, `choices`                                              | Observado              | Não separa sabor de adicional; variação só traz código   |
| Status, tempos e motivos           | `sales_status_histories`        | `histories`                                                     | Observado              | Sem evento documentado de abertura/fechamento de mesa    |
| Lançamentos financeiros            | `search_financial_transactions` | `amount`, `date`, `paid`, categoria, conta, fornecedor          | Observado (principais) | Unidade de `amount` não documentada; `children` não lido |
| Estoque                            | `search_ingredient_movement`    | —                                                               | Indisponível           | Em manutenção segundo a Saipos                           |

Regras comuns: `Authorization: Bearer`, janela de até 15 dias, página de até 1.000,
paginação por offset, atraso possível até D+1. O fuso não é documentado; o Tetteo
interpreta os horários como Brasília. Não há webhook nem tempo real nesta API.
Também não são documentados ordenação das páginas, retenção do histórico ou erro 429.
A página de limites (500/5 min) e a FAQ (8.500/min) continuam contraditórias.
O token é cobrado mensalmente por loja, segundo a introdução da documentação.

## Ativação

1. `SAIPOS_TOKEN`, `SAIPOS_STORE_ID`, `SAIPOS_UNIDADE_ID` e
   `SAIPOS_SYNC_ENABLED=true`, como em `saipos.md`. Somente no ambiente privado.
2. Analytics > Sincronização > **Testar conexão** (diretor, unidade selecionada).
3. `SAIPOS_REPORTS_ENABLED=true` e reiniciar. Os últimos três turnos entram sozinhos.
   `SAIPOS_DETAILS_ENABLED=true` traz também itens e status.
4. Importar poucos dias em **Importar histórico**, conferir com o relatório da
   Saipos e só então escolher uma data mais antiga.

A credencial da API de Pedidos ou da loja HML não serve para a API de Dados.

## Rotina

- A cada 30 minutos: `updated_at` desde o cursor, com dois dias de sobreposição,
  mais `shift_date` dos últimos `SAIPOS_REVIEW_DAYS` turnos (3 por padrão, até 14).
  A releitura existe por causa do atraso D+1; o `updated_at` alcança cancelamentos
  de qualquer data.
- Uma vez por dia, lançamentos com vencimento nos próximos 360 dias. Contas mais
  distantes não entram. A tela avisa quando faltam vencimentos no período.
- Histórico: períodos de até 15 dias, do mais recente ao mais antigo, quatro por
  rodada de um minuto. Vendas e financeiro são filas independentes.
- `PENDENTE → EXECUTANDO → CONCLUIDO`, `INCOMPLETO` ou `ERRO`. Resposta vazia de
  vendas fica `INCOMPLETO`, porque uma conta sem acesso também responde 200 vazio.
- Erro comum tem três tentativas automáticas; depois, só **Reprocessar**. Token
  recusado, limite ou indisponibilidade pausam a rotina por 30 minutos sem gastar
  tentativa. O cursor não avança se vendas ou financeiro falharem.
- Se outra consulta à Saipos abriu a pausa comum de cinco minutos, itens e
  relatórios esperam ela terminar em vez de falhar e perder a vez de 30 minutos.
- A cobertura dos indicadores só recua por períodos concluídos e contíguos.
- Uma concessão no banco impede duas execuções simultâneas.
- Gravação em lotes de 200, idempotente. Pagamentos são substituídos, nunca somados.
  Uma versão antiga não sobrescreve a mais nova.

Um bloco opcional em formato inesperado não derruba a venda: fica sem valor e seu
nome aparece no relatório. Ausente aparece como "—", diferente de zero.

## Leitura dos relatórios

- O valor da venda já é o final. Taxas são parte dele e não se somam; descontos já
  foram abatidos.
- Pagamento registrado não é recebimento. Transação SmartPOS/TEF é o que a Saipos
  registrou, não o extrato da operadora. "Pagamento diferente da venda" pode ter
  explicação legítima (troco, venda em aberto) e deve ser conferido.
- Lançamentos da Saipos ficam separados do Financeiro do Tetteo e exigem também a
  permissão `financeiro.ver`.
- Produtos são separados por `id_store_variation` (tamanho). Itens importados antes
  de 29/12/2026 não têm esse campo: são separados pelo nome até serem reimportados.
  O formato real da variação ainda não foi conferido com um pedido da loja.
- Com `SAIPOS_DETAILS_ENABLED` desligada, o período histórico conclui sem itens nem
  status; depois de ligar, é preciso reprocessá-lo.
- Não há comparação de produtos entre períodos.
- Relatórios aceitam até 92 dias por consulta.

## Privacidade

São guardados bairro, cidade e nome do entregador. Rua, número, complemento,
telefone, documento, observações, NSU e código de autorização são descartados antes
da gravação. A resposta bruta não é armazenada: a auditoria usa os identificadores,
as versões e os valores normalizados.

## Perguntas para a Saipos

1. O token acessa a loja real, e só ela?
2. `created_at`, `updated_at` e os filtros usam o horário de Brasília?
3. `amount` dos lançamentos está em reais ou centavos?
4. Qual limite vale: 500 por 5 minutos ou 8.500 por minuto?
5. A ordem das páginas é estável durante a paginação?
6. Há previsão para o endpoint de estoque?

## Verificação

Testes com respostas **simuladas** a partir da documentação cobrem paginação, divisão
de períodos, reimportação, cancelamento, versão antiga, meia-noite, pagamentos
múltiplos, campos ausentes, separação entre lojas, falha, limite, queda e retomada.
Não equivalem à validação com a loja real, que continua pendente para os campos
marcados como "Documentado".
