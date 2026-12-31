import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { Moldura } from "@/modules/links/components/pagina/moldura";
import { PaginaDeLinks } from "@/modules/links/components/pagina/pagina-de-links";
import { consultarConteudo } from "@/modules/links/services/conteudo";
import type { ConfiguracaoDoSite } from "@/modules/links/pagina/types";

export const metadata: Metadata = { title: "Prévia da página de links" };

/** Aqui a foto ainda é privada: vem com a sessão da pessoa, não do endereço público. */
const comFotosPrivadas = (cfg: ConfiguracaoDoSite) =>
  JSON.parse(
    JSON.stringify(cfg).replaceAll('"/foto/', '"/api/arquivos/'),
  ) as ConfiguracaoDoSite;

/** O rascunho como o cliente veria, fora da casca do Tetteo. */
export default async function Previa() {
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
        <PaginaDeLinks
          cfg={comFotosPrivadas(cfg)}
          agoraInicial={new Date().toISOString()}
          metricasIniciais={{}}
          previa
        />
      </Moldura>
    </>
  );
}
