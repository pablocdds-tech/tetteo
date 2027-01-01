# Testes

| Conjunto                               | Comando                                     | Resultado            |
| -------------------------------------- | ------------------------------------------- | -------------------- |
| CMV (apuração, período)                | `npx tsx --test "src/server/cmv/*.test.ts"` | 41/41                |
| Conversão                              | `…/schemas/conversao.test.ts`               | 18/18                |
| Conferência                            | `…/schemas/conferencia.test.ts`             | 16/16                |
| Fila do aparelho                       | `…/components/contar/fila.test.ts`          | 5/5                  |
| Integração, E2E, build, check completo | —                                           | ainda não executados |

Cenários obrigatórios cobertos até aqui (unitário): 01, 02, 05, 12, 13, 14, 16, 17, 18, 19, 25, 27, 33, 34, 35
e o teste matemático. Os demais dependem de banco e entram na suíte de integração.

## Rodada final (01/01/2027, depois de integrar a `main`)

| Verificação                                                                                     | Resultado                                                                                   |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `tsc --noEmit`                                                                                  | limpo                                                                                       |
| `eslint`                                                                                        | limpo                                                                                       |
| `prettier --check`                                                                              | limpo                                                                                       |
| `npm run build`                                                                                 | passou                                                                                      |
| Unidade — Estoque e CMV                                                                         | 157 de 157                                                                                  |
| Unidade — Financeiro                                                                            | 116 de 116                                                                                  |
| Com banco — Estoque (contagem, fechamento, produção, perdas, rotinas) + integridade operacional | 66 de 66                                                                                    |
| Com banco — Financeiro                                                                          | 37 de 37                                                                                    |
| `npm run test` (projeto inteiro)                                                                | 1.626 passam, 0 falham, 9 cancelados em `src/server/agente/ciclo.test.ts` (fora deste ramo) |
| Navegador, 20 rotas × 360/390/430/768/1024/1366/1440/1920 px                                    | sem rolagem lateral, sem erro de console                                                    |

Banco: PostgreSQL descartável da sessão de nuvem. **Não rodou na VPS.**

### Dos 40 cenários pedidos

Cobertos por teste automático: contagem por embalagem e por peso, cega, não contado × zero × não
localizado, escrita repetida, conflito, recontagem, aprovação idempotente, contagens concorrentes,
tolerância, correção com original guardado, produção com várias saídas e estorno, perda com duplo
clique, transferência interna, insumo em dois setores, CMV real/estimado/indisponível, sem receita,
teste matemático, fechamento, reabertura, reprocessamento, nota lançada depois, continuidade entre
semanas, receita (cancelada, entrega, desconto), virada do dia, parcelas, uma conta por nota,
permissões de custo.

Não cobertos por teste automático: uso offline de ponta a ponta no navegador, perfis não-diretor
no navegador (as permissões estão cobertas só no servidor), sugestão de compra, cartões e faturas,
margem por canal.

## Segunda rodada (01/01/2027) — o que tinha ficado de fora

### Perfis que não são Diretor, no navegador (390 px)

Dois usuários fictícios no banco descartável: Cozinha (`estoque.ver`, `estoque.contar`) e Gerente
(`estoque.ver`, `estoque.contar`, `financeiro.ver`). Dezesseis rotas cada.

| O que se esperava                                         | Resultado                                                                                                                          |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Nenhum valor em reais nas telas do Estoque                | certo em todas, **menos em Entradas** (total e valor unitário das notas apareciam; já era assim na `main`; corrigido nesta rodada) |
| CMV, fechamento e configuração bloqueados                 | 404 para os dois                                                                                                                   |
| Financeiro bloqueado para a Cozinha                       | bloqueado em todas as rotas                                                                                                        |
| DRE bloqueada para o Gerente (sem `financeiro.resultado`) | bloqueada; a visão geral abre sem o cartão de CMV                                                                                  |
| Sem botão de aprovar contagem para quem não confere       | certo                                                                                                                              |

### Uso sem rede

Roteiro em build de produção (no modo de desenvolvimento a página espera a conexão de recarga
automática e não ativa sem rede — não é defeito do produto): abrir a folha, cortar a rede,
recarregar, contar um item, religar.

| Passo                                  | Resultado                   |
| -------------------------------------- | --------------------------- |
| Folha e arquivos guardados no aparelho | 31 arquivos, folha incluída |
| Recarregar sem rede                    | abre e ativa em 1,5 s       |
| Contar sem rede                        | escrita na fila do aparelho |
| Religar                                | fila sobe, "Tudo salvo"     |

Observação: com a rede cortada, a casca do Tetteo mostra o aviso geral "Sem conexão… o que você
enviar agora não será salvo". Na contagem isso não é verdade (a fila guarda). O aviso é da casca
global, fora do escopo.

### Rodada final da segunda entrega

| Verificação                                   | Resultado                                                                                   |
| --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `tsc`, `eslint`, `prettier --check`           | limpos                                                                                      |
| `npm run build`                               | passou                                                                                      |
| Unidade — Estoque e CMV                       | 201 de 201                                                                                  |
| Unidade — Financeiro                          | 142 de 142                                                                                  |
| Com banco — Estoque + integridade operacional | 76 de 76                                                                                    |
| Com banco — Financeiro                        | 50 de 50                                                                                    |
| `npm run test` (projeto inteiro)              | 1.763 passam, 0 falham, 9 cancelados em `src/server/agente/ciclo.test.ts` (fora deste ramo) |
| Navegador, telas novas × 8 larguras           | sem rolagem lateral; único aviso de console é um `DeprecationWarning` do `pg`               |
| Perfis Cozinha e Gerente em Entradas          | nenhum valor em reais na tela nem no HTML                                                   |

Banco: PostgreSQL descartável da sessão de nuvem. **Não rodou na VPS.**
