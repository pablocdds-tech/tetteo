import type { Metadata } from "next";
import { FormularioDeVagas } from "@/components/FormularioDeVagas";
import { TopoSimples } from "@/components/TopoSimples";
import { carregarConfiguracao } from "@/services/configuracao";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Trabalhe com a gente" };

export default async function Trabalhe() {
  const cfg = await carregarConfiguracao();
  return (
    <main className="tela sem-barra">
      <TopoSimples cfg={cfg} />
      <FormularioDeVagas cfg={cfg} />
    </main>
  );
}
