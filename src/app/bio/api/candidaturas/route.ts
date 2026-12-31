import { LIMITES_CANDIDATURA } from "@/modules/links/pagina/candidaturas";
import {
  CandidaturaRecusada,
  receberCandidatura,
} from "@/modules/links/services/candidaturas";
import { paginaNoAr } from "@/modules/links/services/publico";
import { falhou, mesmaOrigem, passouDoLimite, responder } from "../../entrada";

/** POST /api/candidaturas — aberta. Não existe leitura pública do que entra aqui. */
const MAXIMO = LIMITES_CANDIDATURA.arquivoBytes + 64 * 1024;

export async function POST(request: Request) {
  if (!mesmaOrigem(request))
    return responder(403, { mensagem: "Pedido inválido." });
  const tamanho = Number(request.headers.get("content-length"));
  // Sem tamanho declarado não dá para saber antes de ler: o navegador declara.
  if (!tamanho) return responder(411, { mensagem: "Pedido inválido." });
  if (tamanho > MAXIMO)
    return responder(413, {
      mensagem: "O currículo passa de 5 MB.",
      campo: "curriculo",
    });
  if (passouDoLimite("candidatar", request.headers))
    return responder(429, {
      mensagem: "Recebemos várias candidaturas daí. Tente de novo mais tarde.",
    });
  let f: FormData;
  try {
    f = await request.formData();
  } catch {
    return responder(400, { mensagem: "Pedido inválido." });
  }
  // Campo-isca preenchido: é robô. Responde como se tivesse dado certo.
  if (f.get("site")) return responder(201, { ok: true });
  const texto = (k: string) => {
    const v = f.get(k);
    return typeof v === "string" ? v.trim() : "";
  };
  const lista = (k: string) =>
    f.getAll(k).filter((v): v is string => typeof v === "string");
  const simNao = (k: string) =>
    f.get(k) === "sim" ? true : f.get(k) === "nao" ? false : undefined;
  const cv = f.get("curriculo");
  try {
    const pagina = await paginaNoAr();
    if (!pagina)
      return responder(404, { mensagem: "A página está fora do ar." });
    await receberCandidatura(
      pagina,
      {
        nome: texto("nome"),
        telefone: texto("telefone"),
        email: texto("email") || undefined,
        bairro: texto("bairro") || undefined,
        cargos: lista("cargos"),
        turnos: lista("turnos"),
        lojaId: texto("lojaId") || undefined,
        fimDeSemana: simNao("fimDeSemana"),
        transporte: simNao("transporte"),
        experiencia: texto("experiencia") || undefined,
        motivo: texto("motivo") || undefined,
        consentimento: f.get("consentimento") === "sim",
      },
      cv instanceof File && cv.size
        ? new Uint8Array(await cv.arrayBuffer())
        : null,
    );
    return responder(201, { ok: true });
  } catch (erro) {
    if (erro instanceof CandidaturaRecusada)
      return responder(422, { mensagem: erro.message, campo: erro.campo });
    return falhou("candidaturas", erro);
  }
}
