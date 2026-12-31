import { ROTULO_CANDIDATURA, STATUS_CANDIDATURA } from "@/domain/painel";
import { linkWhatsapp } from "@/domain/url";
import { carregarConfiguracao } from "@/services/configuracao";
import { listarCandidaturas, registrarAcesso } from "@/services/painel";
import { exigir } from "@/services/sessao";
import { acaoCandidatura, acaoExcluirCandidatura } from "../acoes";

const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Fortaleza",
    dateStyle: "short",
    timeStyle: "short",
  });
const simNao = (v?: boolean) =>
  v == null ? "não informou" : v ? "sim" : "não";

export default async function Candidaturas({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const quem = await exigir("candidaturas");
  const p = await searchParams;
  const cfg = await carregarConfiguracao();
  const filtro =
    typeof p.status === "string" &&
    (STATUS_CANDIDATURA as readonly string[]).includes(p.status)
      ? p.status
      : "";
  const todas = await listarCandidaturas();
  const lista = filtro ? todas.filter((c) => c.status === filtro) : todas;
  await registrarAcesso(quem, "candidaturas");
  const volta = `/painel/candidaturas${filtro ? `?status=${filtro}` : ""}`;

  return (
    <>
      <h1>Candidaturas</h1>
      {typeof p.erro === "string" && (
        <p className="aviso-erro" role="alert">
          {p.erro}
        </p>
      )}
      <nav className="painel-abas" aria-label="Filtrar por situação">
        <a
          href="/painel/candidaturas"
          aria-current={filtro ? undefined : "page"}
        >
          Todas ({todas.length})
        </a>
        {STATUS_CANDIDATURA.map((s) => (
          <a
            key={s}
            href={`/painel/candidaturas?status=${s}`}
            aria-current={filtro === s ? "page" : undefined}
          >
            {ROTULO_CANDIDATURA[s]} (
            {todas.filter((c) => c.status === s).length})
          </a>
        ))}
      </nav>
      {lista.length === 0 && (
        <p className="cartao">Nenhuma candidatura aqui.</p>
      )}
      <ul className="painel-lista">
        {lista.map((c) => (
          <li
            key={c.id}
            className="cartao"
            data-candidatura={c.id}
            data-status={c.status}
          >
            <div className="painel-linha">
              <div>
                <b>{c.nome}</b>
                <small>
                  {c.cargos.join(", ")} · {c.turnos.join(", ")}
                  {c.lojaId
                    ? ` · ${cfg.lojas.find((l) => l.id === c.lojaId)?.nome ?? c.lojaId}`
                    : ""}{" "}
                  · {quando(c.criadoEm)}
                </small>
              </div>
              <span className="status fechado">
                {ROTULO_CANDIDATURA[c.status] ?? c.status}
              </span>
            </div>
            <dl className="resumo">
              <div>
                <dt>WhatsApp</dt>
                <dd>
                  <a
                    href={linkWhatsapp(c.telefone)}
                    target="_blank"
                    rel="noopener"
                  >
                    {c.telefone}
                  </a>
                </dd>
              </div>
              {c.email && (
                <div>
                  <dt>E-mail</dt>
                  <dd>{c.email}</dd>
                </div>
              )}
              {c.bairro && (
                <div>
                  <dt>Bairro</dt>
                  <dd>{c.bairro}</dd>
                </div>
              )}
              <div>
                <dt>Fins de semana</dt>
                <dd>{simNao(c.fimDeSemana)}</dd>
              </div>
              <div>
                <dt>Transporte próprio</dt>
                <dd>{simNao(c.transporte)}</dd>
              </div>
            </dl>
            {c.experiencia && (
              <p className="painel-texto">
                <b>Experiência:</b> {c.experiencia}
              </p>
            )}
            {c.motivo && (
              <p className="painel-texto">
                <b>Por que quer trabalhar aqui:</b> {c.motivo}
              </p>
            )}
            <p className="apoio-texto">
              Autorizou o uso dos dados em {quando(c.consentimento.aceitoEm)}.
            </p>
            <div className="painel-acoes">
              <form action={acaoCandidatura} className="painel-em-linha">
                <input type="hidden" name="id" value={c.id} />
                <input type="hidden" name="volta" value={volta} />
                <label className="so-leitor" htmlFor={`st-${c.id}`}>
                  Situação de {c.nome}
                </label>
                <select id={`st-${c.id}`} name="status" defaultValue={c.status}>
                  {STATUS_CANDIDATURA.map((s) => (
                    <option key={s} value={s}>
                      {ROTULO_CANDIDATURA[s]}
                    </option>
                  ))}
                </select>
                <button type="submit" className="botao secundario">
                  Salvar
                </button>
              </form>
              {c.curriculo && (
                <a
                  className="botao secundario"
                  href={`/painel/curriculo/${c.id}`}
                >
                  Baixar currículo
                </a>
              )}
            </div>
            <details>
              <summary>Excluir candidatura</summary>
              <form action={acaoExcluirCandidatura} className="painel-excluir">
                <input type="hidden" name="id" value={c.id} />
                <input type="hidden" name="volta" value={volta} />
                <label className="marcar">
                  <input type="checkbox" name="confirmo" value="sim" />
                  Apagar de vez os dados e o currículo de {c.nome}. Não dá para
                  desfazer.
                </label>
                <button type="submit" className="botao secundario">
                  Excluir
                </button>
              </form>
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}
