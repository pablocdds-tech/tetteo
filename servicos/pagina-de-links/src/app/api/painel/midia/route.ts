import { randomUUID } from "node:crypto";
import {
  LIMITE_IMAGEM_BYTES,
  podeAcessar,
  tipoDaImagem,
} from "@/domain/painel";
import {
  acrescentar,
  guardarMidia,
  removerMidia,
} from "@/services/armazenamento";
import { sessaoAtual } from "@/services/sessao";

function mesmaOrigem(req: Request): boolean {
  const origem = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return !!origem && !!host && new URL(origem).host === host;
  } catch {
    return false;
  }
}

/** Envia ou remove uma imagem. JPG, PNG ou WebP até 2 MB, conferida pelo conteúdo. */
export async function POST(req: Request) {
  const s = await sessaoAtual();
  if (!s)
    return Response.json(
      { erros: ["Sua sessão acabou. Entre de novo."] },
      { status: 401 },
    );
  if (!podeAcessar(s, "conteudo") || !mesmaOrigem(req))
    return Response.json(
      { erros: ["Você não tem permissão para enviar imagens."] },
      { status: 403 },
    );
  if (
    Number(req.headers.get("content-length") ?? 0) >
    LIMITE_IMAGEM_BYTES + 64 * 1024
  )
    return Response.json(
      { erros: ["A imagem passa de 2 MB."] },
      { status: 413 },
    );
  let f: FormData;
  try {
    f = await req.formData();
  } catch {
    return Response.json({ erros: ["Pedido inválido."] }, { status: 400 });
  }
  const remover = f.get("remover");
  if (typeof remover === "string" && remover) {
    await removerMidia(remover);
    await acrescentar("auditoria", {
      quando: new Date().toISOString(),
      usuario: s.usuario,
      acao: "midia.remover",
      alvo: remover,
    });
    return Response.json({ ok: true });
  }
  const arq = f.get("imagem");
  if (!(arq instanceof File) || !arq.size)
    return Response.json({ erros: ["Escolha uma imagem."] }, { status: 422 });
  if (arq.size > LIMITE_IMAGEM_BYTES)
    return Response.json(
      { erros: ["A imagem passa de 2 MB."] },
      { status: 413 },
    );
  const bytes = new Uint8Array(await arq.arrayBuffer());
  const tipo = tipoDaImagem(bytes);
  if (!tipo)
    return Response.json(
      { erros: ["Envie a imagem em JPG, PNG ou WebP."] },
      { status: 422 },
    );
  const nome = `${randomUUID()}.${tipo}`;
  await guardarMidia(nome, bytes);
  await acrescentar("auditoria", {
    quando: new Date().toISOString(),
    usuario: s.usuario,
    acao: "midia.enviar",
    alvo: nome,
  });
  return Response.json(
    { ok: true, caminho: `/midia/${nome}` },
    { status: 201 },
  );
}
