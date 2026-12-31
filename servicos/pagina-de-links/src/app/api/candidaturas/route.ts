import { randomUUID } from "node:crypto";
import {
  LIMITES_CANDIDATURA,
  tipoDoCurriculo,
  validarCandidatura,
  type DadosDaCandidatura,
} from "@/domain/candidaturas";
import { soDigitos } from "@/domain/reservas";
import {
  acrescentar,
  comTrava,
  dentroDoLimite,
  guardarArquivo,
  quemPediu,
} from "@/services/armazenamento";
import { carregarConfiguracao } from "@/services/configuracao";

/**
 * Recebe a candidatura. Não existe rota pública de leitura: os registros e os
 * currículos ficam em pasta privada do servidor (DATA_DIR).
 */
export async function POST(req: Request) {
  const cfg = await carregarConfiguracao();
  if (!cfg.vagas?.ativa)
    return Response.json(
      { mensagem: "As candidaturas estão fechadas no momento." },
      { status: 404 },
    );
  const tamanho = Number(req.headers.get("content-length") ?? 0);
  if (tamanho > LIMITES_CANDIDATURA.arquivoBytes + 64 * 1024)
    return Response.json(
      { mensagem: "O currículo passa de 5 MB.", campo: "curriculo" },
      { status: 413 },
    );
  let f: FormData;
  try {
    f = await req.formData();
  } catch {
    return Response.json({ mensagem: "Pedido inválido." }, { status: 400 });
  }
  if (f.get("site")) return Response.json({ ok: true }); // campo-isca: finge sucesso e não grava
  const texto = (k: string) => String(f.get(k) ?? "").trim();
  const simNao = (k: string) =>
    f.get(k) === "sim" ? true : f.get(k) === "nao" ? false : undefined;
  const dados: DadosDaCandidatura = {
    nome: texto("nome"),
    telefone: texto("telefone"),
    email: texto("email") || undefined,
    bairro: texto("bairro") || undefined,
    cargos: f.getAll("cargos").map(String),
    turnos: f.getAll("turnos").map(String),
    lojaId: cfg.lojas.some((l) => l.id === texto("lojaId"))
      ? texto("lojaId")
      : undefined,
    fimDeSemana: simNao("fimDeSemana"),
    transporte: simNao("transporte"),
    experiencia: texto("experiencia") || undefined,
    motivo: texto("motivo") || undefined,
    consentimento: f.get("consentimento") === "sim",
  };
  const erro = validarCandidatura(dados, cfg.vagas.cargos, cfg.vagas.turnos);
  if (erro) return Response.json(erro, { status: 422 });

  const id = randomUUID();
  let curriculo: string | undefined;
  const arq = f.get("curriculo");
  if (arq instanceof File && arq.size > 0) {
    if (arq.size > LIMITES_CANDIDATURA.arquivoBytes)
      return Response.json(
        { mensagem: "O currículo passa de 5 MB.", campo: "curriculo" },
        { status: 413 },
      );
    const bytes = new Uint8Array(await arq.arrayBuffer());
    const tipo = tipoDoCurriculo(bytes);
    if (!tipo)
      return Response.json(
        { mensagem: "Envie o currículo em PDF ou Word.", campo: "curriculo" },
        { status: 422 },
      );
    if (!dentroDoLimite(`cand:${quemPediu(req)}`, 3, 60 * 60_000))
      return Response.json(
        {
          mensagem:
            "Recebemos várias candidaturas suas. Tente de novo mais tarde.",
        },
        { status: 429 },
      );
    // O nome guardado é nosso; o nome original do arquivo não é usado em caminho nenhum.
    curriculo = await guardarArquivo("curriculos", `${id}.${tipo}`, bytes);
  } else if (!dentroDoLimite(`cand:${quemPediu(req)}`, 3, 60 * 60_000)) {
    return Response.json(
      {
        mensagem:
          "Recebemos várias candidaturas suas. Tente de novo mais tarde.",
      },
      { status: 429 },
    );
  }
  const agora = new Date().toISOString();
  const textoDoConsentimento = cfg.vagas.consentimento;
  await comTrava("candidaturas", () =>
    acrescentar("candidaturas", {
      id,
      criadoEm: agora,
      ...dados,
      telefone: soDigitos(dados.telefone),
      curriculo,
      consentimento: { aceitoEm: agora, texto: textoDoConsentimento },
      status: "nova",
    }),
  );
  return Response.json({ ok: true }, { status: 201 });
}
