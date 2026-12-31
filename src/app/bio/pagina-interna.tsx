import type { ReactNode } from "react";
import { Moldura } from "@/modules/links/components/pagina/moldura";
import { TopoSimples } from "@/modules/links/components/pagina/topo-simples";
import type { ConfiguracaoDoSite } from "@/modules/links/pagina/types";
import { paginaNoAr, paraOCliente } from "@/modules/links/services/publico";

/** Reservas e vagas: a mesma moldura, com o caminho de volta para a página. */
export async function PaginaInterna({
  children,
}: {
  children: (cfg: ConfiguracaoDoSite) => ReactNode;
}) {
  const pagina = await paginaNoAr();
  if (!pagina) return <ForaDoAr />;
  const cfg = paraOCliente(pagina.cfg);
  return (
    <Moldura tema={cfg.tema}>
      <main className="tela sem-barra">
        <TopoSimples cfg={cfg} />
        {children(cfg)}
      </main>
    </Moldura>
  );
}

export function ForaDoAr() {
  return (
    <Moldura>
      <main className="tela sem-barra">
        <p className="vazio">Esta página está fora do ar no momento.</p>
      </main>
    </Moldura>
  );
}
