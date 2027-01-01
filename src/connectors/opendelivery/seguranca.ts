import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import type { ContextoSessao } from "@/core/sessao/nucleo";
import { ErroOd } from "./config";

export function hashOd(valor: string) {
  return createHash("sha256").update(valor).digest("hex");
}
/** Comparação em tempo constante, qualquer que seja o tamanho das entradas. */
export function igualOd(a: string, b: string) {
  return timingSafeEqual(Buffer.from(hashOd(a)), Buffer.from(hashOd(b)));
}

function chave() {
  const valor = process.env.OPENDELIVERY_ENCRYPTION_KEY;
  if (!valor && process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 32)
    return Buffer.from(
      hkdfSync(
        "sha256",
        process.env.AUTH_SECRET,
        "tetteo",
        "opendelivery:v1",
        32,
      ),
    );
  if (!valor || !/^[a-f0-9]{64}$/i.test(valor))
    throw new ErroOd(
      "configuracao",
      "Configure a chave de proteção do Open Delivery no servidor.",
    );
  return Buffer.from(valor, "hex");
}

/** O que amarra um segredo cifrado à conexão dona dele. */
export function contextoOd(
  escopo: { organizacaoId: string; unidadeId: string },
  conexaoId: string,
  uso: "segredo" | "token" | "pedido",
) {
  return JSON.stringify([
    "opendelivery:v1",
    escopo.organizacaoId,
    escopo.unidadeId,
    conexaoId,
    uso,
  ]);
}
export function cifrarOd(valor: string, contexto: string) {
  const iv = randomBytes(12);
  const cifra = createCipheriv("aes-256-gcm", chave(), iv);
  cifra.setAAD(Buffer.from(contexto));
  const corpo = Buffer.concat([cifra.update(valor, "utf8"), cifra.final()]);
  return [iv, cifra.getAuthTag(), corpo]
    .map((v) => v.toString("base64url"))
    .join(".");
}
export function decifrarOd(valor: string, contexto: string) {
  try {
    const partes = valor.split(".");
    if (partes.length !== 3) throw new Error();
    const [iv, tag, corpo] = partes.map((v) => Buffer.from(v, "base64url"));
    if (iv.length !== 12 || tag.length !== 16) throw new Error();
    const cifra = createDecipheriv("aes-256-gcm", chave(), iv);
    cifra.setAAD(Buffer.from(contexto));
    cifra.setAuthTag(tag);
    return Buffer.concat([cifra.update(corpo), cifra.final()]).toString("utf8");
  } catch (erro) {
    if (erro instanceof ErroOd) throw erro;
    throw new ErroOd(
      "credencial",
      "Não foi possível abrir um dado protegido do Open Delivery. Revise a chave no servidor.",
    );
  }
}

/**
 * Assinatura do aviso: HMAC-SHA256 do corpo exatamente como chegou, com o
 * client secret como chave, em hexadecimal minúsculo.
 */
export function assinaturaOd(corpo: Buffer, segredo: string) {
  return createHmac("sha256", segredo).update(corpo).digest("hex");
}
/** Confere a assinatura; aceita hexadecimal maiúsculo ou minúsculo. */
export function assinaturaConfereOd(
  corpo: Buffer,
  segredo: string,
  recebida: string | null,
) {
  if (!recebida || !/^[a-f0-9]{64}$/i.test(recebida)) return false;
  return igualOd(assinaturaOd(corpo, segredo), recebida.toLowerCase());
}

/** Chave que o aplicativo usa para ler o cardápio. Mostrada uma única vez. */
export function novaApiKey() {
  return randomBytes(36).toString("base64url");
}

export function escopoOd(contexto: ContextoSessao) {
  if (
    !contexto.permissoes.has("*") &&
    !contexto.permissoes.has("configuracoes.opendelivery")
  )
    throw new ErroOd(
      "permissao",
      "Você não tem permissão para gerenciar o Open Delivery.",
    );
  const unidadeId = contexto.unidadeAtiva?.id;
  if (!unidadeId || !contexto.unidadesVisiveis.some((u) => u.id === unidadeId))
    throw new ErroOd(
      "unidade",
      "Selecione uma unidade autorizada para configurar o Open Delivery.",
    );
  return {
    organizacaoId: contexto.organizacao.id,
    unidadeId,
    usuarioId: contexto.usuario.id,
  };
}
export type EscopoOd = ReturnType<typeof escopoOd>;
/** Organização e unidade: o mínimo que toda consulta leva. */
export type EscopoUnidadeOd = { organizacaoId: string; unidadeId: string };
