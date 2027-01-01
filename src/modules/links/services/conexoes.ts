import type { LinksConexao, Prisma } from "@prisma/client";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import { gravarArquivo } from "@/server/arquivos";
import {
  decryptChannelValue,
  encryptChannelValue,
} from "@/server/atendimento-credenciais";
import { db } from "@/server/db";
import { prepararFotoPublica } from "@/server/foto-publica";
import { ErroGoogle, lerLugar, procurarLugar } from "@/server/google-maps";
import {
  baixarFotoDoInstagram,
  ErroInstagram,
  perfilDoInstagram,
  postsDoInstagram,
  renovarInstagram,
} from "@/server/instagram";
import {
  anotarSeguidores,
  LIMITE_GOOGLE_POR_DIA,
  linksDoGoogle,
  postsParaPagina,
  type DadosDoGoogle,
  type DadosDoInstagram,
  type PostGuardado,
} from "../pagina/conexoes";
import { relogioLocal } from "../pagina/horarios";
import { ErroLinks, exigirEscopo, type EscopoLinks } from "./escopo";

type Tipo = "INSTAGRAM" | "GOOGLE";
const FUSO = "America/Fortaleza";
const DIA_MS = 86_400_000;
const FOTOS = 5;
const ENTIDADE = "LinksInstagram";

const cofre = (e: EscopoLinks, tipo: Tipo) => ({
  organizationId: e.organizacaoId,
  storeId: e.unidadeId,
  accountId: `links:${tipo}`,
});
const fechar = (e: EscopoLinks, tipo: Tipo, v: string) =>
  encryptChannelValue(cofre(e, tipo), v);
const abrir = (c: LinksConexao) =>
  decryptChannelValue(cofre(c, c.tipo as Tipo), c.segredo);
const json = (v: unknown) =>
  JSON.parse(JSON.stringify(v)) as Prisma.InputJsonObject;
const achar = (e: EscopoLinks, tipo: Tipo) =>
  db.linksConexao.findUnique({
    where: {
      organizacaoId_unidadeId_tipo: {
        organizacaoId: e.organizacaoId,
        unidadeId: e.unidadeId,
        tipo,
      },
    },
  });

/** A trilha diz o que foi ligado e por quem, nunca o segredo. */
const anotar = (
  ctx: ContextoSessao,
  escopo: EscopoLinks,
  id: string,
  acao: "CRIOU" | "ALTEROU" | "EXCLUIU",
  valoresDepois: Prisma.InputJsonObject,
) =>
  db.auditoria.create({
    data: {
      ...escopo,
      usuarioId: ctx.usuario.id,
      entidade: "LinksConexao",
      entidadeId: id,
      acao,
      valoresDepois,
    },
  });

// ------------------------------------------------------------- Instagram

export async function conectarInstagram(
  ctx: ContextoSessao,
  codigoDado: string,
  buscar: typeof fetch = fetch,
  agora = new Date(),
) {
  const escopo = await exigirEscopo(ctx, "links.editar");
  const codigo = codigoDado.trim();
  if (!/^[\w-]{30,1000}$/.test(codigo))
    throw new ErroLinks(
      "Cole o código inteiro que a Meta mostrou, sem espaços.",
    );
  let perfil: Awaited<ReturnType<typeof perfilDoInstagram>>;
  try {
    perfil = await perfilDoInstagram(codigo, buscar);
  } catch (e) {
    throw new ErroLinks(
      e instanceof ErroInstagram && e.recusado
        ? "O Instagram recusou o código. Gere outro e cole de novo."
        : "O Instagram não respondeu agora. Tente de novo em alguns minutos.",
    );
  }
  const anterior = await achar(escopo, "INSTAGRAM");
  const velho = anterior?.dados as DadosDoInstagram | undefined;
  const mesma = velho?.contaId === perfil.contaId;
  const dados: DadosDoInstagram = {
    ...perfil,
    mostrar: velho?.mostrar ?? true,
    historico: mesma ? velho!.historico : [],
    posts: mesma ? velho!.posts : [],
  };
  const campos = {
    segredo: fechar(escopo, "INSTAGRAM", codigo),
    dados: json(dados),
    conectadaPorId: ctx.usuario.id,
    // O painel da Meta entrega 60 dias; a primeira renovação traz o prazo exato.
    venceEm: new Date(agora.getTime() + 60 * DIA_MS),
    criadaEm: agora,
    tentadaEm: null,
    erro: null,
  };
  const c = await db.linksConexao.upsert({
    where: {
      organizacaoId_unidadeId_tipo: { ...escopo, tipo: "INSTAGRAM" },
    },
    create: { ...escopo, tipo: "INSTAGRAM", ...campos },
    update: campos,
  });
  if (velho && !mesma) await apagarFotos(escopo, velho.posts);
  await anotar(ctx, escopo, c.id, anterior ? "ALTEROU" : "CRIOU", {
    tipo: "INSTAGRAM",
    usuario: perfil.usuario,
  });
  await atualizarInstagram(c.id, buscar, agora);
}

const apagarFotos = (escopo: EscopoLinks, posts: PostGuardado[]) =>
  db.arquivo.updateMany({
    where: {
      organizacaoId: escopo.organizacaoId,
      unidadeId: escopo.unidadeId,
      entidade: ENTIDADE,
      id: { in: posts.flatMap((p) => p.arquivoId ?? []) },
    },
    data: { excluidoEm: new Date() },
  });

/** Busca perfil e posts, copia as fotos novas e renova o código a tempo. */
export async function atualizarInstagram(
  id: string,
  buscar: typeof fetch = fetch,
  agora = new Date(),
): Promise<boolean> {
  // Quem marca primeiro busca; dois relógios não fazem o mesmo trabalho.
  const { count } = await db.linksConexao.updateMany({
    where: {
      id,
      tipo: "INSTAGRAM",
      OR: [
        { tentadaEm: null },
        { tentadaEm: { lt: new Date(agora.getTime() - 5 * 60_000) } },
      ],
    },
    data: { tentadaEm: agora },
  });
  if (!count) return false;
  const c = await db.linksConexao.findUniqueOrThrow({ where: { id } });
  const antes = c.dados as unknown as DadosDoInstagram;
  const escopo = { organizacaoId: c.organizacaoId, unidadeId: c.unidadeId };
  const novas: PostGuardado[] = [];
  try {
    let codigo = abrir(c);
    const idade = agora.getTime() - c.criadaEm.getTime();
    if (
      idade > DIA_MS &&
      c.venceEm &&
      c.venceEm.getTime() - agora.getTime() < 30 * DIA_MS
    ) {
      const r = await renovarInstagram(codigo, buscar);
      codigo = r.codigo;
      // Gravado já: se a busca de posts falhar, o código novo não se perde.
      await db.linksConexao.updateMany({
        where: { id, segredo: c.segredo },
        data: {
          segredo: fechar(escopo, "INSTAGRAM", codigo),
          venceEm: new Date(agora.getTime() + r.segundos * 1000),
          criadaEm: agora,
        },
      });
    }
    const perfil = await perfilDoInstagram(codigo, buscar);
    const lidos = await postsDoInstagram(codigo, perfil.contaId, buscar);
    const conhecidos = new Map(antes.posts.map((p) => [p.id, p.arquivoId]));
    const posts: PostGuardado[] = [];
    for (const { foto, ...p } of lidos) {
      let arquivoId = conhecidos.get(p.id) ?? null;
      const comFoto = posts.filter((x) => x.arquivoId).length;
      if (comFoto >= FOTOS) arquivoId = null;
      else if (!arquivoId) {
        arquivoId = await copiarFoto(c, foto, buscar);
        if (arquivoId) novas.push({ ...p, arquivoId });
      }
      posts.push({ ...p, arquivoId });
    }
    // A escolha de mostrar pode ter mudado enquanto as fotos eram copiadas.
    const agoraHa = await db.linksConexao.findUnique({
      where: { id },
      select: { dados: true },
    });
    const mostrar =
      (agoraHa?.dados as DadosDoInstagram | undefined)?.mostrar ??
      antes.mostrar;
    const salvou = await db.linksConexao.updateMany({
      // Trocaram de conta ou desligaram no meio: o que veio não vale mais.
      where: { id, conectadaPorId: c.conectadaPorId, tentadaEm: agora },
      data: {
        dados: json({
          ...antes,
          mostrar,
          ...perfil,
          historico: anotarSeguidores(
            antes.historico,
            relogioLocal(agora, FUSO).data,
            perfil.seguidores,
          ),
          posts,
        }),
        lidaEm: agora,
        erro: null,
      },
    });
    if (!salvou.count) {
      await apagarFotos(escopo, novas);
      return false;
    }
    const ficam = new Set(posts.map((p) => p.arquivoId));
    await apagarFotos(
      escopo,
      antes.posts.filter((p) => !ficam.has(p.arquivoId)),
    );
    return true;
  } catch (e) {
    await apagarFotos(escopo, novas);
    await db.linksConexao.updateMany({
      where: { id, tentadaEm: agora },
      data: {
        erro:
          e instanceof ErroInstagram && e.recusado
            ? "O Instagram recusou o acesso. Gere outro código e conecte de novo."
            : "O Instagram não respondeu na última tentativa. Tentamos de novo sozinhos.",
      },
    });
    return false;
  }
}

async function copiarFoto(
  c: LinksConexao,
  endereco: string | undefined,
  buscar: typeof fetch,
) {
  const bytes = await baixarFotoDoInstagram(endereco, buscar);
  if (!bytes) return null;
  try {
    const { id } = await gravarArquivo({
      organizacaoId: c.organizacaoId,
      unidadeId: c.unidadeId,
      enviadoPorId: c.conectadaPorId,
      bytes: await prepararFotoPublica(bytes),
      nomeOriginal: "instagram.webp",
      permissaoLeitura: "links.ver",
    });
    await db.arquivo.update({
      where: { id },
      data: { entidade: ENTIDADE, entidadeId: c.unidadeId },
    });
    return id;
  } catch {
    return null;
  }
}

export async function mostrarInstagram(ctx: ContextoSessao, mostrar: boolean) {
  const escopo = await exigirEscopo(ctx, "links.editar");
  const c = await achar(escopo, "INSTAGRAM");
  if (!c) throw new ErroLinks("O Instagram não está conectado.");
  await db.$executeRaw`UPDATE "links_conexao" SET "dados" = jsonb_set("dados", '{mostrar}', to_jsonb(${mostrar}::boolean)) WHERE "id" = ${c.id}`;
  await anotar(ctx, escopo, c.id, "ALTEROU", { tipo: "INSTAGRAM", mostrar });
}

/** Os posts da conta, ou nulo para valerem os colocados à mão. */
export async function postsDaConta(escopo: EscopoLinks) {
  const c = await achar(escopo, "INSTAGRAM");
  const d = c?.dados as unknown as DadosDoInstagram | undefined;
  if (!d?.mostrar) return null;
  const posts = postsParaPagina(d);
  return posts.length ? posts : null;
}

const SEIS_HORAS = 6 * 3_600_000;
export async function rodarInstagram(agora = new Date()) {
  const vencidas = await db.linksConexao.findMany({
    where: {
      tipo: "INSTAGRAM",
      OR: [
        { tentadaEm: null },
        { tentadaEm: { lt: new Date(agora.getTime() - SEIS_HORAS) } },
      ],
    },
    select: { id: true },
    take: 20,
  });
  for (const { id } of vencidas) await atualizarInstagram(id, fetch, agora);
}
export function iniciarRelogioDoInstagram() {
  const estado = globalThis as typeof globalThis & {
    linksInstagram?: ReturnType<typeof setInterval>;
  };
  if (process.env.NODE_ENV === "test" || estado.linksInstagram) return;
  let ocupado = false;
  estado.linksInstagram = setInterval(async () => {
    if (ocupado) return;
    ocupado = true;
    try {
      await rodarInstagram();
    } catch {
      console.error("[página de links] Instagram temporariamente parado.");
    } finally {
      ocupado = false;
    }
  }, 10 * 60_000);
  estado.linksInstagram.unref();
}

// ---------------------------------------------------------------- Google

/** Confere a chave procurando o lugar. Sem chave nova, usa a que já está guardada. */
export async function procurarNoGoogle(
  ctx: ContextoSessao,
  chaveDada: string,
  texto: string,
  buscar: typeof fetch = fetch,
) {
  const escopo = await exigirEscopo(ctx, "links.editar");
  const atual = await achar(escopo, "GOOGLE");
  const nova = chaveDada.trim();
  if (nova && !/^[\w-]{30,100}$/.test(nova))
    throw new ErroLinks("Cole a chave inteira, sem espaços.");
  if (!nova && !atual) throw new ErroLinks("Cole a chave do Google.");
  if (texto.trim().length < 3)
    throw new ErroLinks("Escreva o nome da pizzaria como está no Google Maps.");
  const chave = nova || abrir(atual!);
  let lugares: Awaited<ReturnType<typeof procurarLugar>>;
  try {
    lugares = await procurarLugar(chave, texto.trim().slice(0, 200), buscar);
  } catch (e) {
    throw new ErroLinks(
      e instanceof ErroGoogle && e.recusado
        ? "O Google recusou a chave. Confira se a Places API (New) está ativada e se há faturamento na conta."
        : "O Google não respondeu agora. Tente de novo em alguns minutos.",
    );
  }
  if (!lugares.length)
    throw new ErroLinks("Nada encontrado. Inclua a cidade no nome.");
  if (nova) {
    const dados: DadosDoGoogle = { lugarId: null, rotulo: "" };
    const c = await db.linksConexao.upsert({
      where: { organizacaoId_unidadeId_tipo: { ...escopo, tipo: "GOOGLE" } },
      create: {
        ...escopo,
        tipo: "GOOGLE",
        segredo: fechar(escopo, "GOOGLE", nova),
        dados: json(dados),
        conectadaPorId: ctx.usuario.id,
      },
      update: { segredo: fechar(escopo, "GOOGLE", nova), erro: null },
    });
    await anotar(ctx, escopo, c.id, atual ? "ALTEROU" : "CRIOU", {
      tipo: "GOOGLE",
    });
  }
  return lugares;
}

export async function escolherLugar(
  ctx: ContextoSessao,
  lugarId: string,
  rotulo: string,
) {
  const escopo = await exigirEscopo(ctx, "links.editar");
  const c = await achar(escopo, "GOOGLE");
  if (!c) throw new ErroLinks("Procure a pizzaria no Google primeiro.");
  if (!/^[A-Za-z0-9_-]{10,300}$/.test(lugarId))
    throw new ErroLinks("Escolha um dos lugares da lista.");
  const dados: DadosDoGoogle = { lugarId, rotulo: rotulo.trim().slice(0, 200) };
  await db.linksConexao.update({
    where: { id: c.id },
    data: { dados: json(dados), erro: null },
  });
  await anotar(ctx, escopo, c.id, "ALTEROU", { tipo: "GOOGLE", lugarId });
}

export async function googleDaPagina(escopo: EscopoLinks) {
  const c = await achar(escopo, "GOOGLE");
  const d = c?.dados as unknown as DadosDoGoogle | undefined;
  return d?.lugarId ? linksDoGoogle(d.lugarId) : null;
}

/**
 * Nota e avaliações, na hora em que o cliente pede. Nada é guardado: o Google
 * não permite. Nulo quando passou do limite do dia ou o Google não respondeu.
 */
export async function avaliacoesDoGoogle(
  escopo: EscopoLinks,
  buscar: typeof fetch = fetch,
  agora = new Date(),
) {
  const c = await achar(escopo, "GOOGLE");
  const d = c?.dados as unknown as DadosDoGoogle | undefined;
  if (!c || !d?.lugarId) return null;
  const dia = relogioLocal(agora, FUSO).data;
  const conta = await db.$executeRaw`
    UPDATE "links_conexao"
    SET "uso" = CASE WHEN "usoDia" = ${dia} THEN "uso" + 1 ELSE 1 END, "usoDia" = ${dia}
    WHERE "id" = ${c.id} AND ("usoDia" <> ${dia} OR "uso" < ${LIMITE_GOOGLE_POR_DIA})`;
  if (!conta) return null;
  try {
    const lugar = await lerLugar(abrir(c), d.lugarId, buscar);
    if (c.erro)
      await db.linksConexao.update({
        where: { id: c.id },
        data: { erro: null },
      });
    return lugar;
  } catch (e) {
    await db.linksConexao.updateMany({
      where: { id: c.id },
      data: {
        erro:
          e instanceof ErroGoogle && e.recusado
            ? "O Google recusou a última consulta. Confira a chave e o faturamento da conta."
            : "O Google não respondeu na última consulta.",
      },
    });
    return null;
  }
}

// ----------------------------------------------------------------- telas

export async function consultarConexoes(
  ctx: ContextoSessao,
  agora = new Date(),
) {
  const escopo = await exigirEscopo(ctx);
  const [ig, go] = await Promise.all([
    achar(escopo, "INSTAGRAM"),
    achar(escopo, "GOOGLE"),
  ]);
  const dia = relogioLocal(agora, FUSO).data;
  return {
    instagram: ig && {
      dados: ig.dados as unknown as DadosDoInstagram,
      lidaEm: ig.lidaEm,
      venceEm: ig.venceEm,
      erro: ig.erro,
    },
    google: go && {
      dados: go.dados as unknown as DadosDoGoogle,
      usoHoje: go.usoDia === dia ? go.uso : 0,
      erro: go.erro,
    },
  };
}

export async function desconectar(ctx: ContextoSessao, tipo: string) {
  const escopo = await exigirEscopo(ctx, "links.editar");
  if (tipo !== "INSTAGRAM" && tipo !== "GOOGLE")
    throw new ErroLinks("Conexão desconhecida.");
  const c = await achar(escopo, tipo);
  if (!c) throw new ErroLinks("Essa conta já não está conectada.");
  await db.linksConexao.deleteMany({ where: { id: c.id } });
  if (tipo === "INSTAGRAM")
    await apagarFotos(escopo, (c.dados as unknown as DadosDoInstagram).posts);
  await anotar(ctx, escopo, c.id, "EXCLUIU", { tipo });
}
