import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { Moldura } from "@/modules/links/components/pagina/moldura";
import { paraPrevia } from "@/modules/links/components/pagina/previa";
import type { Entrega } from "@/modules/links/pagina/entrega";
import type { ConfiguracaoDoSite } from "@/modules/links/pagina/types";
import { consultarConteudo } from "@/modules/links/services/conteudo";
import { consultarEntrega } from "@/modules/links/services/entrega";

/** O rascunho como o cliente veria, fora da casca do Tetteo. */
export async function Rascunho({
  children,
}: {
  children: (cfg: ConfiguracaoDoSite, entrega: Entrega) => ReactNode;
}) {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "links.ver") || !ctx.unidadeAtiva) notFound();
  const { cfg, rascunho } = await consultarConteudo(ctx);
  return (
    <>
      <p
        role="status"
        className="bg-warn-sub text-warn px-4 py-2 text-center text-sm font-semibold"
      >
        {rascunho
          ? "Prévia do rascunho. Ainda não está no ar."
          : "Prévia. Não há mudanças pendentes."}
      </p>
      <Moldura tema={cfg.tema}>
        {children(paraPrevia(cfg), await consultarEntrega(ctx))}
      </Moldura>
    </>
  );
}
