# Auditoria do sistema anterior (01/01/2027)

Capturas: `/tmp/.../scratchpad/antes/` na sessão (108 arquivos; as principais serão anexadas ao PR).

| Jornada                   | Cliques  | Telas | Campos            | Onde travou                                    |
| ------------------------- | -------- | ----- | ----------------- | ---------------------------------------------- |
| Contar 5 itens no celular | 13       | 7     | 5 + 3 da abertura | não travou                                     |
| Nota com 2 itens          | 18       | 6     | 8                 | não gerou conta a pagar                        |
| Gerente conferindo        | 5        | 4     | 0                 | não existia conferência                        |
| Compra em 2x              | 28 (+6)  | 3     | 16 (+3)           | sem parcelamento: 2 lançamentos avulsos        |
| Indicadores do dono       | 2–9 cada | —     | —                 | "vencidos" e "hoje" não existiam no Financeiro |
| Investigar CMV alto       | 3        | 1     | 0                 | nenhum detalhe                                 |

## Os 12 piores problemas

1. Parcelamento inexistente no lançamento integrado.
2. Estoque e Financeiro não se falam: nota lançada não vira conta a pagar.
3. Contagem sem conferência nem divergência em R$.
4. CMV sem semana, meta, histórico, teórico; faturamento digitado à mão.
5. Nota do mesmo dia da contagem ficava fora das compras do CMV (nota guarda só a data).
6. Lançamentos no celular: tabela de 675 px em 356; detalhe abre 4.600 px abaixo.
7. Formulário de lançamento no fim da página, 11 obrigatórios, feedback fora da tela.
8. Cancelar contagem, descartar rascunho e lançar nota sem confirmação.
9. Prévia da nota errada: "250 kg a R$ 1,156" para o que grava 25 kg a R$ 11,56.
10. Vencidos sem destaque; Painel e Financeiro divergem em um dia.
11. DRE de 3 linhas sem CMV; 10 abas repetindo os 11 itens do menu lateral.
12. Datas sem fuso (22:25 numa tela, 01:25 do dia seguinte em outra); unidades incoerentes.

## O que funcionava e foi preservado

Folha agrupada, em branco ≠ zero, aviso ao sair sem salvar, conversão de embalagem na nota,
conta do CMV escrita por extenso, cartões e lista de compras da Despensa, estados vazios que explicam.
