import { relogioLocal } from "./horarios";
import type { BotaoLivre, ConfiguracaoDoSite, Destaque } from "./types";
import { linkWhatsapp, urlSegura } from "./url";

/** "39,90", "R$ 1.234,56" ou "39" viram centavos. O que não dá para ler vira NaN. */
export function lerPreco(v: string): number {
  const s = v.replace(/^\s*R\$\s*/i, "").trim();
  const m = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(s);
  if (!m) return NaN;
  return (
    Number(m[1].replace(/\./g, "")) * 100 + Number((m[2] ?? "").padEnd(2, "0"))
  );
}
export const escreverPreco = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/** O expediente que passa da meia-noite ainda é o mesmo dia: a virada é às 5h. */
export function destaquesDeHoje(
  cfg: ConfiguracaoDoSite,
  agora: Date,
): (Destaque & { destino: string })[] {
  const { data, dia } = relogioLocal(
    new Date(agora.getTime() - 5 * 3_600_000),
    cfg.lojas[0]?.fusoHorario ?? "America/Fortaleza",
  );
  const pedido = urlSegura(cfg.lojas[0]?.canais.pedido?.url);
  return (cfg.vitrine?.itens ?? [])
    .filter(
      (d) =>
        !d.oculto &&
        (!d.dias.length || d.dias.includes(dia)) &&
        (!d.ate || d.ate >= data) &&
        urlSegura(d.foto, true),
    )
    .map((d) => ({ ...d, destino: urlSegura(d.link, true) || pedido }));
}

/** "Nome | endereço" por linha. No lugar do endereço vale um telefone, que vira WhatsApp. */
export function lerOpcoes(v: string, titulo: string): BotaoLivre["opcoes"] {
  return v
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const corte = l.lastIndexOf("|");
      const nome = corte < 0 ? titulo : l.slice(0, corte).trim();
      const alvo = l.slice(corte + 1).trim();
      const telefone = /^[\d\s()+-]+$/.test(alvo) ? linkWhatsapp(alvo) : "";
      return { nome, link: telefone || alvo };
    });
}
export const escreverOpcoes = (l: BotaoLivre["opcoes"] = []) =>
  l.map((o) => `${o.nome} | ${o.link}`).join("\n");
