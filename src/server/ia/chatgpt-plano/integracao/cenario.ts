import { db } from "@/server/db";

/**
 * O CENÁRIO DOS TESTES COM BANCO DO DUKE — uma rede fictícia mínima: uma
 * loja, dois Diretores (têm `*`, na rede inteira) e um Caixa sem a permissão.
 *
 * `limparBanco` confere o nome do banco antes de apagar qualquer coisa, além
 * da trava de `scripts/ambiente-de-teste.ts`. (Repetido de outros cenários de
 * propósito: a camada `server` não importa de App nenhum.)
 */

export async function limparBanco(): Promise<void> {
  const [{ banco }] = await db.$queryRaw<
    { banco: string }[]
  >`SELECT current_database() AS banco`;
  if (!banco.includes("_test")) {
    throw new Error(
      `Recusado: limparBanco rodaria em "${banco}", que não é banco de teste.`,
    );
  }
  const tabelas = await db.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tabelas.length === 0) return;
  await db.$executeRawUnsafe(
    `TRUNCATE ${tabelas.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`,
  );
}

let sequencia = 0;

export async function criarCenario() {
  const marca = `${Date.now()}-${++sequencia}`;
  const org = await db.organizacao.create({
    data: { nome: "Rede Exemplo", slug: `rede-exemplo-${marca}` },
  });
  const centro = await db.unidade.create({
    data: { organizacaoId: org.id, nome: "Loja Exemplo Centro", codigo: "CEN" },
  });

  async function papel(nome: string, chaves: string[]) {
    return db.papel.create({
      data: {
        organizacaoId: org.id,
        nome,
        permissoes: { create: chaves.map((chave) => ({ chave })) },
      },
    });
  }
  async function pessoa(nome: string, papelId: string) {
    const usuario = await db.usuario.create({
      data: {
        nome,
        email: `${nome.toLowerCase()}.${marca}@exemplo.test`,
        status: "ATIVO",
      },
    });
    await db.acesso.create({
      data: {
        usuarioId: usuario.id,
        organizacaoId: org.id,
        unidadeId: null,
        papelId,
      },
    });
    return usuario;
  }

  const papelDiretor = await papel("Diretor", ["*"]);
  const diretor = await pessoa("Diretora", papelDiretor.id);
  const outroDiretor = await pessoa("Diretor2", papelDiretor.id);
  const caixa = await pessoa(
    "Caixa",
    (await papel("Caixa", ["financeiro.ver"])).id,
  );
  return { org, centro, diretor, outroDiretor, caixa };
}
