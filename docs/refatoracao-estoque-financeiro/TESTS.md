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
