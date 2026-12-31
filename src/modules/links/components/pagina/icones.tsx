/** Ícones próprios, de traço, na grade de 24. */
import type { ReactNode } from "react";

const traco = (filhos: ReactNode, largura = 2) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={largura}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {filhos}
  </svg>
);

export const IconeSacola = () =>
  traco(
    <>
      <path d="M5 9h14l-1.2 10.5H6.2L5 9z" />
      <path d="M8.5 9V7.5a3.5 3.5 0 017 0V9" />
    </>,
  );
export const IconeMapa = () =>
  traco(
    <>
      <path d="M12 21.5s6.5-6.6 6.5-11.4a6.5 6.5 0 10-13 0c0 4.8 6.5 11.4 6.5 11.4z" />
      <circle cx="12" cy="10" r="2.4" />
    </>,
  );
export const IconeConversa = () =>
  traco(
    <>
      <path d="M3.5 20.500l1.5-4.400A8.3 8.3 0 1112 20.300a8.2 8.2 0 01-4.1-1.100L3.5 20.500z" />
      <path d="M9 10.500h6M9 13.500h3.5" />
    </>,
  );
export const IconePessoa = () =>
  traco(
    <>
      <circle cx="12" cy="8" r="3.6" />
      <path d="M5 20.500c.500-3.7 3.3-5.8 7-5.800s6.5 2.1 7 5.8" />
    </>,
  );
export const IconeMesa = () =>
  traco(
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4M9.3 15l2 2 3.5-3.8" />
    </>,
  );
export const IconeIdeia = () =>
  traco(
    <>
      <path d="M9.5 18h5M10.5 21h3" />
      <path d="M12 3a6 6 0 00-3.7 10.700c.800.7 1.2 1.4 1.2 2.300h5c0-.900.4-1.6 1.2-2.300A6 6 0 0012 3z" />
    </>,
  );
export const IconeFone = () =>
  traco(
    <>
      <path d="M4.5 14v-2.500a7.5 7.5 0 0115 0V14" />
      <rect x="3" y="13" width="4" height="6" rx="1.5" />
      <rect x="17" y="13" width="4" height="6" rx="1.5" />
      <path d="M19 19c0 1.5-1.5 2.5-4 2.500h-2" />
    </>,
  );
export const IconeInstagram = () =>
  traco(
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="3.8" />
      <circle cx="17" cy="7" r=".6" fill="currentColor" />
    </>,
  );
export const IconeSeta = ({ className = "seta" }: { className?: string }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2.2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M6 9l6 6 6-6" />
  </svg>
);
export const IconeEsquerda = () => traco(<path d="M14.5 6l-6 6 6 6" />, 2.4);
export const IconeDireita = () => traco(<path d="M9.5 6l6 6-6 6" />, 2.4);
export const IconeEstrela = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2.600l2.9 6 6.5.900-4.7 4.6 1.1 6.500L12 17.500l-5.8 3.1 1.1-6.500L2.6 9.500l6.5-.900L12 2.600z" />
  </svg>
);

/** Mascote provisório, de identidade própria: um pizzaiolo de bigode. Trocar pelo definitivo no tema. */
export const DesenhoDoMascote = () => (
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="36" r="19" fill="#ffe3c4" />
    <path
      d="M17 24c-5-2-6-10 1-12 1-6 9-8 14-4 5-4 13-2 14 4 7 2 6 10 1 12l-1 6H18l-1-6z"
      fill="#fff"
      stroke="#2b1500"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
    <path d="M18 27h28" stroke="#2b1500" strokeWidth="1.6" />
    <circle cx="25.5" cy="35" r="2.2" fill="#2b1500" />
    <circle cx="38.5" cy="35" r="2.2" fill="#2b1500" />
    <circle cx="21" cy="41" r="2.6" fill="#f5a08a" opacity=".7" />
    <circle cx="43" cy="41" r="2.6" fill="#f5a08a" opacity=".7" />
    <path
      d="M32 41c-3-3-9-2-11 1 3 2 8 2 11-1zM32 41c3-3 9-2 11 1-3 2-8 2-11-1z"
      fill="#2b1500"
    />
    <path
      className="boca"
      d="M28 45.500c1.2 2.6 6.8 2.6 8 0z"
      fill="#c0392b"
      stroke="#2b1500"
      strokeWidth="1.2"
      strokeLinejoin="round"
    />
  </svg>
);

export const IconeCardapio = () =>
  traco(
    <>
      <path d="M12 6.5C10 4.8 7.300 4.300 4 4.500v13.500c3.300-.200 6 .300 8 2 2-1.700 4.700-2.200 8-2V4.500c-3.300-.200-6 .300-8 2z" />
      <path d="M12 6.500V20" />
    </>,
  );
export const IconeElo = () =>
  traco(
    <>
      <path d="M10 14a4 4 0 006 .400l2.800-2.800a4 4 0 00-5.700-5.700L12 7" />
      <path d="M14 10a4 4 0 00-6-.400l-2.800 2.800a4 4 0 005.700 5.700L12 17" />
    </>,
  );
