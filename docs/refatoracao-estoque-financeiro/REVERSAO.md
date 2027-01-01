# Plano de reversão

Nada foi publicado. Enquanto o PR 51 não for aceito, reverter é não aceitar.

## Depois de publicado

1. **Código** — reverter o commit de merge na `main` (`git revert -m 1 <merge>`) e publicar. As telas
   antigas voltam.
2. **Banco** — a migração `20270102100000_estoque_contagem_producao_cmv` só acrescenta. O código
   anterior ignora as colunas e tabelas novas, então **não é preciso desfazê-la** para voltar.
3. **O que precisa de atenção se houve uso antes de reverter:**
   - contagens em `ENVIADA` ou `RECONTAGEM`: o código antigo só conhece `ABERTA`, `FECHADA` e
     `CANCELADA`. Antes de reverter, aprove ou cancele essas contagens pela tela nova;
   - movimentos `PRODUCAO_CONSUMO` e `PRODUCAO_ENTRADA`: o código antigo não tem rótulo para eles.
     Estorne as produções registradas antes de reverter, ou mantenha o código novo.
4. **Remoção definitiva (opcional, só com autorização e backup)** — as tabelas `contagem_lancamento`,
   `producao`, `configuracao_de_cmv`, `fechamento_de_cmv` e `revisao_de_fechamento_cmv` podem ser
   removidas sem tocar nas antigas. As colunas novas podem ficar.

## Permissões

A permissão `estoque.conferir` é nova. Revertendo o código, ela deixa de ser consultada; não é preciso
removê-la dos papéis.

## Migrações da segunda rodada

`20270103090000_estoque_compras_tolerancia_validade` e `20270103100000_financeiro_cartoes_e_canais`
também só acrescentam (tabelas novas e uma coluna opcional). Valem as mesmas regras: o código
anterior as ignora. Atenção a um caso: fatura de cartão paga gera uma saída de caixa real no
financeiro; reverter o código não desfaz esse lançamento, que continua legível como conta a pagar.
