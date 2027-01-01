import { EVENTO_EXTERNO } from "../../pagina/rastreamento";
import type { NomeDoEvento } from "../../pagina/origem";
import type { Rastreamento } from "../../pagina/types";

/**
 * Facebook e Google, só depois do "sim" do cliente. Antes disso nenhum endereço
 * deles é chamado. Os scripts são os oficiais, montados aqui para não guardar
 * código colado por ninguém.
 */
type Fila = ((...a: unknown[]) => void) & {
  callMethod?: (...a: unknown[]) => void;
  queue: unknown[];
  push: unknown;
  loaded: boolean;
  version: string;
};
declare global {
  interface Window {
    fbq?: Fila;
    _fbq?: Fila;
    dataLayer?: unknown[];
  }
}

const CHAVE = "links-medicao";
export type Escolha = "sim" | "nao" | null;
const ouvintes = new Set<() => void>();
/** Sem armazenamento (aba privada), a escolha vale enquanto a página está aberta. */
let naMemoria: Escolha = null;

export const acompanharEscolha = (f: () => void) => {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
};
export function lerEscolha(): Escolha {
  try {
    const v = localStorage.getItem(CHAVE);
    return v === "sim" || v === "nao" ? v : naMemoria;
  } catch {
    return naMemoria;
  }
}
export function escolher(v: Escolha) {
  naMemoria = v;
  try {
    if (v) localStorage.setItem(CHAVE, v);
    else localStorage.removeItem(CHAVE);
  } catch {
    /* fica só na memória */
  }
  ouvintes.forEach((f) => f());
}

/** Tirar o "sim" apaga os cookies deles e recarrega, para os scripts saírem. */
export function desistir() {
  escolher("nao");
  const partes = location.hostname.split(".");
  for (const nome of document.cookie
    .split(";")
    .map((c) => c.split("=")[0].trim()))
    if (/^(_ga|_gid|_fbp|_fbc)/.test(nome))
      for (let i = 0; i < partes.length; i++)
        for (const dominio of ["", `;domain=.${partes.slice(i).join(".")}`])
          document.cookie = `${nome}=;max-age=0;path=/${dominio}`;
  location.reload();
}

function carregar(src: string) {
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}
function google(...a: unknown[]) {
  window.dataLayer!.push(
    // O gtag só entende o objeto `arguments`, não uma lista comum.
    (function () {
      // eslint-disable-next-line prefer-rest-params
      return arguments;
    })(...(a as [])),
  );
}

let ligado: Rastreamento | null = null;
export function ligar(r: Rastreamento) {
  if (ligado) return;
  ligado = r;
  if (r.pixel) {
    const fbq = function (...a: unknown[]) {
      if (fbq.callMethod) fbq.callMethod(...a);
      else fbq.queue.push(a);
    } as Fila;
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = "2.0";
    fbq.queue = [];
    window.fbq = window._fbq = fbq;
    // Sem a coleta automática: ela leria botões e campos da página por conta própria.
    fbq("set", "autoConfig", false, r.pixel);
    fbq("init", r.pixel);
    fbq("track", "PageView");
    carregar("https://connect.facebook.net/pt_BR/fbevents.js");
  }
  if (r.ga4 || r.gtm) window.dataLayer ??= [];
  if (r.ga4) {
    google("js", new Date());
    google("config", r.ga4);
    carregar(`https://www.googletagmanager.com/gtag/js?id=${r.ga4}`);
  }
  if (r.gtm) {
    window.dataLayer!.push({ "gtm.start": Date.now(), event: "gtm.js" });
    carregar(`https://www.googletagmanager.com/gtm.js?id=${r.gtm}`);
  }
}

export function medir(evento: NomeDoEvento) {
  const e = EVENTO_EXTERNO[evento];
  if (!ligado || !e) return;
  try {
    if (ligado.pixel)
      window.fbq?.(e.proprio ? "trackCustom" : "track", e.pixel);
    if (ligado.ga4) google("event", e.google);
    if (ligado.gtm) window.dataLayer?.push({ event: `links_${e.google}` });
  } catch {
    /* medir nunca pode quebrar a página */
  }
}
