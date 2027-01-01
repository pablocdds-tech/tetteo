import type {
  CardapioParaAplicativos,
  ProdutoParaAplicativos,
} from "@/lib/pedido-aplicativo";
import { TTL_OD } from "./config";
import { semanaEmUtc, type HorasOd } from "./horarios";
import { idsOd, type TipoServicoOd } from "./ids";
import { cnpjOd, esquemaDadosLojaOd, faltasDaLoja } from "./loja";

/**
 * O CARDÁPIO NO FORMATO DO PADRÃO (`GET /v1/merchant`, schema `Merchant`).
 *
 * Função pura: recebe o cardápio neutro do PDV e os dados da loja e devolve o
 * documento pronto. O padrão proíbe `null`: campo opcional sem valor não sai.
 */

type Situacao = "AVAILABLE" | "UNAVAILABLE";
type Preco = { value: number; currency: "BRL" };
type PrecoDoItem = Preco & { originalValue: number };
type Imagem = { URL: string };
export type ServicoOd = {
  id: string;
  status: Situacao;
  serviceType: TipoServicoOd;
  menuId: string;
  serviceHours: { id: string; weekHours: HorasOd[] };
};
export type ItemOd = {
  id: string;
  name: string;
  description: string;
  externalCode: string;
  status: Situacao;
  image?: Imagem;
  unit: "UN";
};
export type OpcaoOd = {
  id: string;
  itemId: string;
  index: number;
  status: Situacao;
  price: PrecoDoItem;
  maxPermitted: 1;
};
export type GrupoOd = {
  id: string;
  index: number;
  name: string;
  externalCode: string;
  status: Situacao;
  minPermitted: number;
  maxPermitted: number;
  priceMethod: "SUM" | "AVG";
  options: OpcaoOd[];
};
export type OfertaOd = {
  id: string;
  itemId: string;
  index: number;
  status: Situacao;
  price: PrecoDoItem;
  optionGroupsId?: string[];
};
export type CategoriaOd = {
  id: string;
  index: number;
  name: string;
  externalCode: string;
  status: Situacao;
  itemOfferId: string[];
};
export type MerchantOd = {
  lastUpdate: string;
  TTL: number;
  id: string;
  status: Situacao;
  basicInfo: {
    name: string;
    document: string;
    corporateName: string;
    description: string;
    averageTicket?: number;
    averagePreparationTime: number;
    minOrderValue: Preco;
    merchantType: "RESTAURANT";
    merchantCategories: string[];
    address: {
      country: "BR";
      state: string;
      city: string;
      district: string;
      street: string;
      number: string;
      postalCode: string;
      complement: string;
      latitude: number;
      longitude: number;
    };
    contactEmails: string[];
    contactPhones: { commercialNumber: string; whatsappNumber?: string };
    logoImage: Imagem;
  };
  services: ServicoOd[];
  menus: {
    id: string;
    name: string;
    externalCode: string;
    categoryId: string[];
  }[];
  categories: CategoriaOd[];
  itemOffers: OfertaOd[];
  items: ItemOd[];
  optionGroups: GrupoOd[];
};
export type ResultadoMerchantOd =
  { ok: true; merchant: MerchantOd } | { ok: false; faltas: string[] };

const reais = (centavos: number) => Math.round(centavos) / 100;
const preco = (centavos: number): PrecoDoItem => ({
  value: reais(centavos),
  originalValue: reais(centavos),
  currency: "BRL",
});
const situacao = (emFalta: boolean): Situacao =>
  emFalta ? "UNAVAILABLE" : "AVAILABLE";
const cortar = (texto: string, max: number) => texto.trim().slice(0, max);

export function montarMerchant(entrada: {
  merchantId: string;
  documento: string | null | undefined;
  dados: unknown;
  cardapio: CardapioParaAplicativos;
  urlDaFoto: (arquivoId: string) => string;
  agora: Date;
}): ResultadoMerchantOd {
  const { merchantId, cardapio, urlDaFoto, agora } = entrada;
  const faltas = faltasDaLoja(entrada);
  if (merchantId.length < 36 || merchantId.length > 100)
    faltas.push("A identificação da loja nos aplicativos é inválida.");
  const documento = cnpjOd(entrada.documento);
  const lido = esquemaDadosLojaOd.safeParse(entrada.dados);
  const { loja } = cardapio;
  if (faltas.length || !documento || !lido.success || !loja.logo)
    return { ok: false, faltas };
  const dados = lido.data;
  const ids = idsOd(merchantId);
  const imagem = (foto: string | null) =>
    foto ? { image: { URL: urlDaFoto(foto) } } : {};

  const itens = new Map<string, ItemOd>();
  const ofertas = new Map<string, OfertaOd>();
  const grupos = new Map<string, GrupoOd>();
  const ofertaDoProduto = (produto: ProdutoParaAplicativos) => {
    const id = ids.oferta(produto.id);
    if (ofertas.has(id)) return id;
    const itemId = ids.item(produto.id);
    itens.set(itemId, {
      id: itemId,
      name: cortar(produto.nome, 150),
      description: produto.descricao.trim(),
      externalCode: produto.id,
      status: situacao(produto.emFalta),
      ...imagem(produto.foto),
      unit: "UN",
    });
    const gruposDoProduto = produto.grupos
      .filter((grupo) => grupo.opcoes.length > 0)
      .map((grupo) => {
        const grupoId = ids.grupo(produto.id, grupo.id);
        grupos.set(grupoId, {
          id: grupoId,
          index: grupos.size,
          name: cortar(grupo.nome, 150),
          externalCode: grupo.id,
          status: "AVAILABLE",
          minPermitted: grupo.minimo,
          maxPermitted: grupo.maximo,
          priceMethod: grupo.calculo === "MEDIA" ? "AVG" : "SUM",
          options: grupo.opcoes.map((opcao, index) => {
            const itemDaOpcao = ids.itemDaOpcao(opcao.id);
            // A mesma opção pode estar em vários produtos: um item só.
            if (!itens.has(itemDaOpcao))
              itens.set(itemDaOpcao, {
                id: itemDaOpcao,
                name: cortar(opcao.nome, 150),
                description: opcao.descricao.trim(),
                externalCode: opcao.id,
                status: situacao(opcao.emFalta),
                ...imagem(opcao.foto),
                unit: "UN",
              });
            return {
              id: ids.opcao(produto.id, grupo.id, opcao.id),
              itemId: itemDaOpcao,
              index,
              status: situacao(opcao.emFalta),
              price: preco(opcao.precoCentavos),
              maxPermitted: 1 as const,
            };
          }),
        });
        return grupoId;
      });
    ofertas.set(id, {
      id,
      itemId,
      index: ofertas.size,
      status: situacao(produto.emFalta),
      price: preco(produto.baseCentavos),
      ...(gruposDoProduto.length ? { optionGroupsId: gruposDoProduto } : {}),
    });
    return id;
  };

  const categorias = new Map<string, CategoriaOd>();
  for (const categoria of cardapio.categorias) {
    if (!categoria.produtos.length) continue;
    const id = ids.categoria(categoria.nome);
    const ofertasDaCategoria = categoria.produtos.map(ofertaDoProduto);
    const existente = categorias.get(id);
    if (existente)
      existente.itemOfferId = [
        ...new Set([...existente.itemOfferId, ...ofertasDaCategoria]),
      ];
    else
      categorias.set(id, {
        id,
        index: categorias.size,
        name: cortar(categoria.nome, 150),
        externalCode: categoria.nome,
        status: "AVAILABLE",
        itemOfferId: [...new Set(ofertasDaCategoria)],
      });
  }

  const menuId = ids.menu();
  const semana = semanaEmUtc(loja.horarios, loja.fusoHorario, agora);
  const geral = situacao(loja.pausada);
  const servico = (tipo: TipoServicoOd): ServicoOd => ({
    id: ids.servico(tipo),
    status: geral,
    serviceType: tipo,
    menuId,
    serviceHours: { id: ids.horarios(tipo), weekHours: semana },
  });
  const atualizado = new Date(cardapio.atualizadoEm);
  const whatsapp = loja.whatsapp.replace(/\D/g, "");

  return {
    ok: true,
    merchant: {
      lastUpdate: (Number.isNaN(atualizado.getTime())
        ? agora
        : atualizado
      ).toISOString(),
      TTL: TTL_OD,
      id: merchantId,
      status: geral,
      basicInfo: {
        name: cortar(loja.nome, 500),
        document: documento,
        corporateName: dados.razaoSocial,
        description: dados.descricao,
        ...(dados.ticketMedioCentavos === undefined
          ? {}
          : { averageTicket: reais(dados.ticketMedioCentavos) }),
        averagePreparationTime: dados.tempoMedioPreparoMinutos,
        minOrderValue: { value: reais(loja.minimoCentavos), currency: "BRL" },
        merchantType: "RESTAURANT",
        merchantCategories: [...dados.categorias],
        address: {
          country: "BR",
          state: dados.endereco.uf,
          city: dados.endereco.cidade,
          district: dados.endereco.bairro,
          street: dados.endereco.logradouro,
          number: dados.endereco.numero,
          postalCode: dados.endereco.cep,
          complement: dados.endereco.complemento,
          latitude: dados.endereco.latitude,
          longitude: dados.endereco.longitude,
        },
        contactEmails: [...dados.emails],
        contactPhones: {
          commercialNumber: dados.telefoneComercial,
          ...(whatsapp ? { whatsappNumber: whatsapp } : {}),
        },
        logoImage: { URL: urlDaFoto(loja.logo) },
      },
      services: [
        ...(loja.aceitaEntrega ? [servico("DELIVERY")] : []),
        ...(loja.aceitaRetirada ? [servico("TAKEOUT")] : []),
      ],
      menus: [
        {
          id: menuId,
          name: "Cardápio",
          externalCode: "cardapio",
          categoryId: [...categorias.keys()],
        },
      ],
      categories: [...categorias.values()],
      itemOffers: [...ofertas.values()],
      items: [...itens.values()],
      optionGroups: [...grupos.values()],
    },
  };
}
