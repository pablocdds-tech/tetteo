import type { VisaoDasMetricas } from "../../pagina/metricas";

export function FaixaAoVivo({ visao }: { visao: VisaoDasMetricas }) {
  if (!visao.faixa) return null;
  return (
    <span className="vivo-faixa" data-teste="vivo-faixa">
      <i className="vivo-ponto" aria-hidden="true" />
      <span>
        {visao.faixa}
        {visao.faixaValor && (
          <>
            {" "}
            <b>{visao.faixaValor}</b>
          </>
        )}
      </span>
    </span>
  );
}

export function QuadroAoVivo({ visao }: { visao: VisaoDasMetricas }) {
  const q = visao.quadro;
  if (!q) return null;
  return (
    <div className="vivo-quadro" data-teste="vivo-quadro">
      <div className="vivo-tit">
        <span>
          <i className="vivo-ponto" aria-hidden="true" />
          {q.titulo}
        </span>
        <small>{q.legenda}</small>
      </div>
      <div className="vivo-grade">
        {q.colunas.map((c) => (
          <div key={c.rotulo} className={c.destaque ? "casa" : undefined}>
            <small>{c.rotulo}</small>
            <b>{c.valor}</b>
          </div>
        ))}
      </div>
      {q.rodape && (
        <div className="vivo-rodape">
          {q.rodape.texto} <b>{q.rodape.valor}</b>
        </div>
      )}
    </div>
  );
}
