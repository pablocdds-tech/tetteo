import type { Viewport } from "next";
import type { ReactNode } from "react";
import styles from "@/modules/pdv/components/online/cardapio-online.module.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#b02424",
};

/** Sem casca, menu ou nome do sistema: aqui quem aparece é a pizzaria. */
export default function LayoutDoCliente({ children }: { children: ReactNode }) {
  return <div className={styles.pagina}>{children}</div>;
}
