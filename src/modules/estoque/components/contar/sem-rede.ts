/**
 * Liga o service worker da contagem (ver `contagens/sw.js/route.ts`).
 *
 * Fica num arquivo à parte porque é a única coisa da contagem que fala com o
 * navegador fora do React — e porque falhar aqui não pode derrubar a tela:
 * aparelho sem suporte, modo privado ou registro recusado continuam contando
 * normalmente, só não reabrem sem rede.
 */
export async function prepararUsoSemRede(): Promise<void> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return;
  }
  try {
    await navigator.serviceWorker.register("/estoque/contagens/sw.js", {
      scope: "/estoque/contagens/",
    });
    const pronto = await navigator.serviceWorker.ready;
    const enderecos = [
      location.pathname,
      ...performance
        .getEntriesByType("resource")
        .map((r) => r.name)
        .filter((n) => n.includes("/_next/static/")),
    ];
    pronto.active?.postMessage({ tipo: "guardar", enderecos });
  } catch {
    // Sem service worker, a contagem segue como antes.
  }
}
