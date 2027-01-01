import type { CATEGORIAS_LOJA_OD } from "@/connectors/opendelivery/loja";

/** O que uma ação da tela devolve ao formulário que a chamou. */
export type EstadoOd = {
  erro?: string;
  ok?: string;
  /** Chave de leitura recém-criada. Vive só no estado do componente. */
  chave?: string;
};

export const ERRO_GENERICO =
  "Não foi possível concluir. Tente de novo em instantes.";

/** Os tipos de loja do padrão, em português. */
export const CATEGORIAS: Record<(typeof CATEGORIAS_LOJA_OD)[number], string> = {
  BURGERS: "Hambúrguer",
  PIZZA: "Pizza",
  FAST_FOOD: "Lanches rápidos",
  HOT_DOG: "Cachorro-quente",
  JAPANESE: "Japonesa",
  DESSERTS: "Sobremesas",
  AMERICAN: "Americana",
  ICE_CREAM: "Sorvetes",
  BBQ: "Churrasco",
  SANDWICH: "Sanduíches",
  MEXICAN: "Mexicana",
  BRAZILIAN: "Brasileira",
  PASTRY: "Pastel",
  ARABIAN: "Árabe",
  COMFORT_FOOD: "Comida caseira",
  VEGETARIAN: "Vegetariana",
  VEGAN: "Vegana",
  BAKERY: "Padaria",
  HEALTHY: "Saudável",
  ITALIAN: "Italiana",
  CHINESE: "Chinesa",
  JUICE_SMOOTHIES: "Sucos e vitaminas",
  SEAFOOD: "Frutos do mar",
  CAFE: "Cafeteria",
  SALADS: "Saladas",
  COFFEE_TEA: "Cafés e chás",
  PASTA: "Massas",
  BREAKFAST_BRUNCH: "Café da manhã",
  LATIN_AMERICAN: "Latino-americana",
  CONVENIENCE: "Conveniência",
  PUB: "Bar",
  HAWAIIAN: "Havaiana",
  EUROPEAN: "Europeia",
  FAMILY_MEALS: "Refeições para a família",
  FRENCH: "Francesa",
  INDIAN: "Indiana",
  PORTUGUESE: "Portuguesa",
  SPANISH: "Espanhola",
  GOURMET: "Gourmet",
  KIDS_FRIENDLY: "Para crianças",
  SOUTH_AMERICAN: "Sul-americana",
  SPECIALTY_FOODS: "Especialidades",
  ARGENTINIAN: "Argentina",
  PREMIUM: "Premium",
  AFFORDABLE_MEALS: "Refeições econômicas",
};

/** O nome de cada campo dos dados da loja, como aparece na tela. */
export const CAMPOS_DA_LOJA: Record<string, string> = {
  razaoSocial: "Razão social",
  descricao: "Descrição da loja",
  emails: "E-mails",
  telefoneComercial: "Telefone comercial",
  categorias: "Tipo de loja",
  tempoMedioPreparoMinutos: "Tempo médio de preparo",
  ticketMedioCentavos: "Valor médio de um pedido",
  "endereco.logradouro": "Rua",
  "endereco.numero": "Número",
  "endereco.complemento": "Complemento",
  "endereco.bairro": "Bairro",
  "endereco.cidade": "Cidade",
  "endereco.uf": "Estado",
  "endereco.cep": "CEP",
  "endereco.latitude": "Latitude",
  "endereco.longitude": "Longitude",
};

/** O último erro de uma conexão, do código curto para uma frase. */
const ERROS_DA_CONEXAO: Record<string, string> = {
  aceite:
    "Um pedido não pôde ser aceito no PDV agora. O Tetteo tenta de novo sozinho.",
  andamento:
    "Não foi possível ler o andamento dos pedidos no PDV. O Tetteo tenta de novo sozinho.",
  contrato:
    "O aplicativo respondeu de um jeito fora do padrão. Confira o endereço do aplicativo com o suporte dele.",
  indisponivel: "O aplicativo não respondeu. O Tetteo tenta de novo sozinho.",
  identidade:
    "Chegou um pedido que não é desta loja. Confira com o aplicativo a identificação da loja.",
  reautenticar:
    "O aplicativo recusou o código e a senha de acesso. Confira os dois e salve de novo.",
  limite:
    "O aplicativo pediu para o Tetteo esperar antes de chamar de novo. Volta sozinho.",
  loja: "Faltam os dados da loja para os aplicativos. Preencha a seção acima.",
  permissao:
    "O aplicativo não autorizou esta loja. Confira o cadastro da loja no aplicativo.",
  credencial:
    "O Tetteo não conseguiu abrir a senha guardada. Informe a senha de acesso de novo.",
  configuracao:
    "Falta uma configuração no servidor do Tetteo. Fale com quem cuida do sistema.",
  interno:
    "Houve uma falha no Tetteo ao falar com o aplicativo. O Tetteo tenta de novo sozinho.",
};
export function erroDaConexaoNaTela(codigo: string | null) {
  if (!codigo) return null;
  return (
    ERROS_DA_CONEXAO[codigo] ??
    "A última tentativa de falar com o aplicativo falhou. O Tetteo tenta de novo sozinho."
  );
}
