import type { Metadata } from "next";
import {
  quemMede,
  rastreamentoValido,
} from "@/modules/links/pagina/rastreamento";
import { linkWhatsapp } from "@/modules/links/pagina/url";
import { googleDaPagina } from "@/modules/links/services/conexoes";
import { paginaNoAr } from "@/modules/links/services/publico";
import { PaginaInterna } from "../pagina-interna";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Privacidade e termos" };

/** Diz só o que a página faz de verdade: cada parte aparece se estiver ligada. */
export default async function Pagina() {
  const pagina = await paginaNoAr();
  const google = pagina && (await googleDaPagina(pagina));
  return (
    <PaginaInterna>
      {(cfg) => {
        const contas = rastreamentoValido(cfg.rastreamento);
        const zap = cfg.lojas
          .map((l) => linkWhatsapp(l.canais.whatsapp?.numero))
          .find(Boolean);
        return (
          <section className="texto-corrido">
            <h1 className="secao-titulo">Privacidade e termos</h1>
            <p>
              Esta é a página de links da {cfg.marca.nome}. Ela mostra como
              pedir e falar com a gente. O pedido é fechado no cardápio ou no
              WhatsApp, que têm as próprias regras.
            </p>
            <h2>O que você envia</h2>
            <p>
              Se você reservar uma mesa, se candidatar a uma vaga ou mandar uma
              sugestão, recebemos o que você escreveu e anexou. Usamos isso só
              para responder ao que você pediu.
            </p>
            <h2>O que contamos</h2>
            <p>
              Somamos visitas e toques por dia, sem guardar quem visitou. O
              endereço da sua conexão é usado por alguns minutos para impedir
              abuso.
            </p>
            {contas && (
              <>
                <h2>Medição</h2>
                <p>
                  Só com a sua permissão, usamos cookies do {quemMede(contas)}{" "}
                  para medir a visita e os anúncios. Você pode mudar de ideia no
                  fim da página principal. Reservas e candidaturas não são
                  medidas.
                </p>
              </>
            )}
            {google && (
              <>
                <h2>Google Maps</h2>
                <p>
                  As avaliações são buscadas no Google quando você toca para
                  ver. Ao usar essa parte, valem os{" "}
                  <a
                    href="https://maps.google.com/help/terms_maps/"
                    target="_blank"
                    rel="noopener"
                  >
                    Termos do Google Maps
                  </a>{" "}
                  e a{" "}
                  <a
                    href="https://policies.google.com/privacy"
                    target="_blank"
                    rel="noopener"
                  >
                    Política de Privacidade do Google
                  </a>
                  .
                </p>
              </>
            )}
            <h2>Seus dados</h2>
            <p>
              Para ver, corrigir ou apagar o que você enviou, fale com a gente
              {zap && (
                <>
                  {" "}
                  pelo{" "}
                  <a href={zap} target="_blank" rel="noopener">
                    WhatsApp
                  </a>
                </>
              )}
              .
            </p>
          </section>
        );
      }}
    </PaginaInterna>
  );
}
