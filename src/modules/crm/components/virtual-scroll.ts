/** Até esta distância do fim, em px, a pessoa ainda está lendo a última. */
const NEAR_BOTTOM = 80;

export type ScrollPosition = {
  conversationId: string;
  nearBottom: boolean;
  /** Tamanho da área de mensagens quando a rolagem foi lida. */
  width: number;
  height: number;
};

type Pane = Pick<
  HTMLElement,
  "clientWidth" | "clientHeight" | "scrollHeight" | "scrollTop"
>;

/**
 * Quando a área muda de tamanho o texto quebra de outro jeito, o navegador
 * ajusta a rolagem sozinho e avisa da rolagem antes do tamanho. Isso não é a
 * pessoa subindo a conversa: enquanto o tamanho novo não for lido, nada muda.
 */
export const afterScroll = (
  position: ScrollPosition,
  pane: Pane,
): ScrollPosition =>
  pane.clientWidth !== position.width || pane.clientHeight !== position.height
    ? position
    : {
        ...position,
        nearBottom:
          pane.scrollHeight - pane.scrollTop - pane.clientHeight < NEAR_BOTTOM,
      };

export const afterResize = (
  position: ScrollPosition,
  pane: Pane,
): ScrollPosition => ({
  ...position,
  width: pane.clientWidth,
  height: pane.clientHeight,
});
