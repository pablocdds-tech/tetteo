import { classes } from "@/components/classes";
import { STATUS_SUGESTAO } from "@/domain/painel";
import { listarSugestoes } from "@/services/painel";
import { exigir } from "@/services/sessao";
import { acaoSugestao } from "../acoes";

const ROTULO = {
  nova: "Nova",
  lida: "Lida",
  respondida: "Respondida",
} as const;
const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Fortaleza",
    dateStyle: "short",
    timeStyle: "short",
  });

export default async function Sugestoes({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await exigir("sugestoes");
  const p = await searchParams;
  const lista = await listarSugestoes();
  return (
    <>
      <h1>Sugestões</h1>
      {typeof p.erro === "string" && (
        <p className="aviso-erro" role="alert">
          {p.erro}
        </p>
      )}
      <p className="apoio-texto">
        {lista.filter((s) => s.status === "nova").length} novas de{" "}
        {lista.length}.
      </p>
      {lista.length === 0 && (
        <p className="cartao">Nenhuma sugestão recebida.</p>
      )}
      <ul className="painel-lista">
        {lista.map((s) => (
          <li
            key={s.id}
            className="cartao"
            data-sugestao={s.id}
            data-status={s.status}
          >
            <div className="painel-linha">
              <div>
                <b>{s.nome}</b>
                <small>{quando(s.criadoEm)}</small>
              </div>
              <span
                className={classes(
                  "status",
                  s.status === "nova" ? "aberto" : "fechado",
                )}
              >
                {ROTULO[s.status] ?? s.status}
              </span>
            </div>
            <p className="painel-texto">{s.texto}</p>
            <form action={acaoSugestao} className="painel-sugestao">
              <input type="hidden" name="id" value={s.id} />
              <div className="campo">
                <label htmlFor={`an-${s.id}`}>Anotação da equipe</label>
                <textarea
                  id={`an-${s.id}`}
                  name="resposta"
                  maxLength={600}
                  defaultValue={s.resposta ?? ""}
                />
              </div>
              <div className="painel-em-linha">
                <label className="so-leitor" htmlFor={`ss-${s.id}`}>
                  Situação
                </label>
                <select
                  id={`ss-${s.id}`}
                  name="status"
                  defaultValue={s.status === "nova" ? "lida" : s.status}
                >
                  {STATUS_SUGESTAO.map((x) => (
                    <option key={x} value={x}>
                      {ROTULO[x]}
                    </option>
                  ))}
                </select>
                <button type="submit" className="botao secundario">
                  Salvar
                </button>
              </div>
            </form>
          </li>
        ))}
      </ul>
    </>
  );
}
