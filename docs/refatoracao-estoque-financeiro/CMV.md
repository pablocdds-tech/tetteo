# Como o CMV é calculado

Uma fonte só: `src/server/cmv/`. O Estoque (`/estoque/cmv`) e o Financeiro leem a mesma função;
nenhuma tela refaz a conta. Tudo em inteiros — centavos, milésimos, pontos-base (`src/lib/exato.ts`).

## A fórmula

```
consumo = estoque inicial
        + compras recebidas − devoluções
        + o que a produção entregou − o que a produção consumiu
        − estoque final

CMV     = consumo − (embalagens, consumo interno, doações — só se a configuração mandar tirar)
CMV %   = CMV ÷ receita do período
impacto = CMV − meta × receita        (quando positivo)
```

Exemplo de conferência: 15.000 + 27.000 − 12.000 = 30.000; sobre 75.000 de receita = 40%;
meta de 38% → +2 pontos, R$ 1.500 acima da meta. É o teste `TESTE MATEMÁTICO` de `apuracao.test.ts`
e o teste 21 de `fechamento-cmv.integracao.ts`.

## De onde vem cada parcela

| Parcela                     | Origem                                  | Regra                                                                                                                                                                                     |
| --------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Estoque inicial e final     | Contagens **aprovadas**                 | A contagem mais próxima da virada da semana, dentro da janela (padrão 12 h). Insumo guardado em dois lugares só conta se os dois foram contados. Custo congelado na aprovação.            |
| Compras                     | Notas de entrada **lançadas**           | Pelo dia em que a mercadoria chegou — nunca pelo pagamento.                                                                                                                               |
| Devoluções                  | Movimento `DEVOLUCAO`                   | Descontam a compra.                                                                                                                                                                       |
| Produção                    | `PRODUCAO_CONSUMO` / `PRODUCAO_ENTRADA` | Somam zero no total da loja: o custo muda de insumo, não é criado nem perdido.                                                                                                            |
| Transferência entre lugares | —                                       | Ignorada: mudar de prateleira não é compra nem consumo.                                                                                                                                   |
| Receita                     | Vendas da Saipos e do PDV do Tetteo     | Pelo dia de operação. Padrão: comida e bebida, sem taxa de entrega e de serviço; canceladas de fora. Nunca o repasse do iFood — a comissão é dedução na DRE, não redução de receita aqui. |

## Real, estimado, indisponível

- **Real** — todo insumo com movimento (compra, produção, contagem ou saldo no sistema) tem inventário
  aprovado nas duas viradas.
- **Estimado** — falta contagem de pelo menos um item. Para ele, supõe-se que o estoque não mudou:
  o que entrou foi o que saiu (nunca negativo). A tela mostra quanto do número foi medido.
- **Indisponível** — não há contagem nem compra que sirva de base. A tela diz o que falta e leva até
  onde resolver. Nunca mostra 0%.

Sem receita registrada há valor em reais, mas não percentual.

## Perdas, consumo interno, cortesias

O inventário mede **tudo que saiu**. Perdas e quebras registradas ficam dentro do CMV e aparecem à
parte ("dentro do consumo, o que está registrado") — não se somam de novo. Consumo interno, doações
e embalagens ficam dentro por padrão; desligados na configuração, saem do número e aparecem na conta
como linhas próprias, de modo que CMV + o que saiu = consumo total.

## Semana, dia e fuso

Padrões (valem até alguém gravar a configuração em `/estoque/cmv/configuracao`): semana começa na
segunda, o dia vira às 04:00, fuso America/Fortaleza, meta 38%. A venda das 0h30 de segunda é de
domingo. Nota lançada só com data vale pelo dia digitado.

## Consolidado

Sempre a divisão dos totais. Semana de R$ 10 mil a 50% e semana de R$ 90 mil a 30% dão 32%, não 40%.
Se uma parte não tem dado, o conjunto não tem percentual.

## Teórico

Soma das baixas de ficha técnica que o PDV do Tetteo grava em cada venda, menos os estornos. Vendas
da Saipos ainda não são ligadas às fichas: a tela mostra a cobertura e calcula o percentual só sobre
a parte coberta.

## Fechamento

Fechar a semana guarda a fotografia da apuração. Depois disso a semana mostra o número fechado; o que
for lançado depois aparece como diferença. Reabrir exige motivo, guarda a fotografia anterior e a
próxima aprovação vira uma versão nova. Semana estimada só fecha com ciência expressa e fica
registrada como estimada. O estoque final fechado de uma semana é comparado com o inicial da seguinte.

## Diagnóstico

Compara o período com o anterior e classifica cada achado: **fato** (está registrado), **indício**
(os números apontam, há mais de uma explicação), **hipótese** (causa comum, não confirmável). O que
os fatos não explicam aparece como resíduo. Nunca aponta pessoa.

## Método de custeio

Inalterado: custo médio ponderado por organização, atualizado no lançamento da nota
(`services/notas.ts`). A produção usa a mesma regra para o produto que sai da panela.
