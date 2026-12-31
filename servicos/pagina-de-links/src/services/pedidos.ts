import "server-only";
import { estadoDaLoja, relogioLocal } from "@/domain/horarios";
import type { MetricasDaLoja, PedidoEvento } from "@/domain/metricas";
import {
  anotarEtapas,
  lerRespostaDePedidos,
  medirLoja,
} from "@/domain/pedidos";
import type { ConfiguracaoDoSite } from "@/domain/types";
import { gravarDocumento, lerDocumento } from "./armazenamento";
import { carregarConfiguracao } from "./configuracao";

/**
 * Lê do Cardápio Web a situação dos pedidos (GET /api/partner/v1/orders,
 * cabeçalho X-API-KEY), a mesma consulta que o Tetteo usa. Só leitura.
 *   CARDAPIOWEB_CHAVE  chave da API da loja; sem ela, nada é consultado
 */
const PRODUCAO = "https://integracao.cardapioweb.com";
const TAMANHO_MAXIMO = 4_000_000;

function conexao() {
  const chave = process.env.CARDAPIOWEB_CHAVE ?? "";
  if (!chave) return null;
  // Outro endereço só na própria máquina (testes): a chave não vai para mais lugar nenhum.
  const outro = process.env.CARDAPIOWEB_URL ?? "";
  const url = /^http:\/\/127\.0\.0\.1:\d+$/.test(outro) ? outro : PRODUCAO;
  return { chave, url };
}
export const cardapioWebLigado = () => conexao() !== null;

/** Só nos testes automatizados: consulta mais rápida e sem pausa depois de erro. */
const intervaloDeTeste = () => {
  const n = Number(process.env.CARDAPIOWEB_INTERVALO_MS);
  return process.env.RELOGIO_DE_TESTE === "1" && n >= 500 ? n : 0;
};

type Estado = {
  pedidos: PedidoEvento[] | null;
  lidoEm: number;
  esperarAte: number;
  erro: string;
};
// globalThis: a página e o agendador podem estar em pacotes diferentes do servidor
const g = globalThis as typeof globalThis & {
  __pedidos?: Estado;
  __pedidosLigado?: boolean;
};
const estado = () =>
  (g.__pedidos ??= { pedidos: null, lidoEm: 0, esperarAte: 0, erro: "" });

const guardados = async () =>
  (estado().pedidos ??= (await lerDocumento<PedidoEvento[]>("pedidos")) ?? []);

async function consultar(agora: Date): Promise<void> {
  const c = conexao();
  const e = estado();
  if (!c || agora.getTime() < e.esperarAte) return;
  // Primeira leitura, ou depois de muito tempo sem conseguir ler: a janela padrão
  // da API (8 h), porque updated_since só aceita as últimas 24 h. Senão, com folga.
  const recente = e.lidoEm > 0 && agora.getTime() - e.lidoEm < 20 * 3_600_000;
  const desde = recente
    ? `?updated_since=${encodeURIComponent(new Date(e.lidoEm - 15 * 60_000).toISOString())}`
    : "";
  try {
    const r = await fetch(`${c.url}/api/partner/v1/orders${desde}`, {
      headers: { Accept: "application/json", "X-API-KEY": c.chave },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) {
      e.erro =
        r.status === 401 || r.status === 403
          ? "O Cardápio Web recusou a chave."
          : r.status === 429
            ? "O Cardápio Web pediu para esperar."
            : `O Cardápio Web respondeu com erro ${r.status}.`;
      // limite atingido ou chave recusada: insistir só piora
      if (!intervaloDeTeste())
        e.esperarAte =
          agora.getTime() +
          (r.status === 429 ? 2 : r.status < 500 ? 5 : 0) * 60_000;
      return;
    }
    const texto = await r.text();
    if (texto.length > TAMANHO_MAXIMO) throw new Error("grande demais");
    e.pedidos = anotarEtapas(
      await guardados(),
      lerRespostaDePedidos(JSON.parse(texto)),
      agora,
    );
    e.lidoEm = agora.getTime();
    e.erro = "";
    await gravarDocumento("pedidos", e.pedidos);
  } catch {
    e.erro = "Não foi possível ler os pedidos do Cardápio Web.";
  }
}

const lojaMedida = (cfg: ConfiguracaoDoSite) =>
  cfg.lojas.find((l) => l.id === cfg.metricas.lojaId) ?? cfg.lojas[0];

/** Sem leitura recente não há número: melhor nada do que tempo velho. */
const VALIDADE_MS = 3 * 60_000;

export async function metricasMedidas(
  cfg: ConfiguracaoDoSite,
  o: { baixaNaEntrega?: boolean } = {},
): Promise<Record<string, MetricasDaLoja>> {
  const loja = lojaMedida(cfg);
  if (!loja || !cardapioWebLigado()) return {};
  const agora = new Date();
  const m: MetricasDaLoja =
    agora.getTime() - estado().lidoEm > VALIDADE_MS
      ? { mostrar: false, motivo: "dados_atrasados" }
      : medirLoja(await guardados(), agora, {
          minutoDoDia: relogioLocal(agora, loja.fusoHorario).minuto,
          baixaNaEntrega:
            o.baixaNaEntrega ?? cfg.metricas.baixaNaEntrega === true,
        });
  return { [loja.chaveMetricas ?? loja.id]: m };
}

/** Para o painel: a loja vê o que está sendo medido mesmo antes de publicar. */
export async function situacaoDaMedicao(cfg: ConfiguracaoDoSite) {
  const e = estado();
  return {
    ligado: cardapioWebLigado(),
    erro: e.erro,
    lidoEm: e.lidoEm ? new Date(e.lidoEm).toISOString() : null,
    medida: Object.values(
      await metricasMedidas(cfg, { baixaNaEntrega: true }),
    )[0],
  };
}

/** Consulta de 30 em 30 s com a loja aberta e de 5 em 5 min com ela fechada. */
export function iniciarLeituraDePedidos(): void {
  if (g.__pedidosLigado || !cardapioWebLigado()) return;
  g.__pedidosLigado = true;
  const teste = intervaloDeTeste();
  const rodada = async () => {
    let espera = 5 * 60_000;
    try {
      const agora = new Date();
      await consultar(agora);
      const cfg = await carregarConfiguracao();
      const loja = lojaMedida(cfg);
      if (loja && estadoDaLoja(loja, agora, cfg.diasFechados).aberto)
        espera = 30_000;
    } catch {
      /* a próxima rodada tenta de novo */
    }
    setTimeout(rodada, teste || espera).unref();
  };
  void rodada();
}
