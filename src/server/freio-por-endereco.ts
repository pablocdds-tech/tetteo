/**
 * FREIO DAS PÁGINAS PÚBLICAS — por endereço de rede, na memória do servidor.
 *
 * Segura o robô que martela a página e o formulário enviado em laço. Fica na
 * memória de cada cópia do servidor: com duas cópias, o limite efetivo dobra.
 */
export function criarFreio<T extends string>(
  regras: Record<T, { maximo: number; janelaMs: number }>,
) {
  const vistos = new Map<string, number[]>();
  const janelaMaior = Math.max(
    ...Object.values<{ janelaMs: number }>(regras).map((r) => r.janelaMs),
  );
  return (tipo: T, h: Pick<Headers, "get">, agora = Date.now()): boolean => {
    const ip =
      h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      h.get("x-real-ip")?.trim() ||
      "desconhecido";
    const { maximo, janelaMs } = regras[tipo];
    const chave = `${tipo}:${ip}`;
    const recentes = (vistos.get(chave) ?? []).filter(
      (t) => agora - t < janelaMs,
    );
    recentes.push(agora);
    // Basta saber que passou: a lista não cresce com a insistência.
    vistos.set(chave, recentes.slice(-(maximo + 1)));
    if (vistos.size > 10_000)
      for (const [k, v] of vistos)
        if (v.every((t) => agora - t >= janelaMaior)) vistos.delete(k);
    return recentes.length > maximo;
  };
}
