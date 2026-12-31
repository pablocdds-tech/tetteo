import type { Metadata } from "next";
import { FormularioDeVagas } from "@/components/FormularioDeVagas";
import { TopoSimples } from "@/components/TopoSimples";
import { FaixaDePrevia } from "@/components/FaixaDePrevia";
import { configuracaoDaPagina } from "@/services/configuracao";
import { sessaoAtual } from "@/services/sessao";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Trabalhe com a gente" };

export default async function Trabalhe({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const p = await searchParams;
  const { cfg, previa } = await configuracaoDaPagina(
    p.previa !== undefined,
    p.previa !== undefined ? await sessaoAtual() : null,
  );
  return (
    <main className="tela sem-barra">
      {previa && <FaixaDePrevia tema={cfg.tema} />}
      <TopoSimples cfg={cfg} />
      <FormularioDeVagas cfg={cfg} />
    </main>
  );
}
