import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after, beforeEach } from "node:test";
import sharp from "sharp";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import type { gerarJson } from "@/server/ia/gerar-json";
import {
  atualizarInstagram,
  avaliacoesDoGoogle,
  conectarInstagram,
  consultarConexoes,
  desconectar,
  escolherLugar,
  googleDaPagina,
  mostrarInstagram,
  postsDaConta,
  procurarNoGoogle,
} from "./conexoes";
import { LIMITE_GOOGLE_POR_DIA } from "../pagina/conexoes";
import { analisarPagina, LIMITE_POR_DIA, listarAnalises } from "./analise";
import { consultarNumeros, criarParceiro, encerrarParceiro } from "./numeros";
import { db } from "@/server/db";
import { horasDosPedidos } from "@/server/tempos-de-entrega";
import {
  carregarVersao,
  consultarConteudo,
  descartarRascunho,
  enviarImagem,
  listarVersoes,
  publicar,
  salvarSecao,
  tirarDoAr,
} from "./conteudo";
import {
  contarToque,
  entregaDaPagina,
  imagemNoAr,
  medirTempos,
  paginaNoAr,
  receberSugestao,
} from "./publico";
import {
  configurarEntrega,
  consultarEntrega,
  escolherEntrega,
} from "./entrega";
import {
  arquivarSugestao,
  listarSugestoes,
  resumoDeVisitas,
} from "./sugestoes";

const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  !url.pathname.includes("_test")
)
  throw new Error("Este teste exige PostgreSQL local exclusivo _test.");
const nadaNoAr = () =>
  db.linksPagina.updateMany({ data: { publicada: false } });
beforeEach(nadaNoAr);
after(async () => {
  await nadaNoAr();
  await db.$disconnect();
});

async function cenario(permissoes = ["*"]) {
  const org = await db.organizacao.create({
    data: { nome: "Rede fictícia", slug: `links-test-${randomUUID()}` },
  });
  const unidade = await db.unidade.create({
    data: { organizacaoId: org.id, nome: "Loja fictícia", codigo: "A" },
  });
  const usuario = await db.usuario.create({
    data: {
      nome: "Editora fictícia",
      email: `${randomUUID()}@example.invalid`,
      status: "ATIVO",
    },
  });
  const ctx: ContextoSessao = {
    usuario: { ...usuario, avatarUrl: null },
    organizacao: { id: org.id, nome: org.nome },
    unidadeAtiva: unidade,
    unidadesVisiveis: [unidade],
    podeVerRedeInteira: false,
    ehDiretor: permissoes.includes("*"),
    permissoes: new Set(permissoes),
  };
  return { ctx, escopo: { organizacaoId: org.id, unidadeId: unidade.id } };
}
const marca = (nome: string, extra = {}) => ({
  nome,
  fundo: "#8c2f1b",
  fundoEscuro: "#2b1410",
  destaque: "#f2b233",
  barraFixa: "sim",
  ...extra,
});
const ficha = async (ctx: ContextoSessao) =>
  (await consultarConteudo(ctx)).ficha;

test("rascunho, publicação, versões e retirada do ar", async () => {
  const { ctx } = await cenario();
  const inicio = await consultarConteudo(ctx);
  assert.equal(inicio.cfg.marca.nome, "Rede fictícia");
  assert.equal(inicio.cfg.demonstracao, true);
  assert.equal(inicio.ficha, "0.0");
  await assert.rejects(publicar(ctx, "0.0"), /Não há mudanças/);

  await salvarSecao(ctx, "marca", marca("Pizzaria Um"), "0.0");
  assert.equal(await paginaNoAr(), null);
  const rascunho = await consultarConteudo(ctx);
  assert.deepEqual(rascunho.rascunho?.mudancas, ["Marca e cores"]);

  // Quem estava com a tela antiga não apaga o trabalho de ninguém.
  await assert.rejects(
    salvarSecao(ctx, "marca", marca("Atropelo"), "0.0"),
    /Outra pessoa alterou/,
  );
  await publicar(ctx, rascunho.ficha);
  assert.equal((await paginaNoAr())?.cfg.marca.nome, "Pizzaria Um");

  await salvarSecao(ctx, "marca", marca("Pizzaria Dois"), await ficha(ctx));
  assert.equal((await paginaNoAr())?.cfg.marca.nome, "Pizzaria Um");
  await publicar(ctx, await ficha(ctx));
  assert.deepEqual(
    (await listarVersoes(ctx)).map((v) => v.revisao),
    [2, 1],
  );

  await carregarVersao(ctx, 1, await ficha(ctx));
  assert.equal((await consultarConteudo(ctx)).cfg.marca.nome, "Pizzaria Um");
  assert.equal((await paginaNoAr())?.cfg.marca.nome, "Pizzaria Dois");
  const antiga = await ficha(ctx);
  await descartarRascunho(ctx, antiga);
  await assert.rejects(descartarRascunho(ctx, antiga), /Outra pessoa/);
  assert.equal((await consultarConteudo(ctx)).rascunho, null);

  await tirarDoAr(ctx, await ficha(ctx));
  assert.equal(await paginaNoAr(), null);
  await publicar(ctx, await ficha(ctx));
  assert.equal((await paginaNoAr())?.cfg.marca.nome, "Pizzaria Dois");
  assert.equal((await consultarConteudo(ctx)).noAr.revisao, 2);
});

test("dois salvamentos ao mesmo tempo: só um passa", async () => {
  const { ctx } = await cenario();
  const r = await Promise.allSettled(
    ["A", "B"].map((n) => salvarSecao(ctx, "marca", marca(n), "0.0")),
  );
  assert.deepEqual(r.map((x) => x.status).sort(), ["fulfilled", "rejected"]);
});

test("um só endereço público: a segunda unidade é recusada", async () => {
  const [a, b] = [await cenario(), await cenario()];
  for (const { ctx } of [a, b])
    await salvarSecao(ctx, "marca", marca("Casa"), "0.0");
  await publicar(a.ctx, await ficha(a.ctx));
  await assert.rejects(
    publicar(b.ctx, await ficha(b.ctx)),
    /página de outra unidade/,
  );
  assert.equal((await paginaNoAr())?.unidadeId, a.escopo.unidadeId);
});

test("permissão e isolamento entre unidades", async () => {
  const leitora = await cenario(["links.ver"]);
  await consultarConteudo(leitora.ctx);
  await assert.rejects(
    salvarSecao(leitora.ctx, "marca", marca("X"), "0.0"),
    /permissão/,
  );
  const semNada = await cenario(["pdv.ver"]);
  await assert.rejects(consultarConteudo(semNada.ctx), /permissão/);
  const dona = await cenario();
  await salvarSecao(dona.ctx, "marca", marca("Da dona"), "0.0");
  assert.equal((await consultarConteudo((await cenario()).ctx)).rascunho, null);
});

test("link perigoso e imagem alheia não entram", async () => {
  const [a, b] = [await cenario(), await cenario()];
  await assert.rejects(
    salvarSecao(
      a.ctx,
      "marca",
      marca("Casa", { logo: "javascript:alert(1)" }),
      "0.0",
    ),
    /https/,
  );
  const png = await sharp({
    create: { width: 40, height: 40, channels: 3, background: "#a00" },
  })
    .png()
    .toBuffer();
  const id = await enviarImagem(a.ctx, new Uint8Array(png));
  await assert.rejects(
    salvarSecao(b.ctx, "marca", marca("Casa", { logo: `/foto/${id}` }), "0.0"),
    /não está mais disponível/,
  );
  await salvarSecao(
    a.ctx,
    "marca",
    marca("Casa", { logo: `/foto/${id}` }),
    "0.0",
  );
  // Só fica pública quando aparece no que está no ar.
  assert.equal(await imagemNoAr(id), false);
  await publicar(a.ctx, await ficha(a.ctx));
  assert.equal(await imagemNoAr(id), true);
  await tirarDoAr(a.ctx, await ficha(a.ctx));
  assert.equal(await imagemNoAr(id), false);
});

test("sugestões e toques vão para a unidade que está no ar", async () => {
  const [a, b] = [await cenario(), await cenario()];
  await assert.rejects(
    receberSugestao({ nome: "Cliente", texto: "Mais sabores" }),
    /fechadas/,
  );
  assert.equal(await contarToque("page_view"), false);
  await salvarSecao(a.ctx, "marca", marca("Casa"), "0.0");
  await publicar(a.ctx, await ficha(a.ctx));

  await assert.rejects(receberSugestao({ nome: "", texto: "" }), /Escreva/);
  await receberSugestao({ nome: " Cliente ", texto: "Mais sabores" });
  const [s] = await listarSugestoes(a.ctx);
  assert.deepEqual([s.nome, s.texto], ["Cliente", "Mais sabores"]);
  assert.equal((await listarSugestoes(b.ctx)).length, 0);
  await assert.rejects(arquivarSugestao(b.ctx, s.id, true), /não existe/);
  await arquivarSugestao(a.ctx, s.id, true);
  assert.equal((await listarSugestoes(a.ctx)).length, 0);
  assert.equal((await listarSugestoes(a.ctx, true)).length, 1);

  await Promise.all(Array.from({ length: 5 }, () => contarToque("page_view")));
  await contarToque("order_click");
  await contarToque("page_view", new Date(Date.now() - 9 * 86_400_000));
  assert.equal(await contarToque("inventado"), false);
  assert.deepEqual(await resumoDeVisitas(a.ctx), {
    visitas: 5,
    pedidos: 1,
    whatsapp: 0,
    mapa: 0,
    vitrine: 0,
    botoes: 0,
  });
});

test("números: origem, item e parceiro, sem guardar o que o navegador inventa", async () => {
  const a = await cenario();
  const b = await cenario();
  await salvarSecao(a.ctx, "marca", marca("Casa"), "0.0");
  await salvarSecao(
    a.ctx,
    "botoes",
    {
      "botoes.0.titulo": "Cardápio",
      "botoes.0.icone": "cardapio",
      "botoes.0.opcoes": "https://example.com",
    },
    await ficha(a.ctx),
  );
  await publicar(a.ctx, await ficha(a.ctx));
  await criarParceiro(a.ctx, "@Maria Fictícia");
  await assert.rejects(criarParceiro(a.ctx, "maria ficticia"), /Já existe/);
  await assert.rejects(criarParceiro(a.ctx, "Instagram"), /específico/);

  const botao = (await consultarConteudo(a.ctx)).cfg.botoes![0].id;
  const tocar = (evento: string, origem: string, item?: string) =>
    contarToque(evento, new Date(), { origem, item });
  await Promise.all([
    tocar("page_view", "ig"),
    tocar("page_view", "maria-ficticia"),
    tocar("page_view", "maria-ficticia"),
    tocar("order_click", "maria-ficticia"),
    tocar("link_click", "xyz", botao),
    tocar("link_click", "xyz", "item-inventado"),
  ]);
  const { atual, parceiros } = await consultarNumeros(a.ctx, {});
  assert.deepEqual([atual.visitas, atual.pedir], [3, 1]);
  assert.deepEqual(atual.origens.map((o) => o.nome).sort(), [
    "@Maria Fictícia",
    "Instagram",
    "Outros",
  ]);
  assert.deepEqual(
    atual.itens.map((i) => [i.nome, i.total]),
    [["Cardápio", 1]],
  );
  assert.equal((await consultarNumeros(b.ctx, {})).atual.visitas, 0);

  // Tirado só no rascunho, o cliente ainda vê: o nome continua conhecido.
  await salvarSecao(a.ctx, "botoes", {}, await ficha(a.ctx));
  assert.equal(
    (await consultarNumeros(a.ctx, {})).atual.itens[0].nome,
    "Cardápio",
  );

  await assert.rejects(encerrarParceiro(b.ctx, parceiros[0].id), /não existe/);
  await encerrarParceiro(a.ctx, parceiros[0].id);
  const depois = await consultarNumeros(a.ctx, {});
  assert.equal(depois.parceiros.length, 0);
  assert.ok(depois.atual.origens.some((o) => o.nome === "@Maria Fictícia"));
  await criarParceiro(a.ctx, "Maria Fictícia");
  assert.equal((await consultarNumeros(a.ctx, {})).parceiros.length, 1);
});

test("tempos: valem a primeira hora de cada etapa e só as entregas", async () => {
  const { ctx, escopo } = await cenario();
  const agora = new Date();
  const ha = (min: number, seg = 0) =>
    new Date(agora.getTime() - min * 60_000 - seg * 1000);
  const pedido = async (
    numero: number,
    modalidade: string,
    chegou: number,
    extra = {},
  ) => {
    const recebido = await db.pedidoRecebido.create({
      data: {
        ...escopo,
        origem: "cardapioweb",
        referencia: String(numero),
        numeroOrigem: String(numero),
        situacao: "closed",
        conteudo: { modalidade, cliente: "NÃO PODE SAIR" },
        criadoNaOrigemEm: ha(chegou + 36),
        atualizadoNaOrigemEm: ha(0),
      },
    });
    await db.pdvPedido.create({
      data: {
        ...escopo,
        recebidoId: recebido.id,
        numero,
        status: "ENTREGUE",
        criadoEm: ha(chegou + 36),
        prontoEm: ha(chegou + 24),
        saiuEntregaEm: ha(chegou + 20),
        // Fechado agora, no fim da noite: regravou o campo.
        entregueEm: ha(0),
        ...extra,
        eventos: {
          create: [
            {
              para: "SAIU_ENTREGA",
              versao: 2,
              operador: "Integração",
              criadoEm: ha(chegou + 20),
            },
            {
              para: "ENTREGUE",
              versao: 3,
              operador: "Integração",
              criadoEm: ha(chegou, numero),
            },
            {
              para: "ENTREGUE",
              versao: 4,
              operador: "Integração",
              criadoEm: ha(0),
            },
          ],
        },
      },
    });
  };
  await pedido(1, "ENTREGA", 2);
  await pedido(2, "ENTREGA", 7);
  await pedido(3, "ENTREGA", 12);
  await pedido(4, "RETIRADA", 1);
  await pedido(5, "ENTREGA", 4, { canceladoEm: ha(3) });

  const horas = await horasDosPedidos(escopo, ha(24 * 60));
  assert.equal(horas.length, 5);
  assert.doesNotMatch(JSON.stringify(horas), /NÃO PODE SAIR/);
  const { cfg } = await consultarConteudo(ctx);
  const m = await medirTempos(escopo, cfg, agora, true);
  assert.deepEqual([m.cozinhaMin, m.entregaMin, m.casaMin], [12, 20, 36]);
  const semBaixa = await medirTempos(escopo, cfg, agora);
  assert.deepEqual([semBaixa.cozinhaMin, semBaixa.casaMin], [12, undefined]);
  const outra = await cenario();
  assert.equal(
    (await medirTempos(outra.escopo, cfg, agora, true)).mostrar,
    false,
  );
});

test("tempo de entrega: um toque vale na hora, sem rascunho, e só para quem pode", async () => {
  const { ctx } = await cenario(["links.ver", "links.entrega"]);
  assert.equal((await consultarEntrega(ctx)).mostrar, false);
  await escolherEntrega(ctx, "longa");
  const depois = await consultarEntrega(ctx);
  assert.equal(depois.mostrar, true);
  assert.equal(depois.agora?.nivel, "longa");
  const estado = await consultarConteudo(ctx);
  assert.equal(estado.rascunho, null);
  assert.equal(estado.ficha, "0.0");

  const faixas = {
    ultraRapida: { de: 15, ate: 25 },
    rapida: { de: 30, ate: 45 },
    longa: { de: 50, ate: 75 },
  };
  await configurarEntrega(ctx, { mostrar: true, faixas });
  assert.equal((await consultarEntrega(ctx)).agora?.nivel, "longa");
  assert.throws(
    () =>
      configurarEntrega(ctx, {
        mostrar: true,
        faixas: { ...faixas, rapida: { de: 45, ate: 30 } },
      }),
    /maior/,
  );
  assert.throws(() => escolherEntrega(ctx, "voando"), /Escolha/);

  const leitora = await cenario(["links.ver"]);
  await assert.rejects(
    escolherEntrega(leitora.ctx, "ultraRapida"),
    /permissão/,
  );
  const outra = await cenario();
  assert.equal((await consultarEntrega(outra.ctx)).agora, undefined);

  // Publicada, o cliente recebe a escolha sem saber quem fez.
  await escolherEntrega(outra.ctx, "ultraRapida");
  await salvarSecao(outra.ctx, "marca", marca("Casa"), await ficha(outra.ctx));
  await publicar(outra.ctx, await ficha(outra.ctx));
  const publica = entregaDaPagina((await paginaNoAr())!);
  assert.equal(publica?.nivel, "ultraRapida");
  assert.doesNotMatch(JSON.stringify(publica), /Editora/);
});

const ia = (r: unknown) => (async () => r) as unknown as typeof gerarJson;

test("análise: guarda a nota das regras, aproveita a IA e respeita permissão e limite", async () => {
  const a = await cenario();
  const b = await cenario();
  const agora = new Date("2027-01-01T20:00:00-03:00");

  let enviado = "";
  const r = await analisarPagina(a.ctx, agora, (async (p: {
    dados: unknown;
  }) => {
    enviado = JSON.stringify(p.dados);
    return {
      resumo: "Falta terminar de montar a página.",
      gargaloId: "sem-pedido",
      gargalo: "Sem o link, o cliente não tem como pedir.",
      acoes: [],
    };
  }) as unknown as typeof gerarJson);
  assert.equal(r.porIA, true);
  assert.doesNotMatch(enviado, new RegExp(a.ctx.usuario.nome));
  const [primeira] = await listarAnalises(a.ctx);
  assert.equal(primeira.resultado.resumo, "Falta terminar de montar a página.");
  assert.equal(primeira.resultado.nota, primeira.nota);
  assert.equal((await listarAnalises(b.ctx)).length, 0);

  // Sem resposta da IA, as regras ficam guardadas do mesmo jeito.
  assert.equal((await analisarPagina(a.ctx, agora, ia(null))).porIA, false);
  const leitora = await cenario(["links.ver"]);
  await assert.rejects(
    analisarPagina(leitora.ctx, agora, ia(null)),
    /permissão/,
  );

  const resto = await Promise.allSettled(
    Array.from({ length: LIMITE_POR_DIA }, () =>
      analisarPagina(a.ctx, agora, ia(null)),
    ),
  );
  assert.equal(
    resto.filter((x) => x.status === "fulfilled").length,
    LIMITE_POR_DIA - 2,
  );
});

const CODIGO = "codigoficticio_".repeat(4);
/** Um Instagram e um Google de mentira, com o estado que cada teste quiser. */
async function deFora() {
  const foto = new Uint8Array(
    await sharp({
      create: { width: 40, height: 40, channels: 3, background: "#a42" },
    })
      .jpeg()
      .toBuffer(),
  );
  const estado = {
    posts: ["1", "2"],
    recusar: false,
    chamadas: [] as string[],
  };
  const buscar = (async (u: unknown) => {
    const url = new URL(String(u));
    estado.chamadas.push(url.pathname);
    if (url.hostname.endsWith("cdninstagram.com")) return new Response(foto);
    if (estado.recusar) return Response.json({}, { status: 400 });
    if (url.pathname.endsWith("/me"))
      return Response.json({
        user_id: "17841400000000000",
        username: "casa.ficticia",
        followers_count: 120,
        media_count: 2,
      });
    if (url.pathname.endsWith("/media"))
      return Response.json({
        data: estado.posts.map((id) => ({
          id,
          media_type: "IMAGE",
          media_url: `https://x.cdninstagram.com/${id}.jpg`,
          permalink: `https://www.instagram.com/p/${id}/`,
          like_count: 3,
        })),
      });
    if (url.pathname === "/refresh_access_token")
      return Response.json({
        access_token: `novo_${CODIGO}`,
        expires_in: 5_184_000,
      });
    if (url.pathname.endsWith("places:searchText"))
      return Response.json({
        places: [
          { id: "ChIJficticio01", displayName: { text: "Casa Fictícia" } },
        ],
      });
    return Response.json({ rating: 4.5, userRatingCount: 12, reviews: [] });
  }) as typeof fetch;
  return { estado, buscar };
}

test("Instagram: copia os posts, renova o acesso e apaga tudo ao desconectar", async () => {
  const { ctx, escopo } = await cenario();
  const outra = await cenario();
  const { estado, buscar } = await deFora();
  const t0 = new Date("2027-01-01T12:00:00-03:00");
  const depois = (dias: number) => new Date(t0.getTime() + dias * 86_400_000);

  await assert.rejects(conectarInstagram(ctx, "curto", buscar), /inteiro/);
  await conectarInstagram(ctx, CODIGO, buscar, t0);
  const posts = (await postsDaConta(escopo))!;
  assert.deepEqual(
    posts.map((p) => p.link),
    ["https://www.instagram.com/p/1/", "https://www.instagram.com/p/2/"],
  );
  const telas = JSON.stringify(await consultarConexoes(ctx));
  const trilha = JSON.stringify(await db.auditoria.findMany({ where: escopo }));
  const linha = await db.linksConexao.findFirstOrThrow({ where: escopo });
  for (const onde of [telas, trilha, linha.segredo])
    assert.ok(!onde.includes("codigoficticio"));

  // A foto só é pública com a página no ar e enquanto o post estiver nela.
  const primeira = posts[0].imagem.slice("/foto/".length);
  assert.equal(await imagemNoAr(primeira), false);
  await salvarSecao(ctx, "marca", marca("Casa"), "0.0");
  await publicar(ctx, await ficha(ctx));
  assert.equal(await imagemNoAr(primeira), true);

  // Cedo demais não busca de novo; depois, só a foto nova é baixada.
  assert.equal(await atualizarInstagram(linha.id, buscar, t0), false);
  estado.posts = ["3", "2"];
  estado.chamadas = [];
  assert.equal(await atualizarInstagram(linha.id, buscar, depois(1)), true);
  assert.deepEqual(
    estado.chamadas.filter((c) => c.endsWith(".jpg")),
    ["/3.jpg"],
  );
  assert.equal(await imagemNoAr(primeira), false);
  assert.ok(!estado.chamadas.includes("/refresh_access_token"));

  // Trocada enquanto as fotos são copiadas, a escolha da equipe é a que fica.
  estado.posts = ["4", "3", "2"];
  await atualizarInstagram(
    linha.id,
    (async (u: unknown) => {
      if (String(u).endsWith("4.jpg")) await mostrarInstagram(ctx, false);
      return buscar(u as string);
    }) as typeof fetch,
    depois(2),
  );
  const { dados } = (await consultarConexoes(ctx)).instagram!;
  assert.deepEqual([dados.mostrar, dados.posts.length], [false, 3]);
  await mostrarInstagram(ctx, true);
  estado.posts = ["3", "2"];

  await atualizarInstagram(linha.id, buscar, depois(40));
  assert.ok(estado.chamadas.includes("/refresh_access_token"));
  const renovada = await db.linksConexao.findUniqueOrThrow({
    where: { id: linha.id },
  });
  assert.equal(renovada.venceEm?.getTime(), depois(100).getTime());

  // Recusado: os posts que já temos continuam na página.
  estado.recusar = true;
  await atualizarInstagram(linha.id, buscar, depois(41));
  assert.match((await consultarConexoes(ctx)).instagram!.erro!, /recusou/);
  assert.equal((await postsDaConta(escopo))?.length, 2);

  await mostrarInstagram(ctx, false);
  assert.equal(await postsDaConta(escopo), null);
  await assert.rejects(desconectar(outra.ctx, "INSTAGRAM"), /não está/);
  await desconectar(ctx, "INSTAGRAM");
  assert.equal((await consultarConexoes(ctx)).instagram, null);
  assert.equal(
    await db.arquivo.count({
      where: { ...escopo, entidade: "LinksInstagram", excluidoEm: null },
    }),
    0,
  );
});

test("Google: procura, confirma o lugar e respeita o limite do dia sem guardar nada", async () => {
  const { ctx, escopo } = await cenario();
  const { buscar } = await deFora();
  const hoje = new Date("2027-01-01T12:00:00-03:00");
  await assert.rejects(procurarNoGoogle(ctx, "", "Casa", buscar), /chave/);
  const [lugar] = await procurarNoGoogle(ctx, CODIGO, "Casa Fictícia", buscar);
  assert.equal(await googleDaPagina(escopo), null);
  await escolherLugar(ctx, lugar.id, lugar.nome);
  assert.match((await googleDaPagina(escopo))!.avaliar, /ChIJficticio01/);

  const r = await Promise.all(
    Array.from({ length: LIMITE_GOOGLE_POR_DIA + 5 }, () =>
      avaliacoesDoGoogle(escopo, buscar, hoje),
    ),
  );
  assert.equal(r.filter(Boolean).length, LIMITE_GOOGLE_POR_DIA);
  const amanha = new Date(hoje.getTime() + 86_400_000);
  assert.equal((await avaliacoesDoGoogle(escopo, buscar, amanha))?.nota, 4.5);
  assert.doesNotMatch(
    JSON.stringify(await db.linksConexao.findMany({ where: escopo })),
    /4\.5|codigoficticio/,
  );
  const leitora = await cenario(["links.ver"]);
  await assert.rejects(
    procurarNoGoogle(leitora.ctx, CODIGO, "Casa", buscar),
    /permissão/,
  );
});
