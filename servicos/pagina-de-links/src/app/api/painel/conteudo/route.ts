import type { Campos } from "@/domain/conteudo";
import { podeAcessar } from "@/domain/painel";
import {
  carregarVersaoNoRascunho,
  descartarRascunho,
  publicarRascunho,
  salvarNoRascunho,
} from "@/services/configuracao";
import { sessaoAtual } from "@/services/sessao";

/** O pedido precisa vir de uma página deste mesmo site. */
function mesmaOrigem(req: Request): boolean {
  const origem = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return !!origem && !!host && new URL(origem).host === host;
  } catch {
    return false;
  }
}

/** Salva no rascunho, publica, descarta ou carrega uma versão. Só para quem tem o papel de conteúdo. */
export async function POST(req: Request) {
  const s = await sessaoAtual();
  if (!s)
    return Response.json(
      { erros: ["Sua sessão acabou. Entre de novo."] },
      { status: 401 },
    );
  if (!podeAcessar(s, "conteudo"))
    return Response.json(
      { erros: ["Você não tem permissão para editar o conteúdo."] },
      { status: 403 },
    );
  if (!mesmaOrigem(req))
    return Response.json({ erros: ["Pedido recusado."] }, { status: 403 });
  let f: FormData;
  try {
    f = await req.formData();
  } catch {
    return Response.json({ erros: ["Pedido inválido."] }, { status: 400 });
  }
  const campos: Campos = {};
  for (const [k, v] of f.entries())
    if (typeof v === "string" && k.length <= 80 && v.length <= 5000)
      campos[k] = v;
  const secao = campos.secao ?? "";
  const ficha = campos.revisao ?? "";
  if (!/^\d+\.\d+$/.test(ficha))
    return Response.json({ erros: ["Pedido inválido."] }, { status: 400 });
  const r =
    secao === "publicar"
      ? await publicarRascunho(s, ficha)
      : secao === "descartar"
        ? await descartarRascunho(s, ficha)
        : secao === "restaurar"
          ? await carregarVersaoNoRascunho(s, Number(campos.alvo), ficha)
          : await salvarNoRascunho(s, secao, campos, ficha);
  if (!r.ok) return Response.json({ erros: r.erros }, { status: 422 });
  return Response.json({ ok: true });
}
