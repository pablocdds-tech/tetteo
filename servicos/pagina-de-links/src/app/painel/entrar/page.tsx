import { redirect } from "next/navigation";
import { painelLigado, sessaoAtual } from "@/services/sessao";
import { entrar } from "../acoes";

const ERROS: Record<string, string> = {
  dados: "Usuário ou senha incorretos.",
  espere: "Muitas tentativas. Espere alguns minutos e tente de novo.",
};

export default async function Entrar({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!painelLigado()) return null; // o layout já mostra o aviso
  if (await sessaoAtual()) redirect("/painel");
  const erro = (await searchParams).erro;
  return (
    <form className="fluxo painel-login" action={entrar}>
      <h1>Painel da loja</h1>
      <div className="campo">
        <label htmlFor="pn-usuario">Usuário</label>
        <input
          id="pn-usuario"
          name="usuario"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
        />
      </div>
      <div className="campo">
        <label htmlFor="pn-senha">Senha</label>
        <input
          id="pn-senha"
          name="senha"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>
      <p className="aviso-erro" role="alert">
        {typeof erro === "string" ? (ERROS[erro] ?? "") : ""}
      </p>
      <button type="submit" className="botao">
        Entrar
      </button>
    </form>
  );
}
