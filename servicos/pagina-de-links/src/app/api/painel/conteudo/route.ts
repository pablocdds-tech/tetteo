import type { Campos } from "@/domain/conteudo";
import { podeAcessar } from "@/domain/painel";
import { publicarSecao, restaurarVersao } from "@/services/configuracao";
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

/** Publica uma seção do conteúdo, ou restaura uma versão. Só para quem tem o papel de conteúdo. */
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
  const revisao = Number(campos.revisao);
  if (!Number.isInteger(revisao))
    return Response.json({ erros: ["Pedido inválido."] }, { status: 400 });
  const r =
    secao === "restaurar"
      ? await restaurarVersao(s, Number(campos.alvo), revisao)
      : await publicarSecao(s, secao, campos, revisao);
  if (!r.ok) return Response.json({ erros: r.erros }, { status: 422 });
  return Response.json({ ok: true, revisao: r.revisao });
}
