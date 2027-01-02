import { Etiqueta } from "@/design-system/etiqueta";

import type { Nivel } from "../../schemas/niveis";

export const ROTULO_DO_NIVEL: Record<Nivel, string> = {
  CRITICO: "Crítico",
  BAIXO: "Baixo",
  EXCESSO: "Em excesso",
  ADEQUADO: "Adequado",
  SEM_REGRA: "Sem mínimo",
  SEM_SALDO: "Nunca contado",
};

const TOM = {
  CRITICO: "ruim",
  BAIXO: "aviso",
  EXCESSO: "info",
  ADEQUADO: "ok",
  SEM_REGRA: "neutro",
  SEM_SALDO: "neutro",
} as const;

export function EtiquetaDeNivel({ nivel }: { nivel: Nivel }) {
  return <Etiqueta tom={TOM[nivel]}>{ROTULO_DO_NIVEL[nivel]}</Etiqueta>;
}
