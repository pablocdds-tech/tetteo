import { notFound, redirect } from "next/navigation";
import { obterContexto, pode } from "@/core/sessao/contexto";
import { ConfigurarCardapioOnline } from "@/modules/pdv/components/configurar-cardapio-online";
import { consultarConfigOnline } from "@/modules/pdv/services/cardapio-online";
import { trazerVitrineAcao } from "./acoes";

export default async function PaginaCardapioOnline() {
  const ctx = await obterContexto();
  if (!ctx) redirect("/login");
  if (!pode(ctx, "pdv.ver") || !pode(ctx, "pdv.configurar")) notFound();
  if (!ctx.unidadeAtiva) return null;
  return (
    <ConfigurarCardapioOnline
      key={ctx.unidadeAtiva.id}
      loja={await consultarConfigOnline(ctx)}
      endereco={process.env.APP_CARDAPIO_URL?.trim() || null}
      trazer={trazerVitrineAcao}
    />
  );
}
