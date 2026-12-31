import { redirect } from "next/navigation";
import { exigir } from "@/services/sessao";

export default async function Inicio() {
  const s = await exigir();
  redirect(`/painel/${s.papeis[0]}`);
}
