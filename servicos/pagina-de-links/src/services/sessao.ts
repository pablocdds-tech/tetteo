import "server-only";
import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  lerUsuarios,
  podeAcessar,
  type Papel,
  type Sessao,
} from "@/domain/painel";

/**
 * Sessão do painel. Os usuários vêm de PAINEL_USUARIOS (JSON com usuário, hash
 * scrypt e papéis) e o cookie é assinado com PAINEL_SEGREDO. Sem as duas
 * variáveis o painel fica desligado: ninguém entra.
 */
const COOKIE = "painel_sessao";
const DURACAO_MS = 8 * 60 * 60 * 1000;

const segredo = () => {
  const s = process.env.PAINEL_SEGREDO ?? "";
  return s.length >= 32 ? s : null;
};
const usuarios = () => lerUsuarios(process.env.PAINEL_USUARIOS);
export const painelLigado = () => !!segredo() && usuarios().length > 0;

function derivar(senha: string, sal: Buffer): Promise<Buffer> {
  return new Promise((ok, falha) =>
    scrypt(senha, sal, 64, (e, k) => (e ? falha(e) : ok(k))),
  );
}

export async function gerarHash(senha: string): Promise<string> {
  const sal = randomBytes(16);
  return `scrypt$${sal.toString("hex")}$${(await derivar(senha, sal)).toString("hex")}`;
}

// Usado quando o usuário não existe, para a resposta demorar o mesmo que uma senha errada.
const HASH_FALSO = `scrypt$${"0".repeat(32)}$${"0".repeat(128)}`;

export async function conferirSenha(
  usuario: string,
  senha: string,
): Promise<Sessao | null> {
  const u = usuarios().find((x) => x.usuario === usuario);
  const [, salHex, hashHex] = (u?.hash ?? HASH_FALSO).split("$");
  const esperado = Buffer.from(hashHex, "hex");
  const obtido = await derivar(senha.slice(0, 200), Buffer.from(salHex, "hex"));
  const igual = timingSafeEqual(esperado, obtido);
  if (!u || !igual || !segredo()) return null;
  return {
    usuario: u.usuario,
    papeis: u.papeis,
    expira: Date.now() + DURACAO_MS,
  };
}

const assinar = (corpo: string, chave: string) =>
  createHmac("sha256", chave).update(corpo).digest("base64url");

export function selar(s: Sessao): string | null {
  const chave = segredo();
  if (!chave) return null;
  const corpo = Buffer.from(JSON.stringify(s)).toString("base64url");
  return `${corpo}.${assinar(corpo, chave)}`;
}

export function abrir(token: string | undefined): Sessao | null {
  const chave = segredo();
  if (!chave || !token) return null;
  const [corpo, assinatura] = token.split(".");
  if (!corpo || !assinatura) return null;
  const a = Buffer.from(assinatura);
  const b = Buffer.from(assinar(corpo, chave));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const s = JSON.parse(
      Buffer.from(corpo, "base64url").toString("utf8"),
    ) as Sessao;
    if (typeof s.expira !== "number" || s.expira < Date.now()) return null;
    // O usuário precisa continuar existindo, e os papéis valem os de agora, não os do dia do login.
    const u = usuarios().find((x) => x.usuario === s.usuario);
    return u
      ? { usuario: u.usuario, papeis: u.papeis, expira: s.expira }
      : null;
  } catch {
    return null;
  }
}

export async function sessaoAtual(): Promise<Sessao | null> {
  return abrir((await cookies()).get(COOKIE)?.value);
}

export async function iniciarSessao(s: Sessao) {
  (await cookies()).set(COOKIE, selar(s)!, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: DURACAO_MS / 1000,
  });
}

export async function encerrarSessao() {
  (await cookies()).delete(COOKIE);
}

/** Para páginas e ações do painel: sem sessão vai ao login; sem o papel, volta ao início do painel. */
export async function exigir(papel?: Papel): Promise<Sessao> {
  const s = await sessaoAtual();
  if (!s) redirect("/painel/entrar");
  if (papel && !podeAcessar(s, papel)) redirect("/painel");
  return s;
}
