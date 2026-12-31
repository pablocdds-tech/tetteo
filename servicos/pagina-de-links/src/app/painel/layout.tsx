import type { Metadata } from "next";
import { painelLigado, sessaoAtual } from "@/services/sessao";
import { sair } from "./acoes";
import "@/styles/painel.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Painel da loja",
  robots: { index: false, follow: false },
};

const AREAS = [
  { papel: "reservas", rotulo: "Reservas" },
  { papel: "candidaturas", rotulo: "Candidaturas" },
  { papel: "sugestoes", rotulo: "Sugestões" },
  { papel: "conteudo", rotulo: "Conteúdo" },
] as const;

export default async function Painel({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!painelLigado()) {
    return (
      <main className="painel">
        <h1>Painel desligado</h1>
        <p className="apoio-texto">
          O painel só funciona depois de configurar os usuários e o segredo no
          servidor. Veja o README do projeto.
        </p>
      </main>
    );
  }
  const s = await sessaoAtual();
  return (
    <main className="painel">
      {s && (
        <header className="painel-topo">
          <nav aria-label="Áreas do painel">
            {AREAS.filter((a) => s.papeis.includes(a.papel)).map((a) => (
              <a key={a.papel} href={`/painel/${a.papel}`}>
                {a.rotulo}
              </a>
            ))}
          </nav>
          <form action={sair}>
            <span>{s.usuario}</span>
            <button type="submit" className="botao texto">
              Sair
            </button>
          </form>
        </header>
      )}
      {children}
    </main>
  );
}
