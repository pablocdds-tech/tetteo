/**
 * O vocabulário de permissões do App de Estoque.
 *
 * A separação que importa aqui é entre QUANTIDADE e DINHEIRO. Quem conta a
 * câmara fria precisa digitar quilos; não precisa saber quanto a mussarela
 * custa nem qual foi o CMV do mês. São permissões diferentes de propósito.
 *
 * E, desde janeiro de 2027, entre CONTAR e CONFERIR. Quem conta envia; quem
 * confere aprova, e só a aprovação mexe no saldo. Enquanto as duas coisas
 * eram uma permissão só, a mesma pessoa contava e aprovava a própria conta —
 * e uma contagem que ninguém mais olha não é um controle, é um registro.
 *
 * Conferir mostra quanto vale cada DIFERENÇA em reais, para saber por onde
 * começar. O custo unitário e o CMV continuam só em `estoque.custos`.
 *
 * O Diretor tem as duas. Nos demais papéis, "conferir" precisa ser concedida
 * em Configurações › Papéis: ela não existia antes, então ninguém a herdou.
 */
export const PERMISSOES_ESTOQUE = [
  { chave: "estoque.ver", descricao: "Ver posição de estoque e contagens" },
  {
    chave: "estoque.contar",
    descricao: "Contar o estoque e enviar a contagem para conferência",
  },
  {
    chave: "estoque.conferir",
    descricao:
      "Conferir, ver o valor das diferenças, pedir recontagem e aprovar contagens",
  },
  { chave: "estoque.lancar", descricao: "Lançar notas de entrada" },
  { chave: "estoque.custos", descricao: "Ver custos, valores e o CMV" },
] as const;
