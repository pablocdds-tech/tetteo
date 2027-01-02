# Decisões tomadas (para revisão do dono)

Cada linha: a decisão, o porquê, e como mudar.

1. **Branch** — `claude/practical-pasteur-kxzs3r`, exigida pelo ambiente de nuvem. Sem merge e sem deploy.
2. **Testes com banco** — rodam num PostgreSQL descartável dentro do contêiner desta sessão de nuvem
   (não é o computador do dono nem a produção). O ambiente de teste da VPS (`/opt/tetteo-teste`) exige
   SSH, que esta sessão não tem. Rodar a suíte na VPS fica como passo de homologação.
3. **Fonte única do CMV** — `src/server/cmv/`. Estoque e Financeiro só leem. Um App não importa de outro,
   então a regra comum mora na camada de dados.
4. **Aritmética** — inteiros (centavos, milésimos, custo em 4 casas, pontos-base) em `src/lib/exato.ts`.
   Arredondamento metade-para-longe-do-zero, uma vez por linha.
5. **Real × estimado × indisponível** — REAL só com inventário aprovado de todos os itens com movimento
   nas duas viradas. Faltou um item: ESTIMADO (consumo dele = o que entrou), com o % medido à vista.
   Sem contagem e sem compra: INDISPONÍVEL, nunca 0%.
6. **Perdas ficam dentro do CMV**, mostradas à parte. Consumo interno, doação e embalagem saem do número
   só se a configuração mandar (`ConfiguracaoDeCmv`).
7. **Meta 38%**, semana começando na segunda, corte às 04:00, fuso America/Fortaleza — padrões do cálculo,
   usados enquanto ninguém gravar a configuração. Gravada, a do dono vale.
8. **Faixa de atenção** — até 2 pontos acima da meta é amarelo; acima disso, vermelho (`MARGEM_DE_ATENCAO_BPS`).
9. **Cru, preparado e porcionado** — cru e preparado são insumos diferentes ligados por uma produção;
   porcionado é o preparado numa apresentação de contagem ("saco c/ 15 porções de 80 g").
10. **Apresentações de contagem** reutilizam `EmbalagemCompra` (colunas `usoNaCompra`, `usoNaContagem`, `ordem`)
    em vez de uma tabela nova: é a mesma pergunta, "quantas unidades-base cabem nisto".
11. **Contar × conferir** — permissão nova `estoque.conferir`. Quem conta envia; quem confere aprova, e só a
    aprovação mexe no saldo. **Ação de homologação:** conceder "Conferir, pedir recontagem e aprovar contagens"
    ao papel Gerente em Configurações › Papéis (o Diretor já tem). O `prisma/seed.ts` não foi alterado.
12. **Aprovar aplica só a diferença** medida no instante do corte (saldo de agora + diferença), para não
    apagar entradas e vendas feitas entre a contagem e a conferência.
13. **Nota só com data** — no mesmo dia do corte, vale a hora em que a nota foi lançada.
14. **Item não contado nunca vira zero**; "não localizado" só vira zero se o gerente marcar na aprovação.
15. **Sem tolerância cadastrada nada trava a aprovação** (comportamento antigo preservado); com tolerância,
    item fora dela exige justificativa, correção ou recontagem — regra repetida no servidor.
16. **Foto do produto** — não implementada: exigiria coluna no `Insumo`, que é do Cardápio. Precisa de autorização.
17. **Modo offline** — fila no aparelho e retentativa cobrem sinal instável durante a contagem. Abrir a página
    sem sinal nenhum exigiria service worker na casca global (fora do escopo).

## 02/01/2027 — contagem confiável (aprovado pelo dono)

18. **O saldo esperado só aparece para quem confere, até a aprovação.** Quem só conta vê o que enviou. A regra está
    no servidor: `obterConferencia` recusa antes de ler qualquer saldo. Depois de aprovada, o resultado abre para
    quem vê o estoque.
19. **Aprovar a própria contagem exige motivo escrito.** Vale para quem enviou e para quem contou um item que seja.
    O motivo fica na auditoria e no histórico da contagem. Substitui a regra anterior, que só marcava.
20. **Quem confere vê o impacto em R$ de cada diferença**, mesmo sem `estoque.custos`. O custo unitário não é
    mostrado nem enviado, mas dá para calculá-lo dividindo o impacto pela diferença.
21. **Insumos e Visão geral não mostram o saldo a quem conta e não confere.** A situação "Repor" continua; o saldo, o
    "faltam tantos" e o saldo por lugar não saem do servidor. Perdas, Produção e Sugestão de compra ainda mostram o
    saldo a essas pessoas. Na mesma mudança, o custo deixou de ir ao navegador de quem não tem `estoque.custos`.
