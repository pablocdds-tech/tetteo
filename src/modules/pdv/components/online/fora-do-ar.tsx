import styles from "./cardapio-online.module.css";
import { PizzaMontada } from "./pizza-montada";

export function ForaDoAr({
  titulo = "O cardápio volta já",
  texto = "Estamos arrumando algumas coisas por aqui. Tente de novo daqui a pouco.",
}: {
  titulo?: string;
  texto?: string;
}) {
  return (
    <main className={styles.foraDoAr}>
      <div style={{ width: "9rem" }}>
        <PizzaMontada sabores={[]} />
      </div>
      <h1>{titulo}</h1>
      <p>{texto}</p>
      {/* Navegação inteira: a página precisa ser consultada de novo. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a className={styles.botao} href="/">
        Ver o cardápio
      </a>
    </main>
  );
}
