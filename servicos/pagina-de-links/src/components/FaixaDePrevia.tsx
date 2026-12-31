import type { Tema } from "@/domain/types";

/**
 * Aviso no topo das páginas abertas em prévia, e as cores do rascunho.
 * Só é montado para quem está logado no painel com o papel de conteúdo.
 */
export function FaixaDePrevia({ tema }: { tema: Tema }) {
  // As cores já passaram pela validação (#rrggbb); o filtro abaixo é só uma segunda tranca.
  const cor = (v: string | undefined) =>
    v && /^#[0-9a-f]{6}$/i.test(v) ? v : null;
  const regras = [
    ["--cor-fundo-cartao-base", cor(tema.fundo)],
    ["--cor-fundo", cor(tema.fundoEscuro)],
    ["--cor-destaque", cor(tema.destaque)],
    ["--cor-destaque-escuro", cor(tema.destaqueEscuro)],
  ]
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}:${v} !important`)
    .join(";");
  return (
    <>
      <style>{`html{${regras}}html,body{background:${cor(tema.fundoEscuro) ?? "inherit"} !important}`}</style>
      <aside className="previa-faixa" role="status" data-teste="previa">
        <span>Prévia do rascunho. Ainda não está no ar.</span>
        <a href="/links?previa=1">Links</a>
        <a href="/reservas?previa=1">Reservas</a>
        <a href="/trabalhe?previa=1">Trabalhe</a>
        <a href="/painel/conteudo">Voltar ao painel</a>
      </aside>
    </>
  );
}
