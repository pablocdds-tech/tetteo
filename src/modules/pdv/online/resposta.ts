export type RespostaOnline<T> =
  { valor: T; erro?: undefined } | { erro: string; valor?: undefined };
