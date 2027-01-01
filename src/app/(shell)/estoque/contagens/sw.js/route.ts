/**
 * O SERVICE WORKER DA CONTAGEM.
 *
 * A câmara fria não tem sinal. A fila de escritas já mora no aparelho
 * (`components/contar/fila.ts`); o que faltava era a PÁGINA reabrir sem rede —
 * quem fechasse o navegador no meio da contagem ficava olhando para o
 * dinossauro até voltar ao salão.
 *
 * O alcance é só `/estoque/contagens/`: o arquivo é servido daqui de propósito,
 * porque o alcance de um service worker é a pasta de onde ele vem. Nenhuma
 * outra tela do Tetteo passa por ele.
 *
 * Regras:
 *  - rede primeiro, sempre; a cópia só responde quando a rede falha;
 *  - só GET e só do próprio endereço; escrita nunca é guardada nem repetida
 *    aqui (isso é trabalho da fila, que tem chave de idempotência);
 *  - resposta que foi redirecionada (sessão vencida → login) não é guardada;
 *  - cópia com mais de 24 horas não é servida: folha velha não é folha.
 */

const CODIGO = `
const COPIA = "tetteo-contagem-v1";
const VALIDADE_MS = 24 * 60 * 60 * 1000;
const CARIMBO = "x-guardado-em";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    (async () => {
      for (const nome of await caches.keys()) {
        if (nome.startsWith("tetteo-contagem-") && nome !== COPIA) await caches.delete(nome);
      }
      await self.clients.claim();
    })(),
  );
});

async function guardar(pedido, resposta) {
  if (!resposta || resposta.status !== 200 || resposta.redirected || resposta.type !== "basic") return;
  const corpo = await resposta.clone().blob();
  const cabecalhos = new Headers(resposta.headers);
  cabecalhos.set(CARIMBO, String(Date.now()));
  const copia = await caches.open(COPIA);
  await copia.put(pedido, new Response(corpo, { status: 200, headers: cabecalhos }));
}

async function daCopia(pedido) {
  const copia = await caches.open(COPIA);
  const achada = await copia.match(pedido, { ignoreVary: true });
  if (!achada) return null;
  const quando = Number(achada.headers.get(CARIMBO) || 0);
  if (Date.now() - quando > VALIDADE_MS) {
    await copia.delete(pedido);
    return null;
  }
  return achada;
}

function interessa(url, pedido) {
  if (url.origin !== self.location.origin) return false;
  if (url.pathname.endsWith("/sw.js")) return false;
  if (url.pathname.startsWith("/_next/static/")) return true;
  // A folha em si: só a navegação de documento, nunca as chamadas internas.
  return pedido.mode === "navigate" && /^\\/estoque\\/contagens\\/(?!nova$|rotinas$)[^/]+$/.test(url.pathname);
}

self.addEventListener("fetch", (evento) => {
  const pedido = evento.request;
  if (pedido.method !== "GET") return;
  const url = new URL(pedido.url);
  if (!interessa(url, pedido)) return;
  evento.respondWith(
    (async () => {
      try {
        const resposta = await fetch(pedido);
        evento.waitUntil(guardar(pedido, resposta.clone()).catch(() => {}));
        return resposta;
      } catch (falha) {
        const achada = await daCopia(pedido);
        if (achada) return achada;
        throw falha;
      }
    })(),
  );
});

// A primeira visita acontece ANTES de o service worker assumir a página. A
// tela avisa o que já carregou, para a cópia existir desde a primeira vez.
self.addEventListener("message", (evento) => {
  const dados = evento.data;
  if (!dados || dados.tipo !== "guardar" || !Array.isArray(dados.enderecos)) return;
  evento.waitUntil(
    (async () => {
      for (const endereco of dados.enderecos.slice(0, 200)) {
        try {
          const url = new URL(endereco, self.location.origin);
          const ehFolha = /^\\/estoque\\/contagens\\/(?!nova$|rotinas$)[^/]+$/.test(url.pathname);
          if (url.origin !== self.location.origin) continue;
          if (!ehFolha && !url.pathname.startsWith("/_next/static/")) continue;
          const pedido = new Request(url.toString(), { credentials: "same-origin" });
          await guardar(pedido, await fetch(pedido));
        } catch {}
      }
    })(),
  );
});
`;

export function GET() {
  return new Response(CODIGO, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      // O navegador confere se o arquivo mudou a cada visita.
      "Cache-Control": "no-cache",
    },
  });
}
