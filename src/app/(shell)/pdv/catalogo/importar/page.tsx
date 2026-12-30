import { notFound, redirect } from "next/navigation";

import { obterContexto, pode } from "@/core/sessao/contexto";
import { ImportarCardapio } from "@/modules/pdv/components/importar-cardapio";

import { conferirCardapioAcao, importarCardapioAcao } from "./acoes";

export default async function PaginaImportarCardapio() {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "pdv.configurar") || !pode(ctx, "cardapio.editar")) notFound();
  if (!ctx.unidadeAtiva) return null;
  return (
    <ImportarCardapio
      conferir={conferirCardapioAcao}
      importar={importarCardapioAcao}
    />
  );
}
