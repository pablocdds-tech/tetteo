import type { Metadata } from "next";
import { FormularioDeVagas } from "@/modules/links/components/pagina/formulario-de-vagas";
import { PaginaInterna } from "../pagina-interna";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Trabalhe com a gente" };

export default function Pagina() {
  return (
    <PaginaInterna>{(cfg) => <FormularioDeVagas cfg={cfg} />}</PaginaInterna>
  );
}
