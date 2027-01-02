/**
 * Dados iniciais do Tetteo.
 *
 * Cria a organização, a primeira unidade, os papéis padrão e o usuário
 * administrador. É idempotente: rodar duas vezes não duplica nada.
 *
 * A senha do primeiro acesso é sorteada e gravada em
 * `credenciais-primeiro-acesso.txt` na raiz do projeto — nunca aparece no
 * terminal nem vai para o repositório. Deve ser trocada no primeiro login.
 */

import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { config as carregarEnv } from "dotenv";

carregarEnv({ path: ".env.local", quiet: true });

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

/**
 * Papéis padrão da rede.
 *
 * As permissões são TEXTO, e o vocabulário pertence a cada App — o Core só
 * guarda e confere a string. `*` significa "tudo", usado só pelo Diretor.
 */
const PAPEIS = [
  {
    nome: "Diretor",
    descricao: "Acesso total à rede inteira",
    permissoes: ["*"],
  },
  {
    nome: "Gerente",
    descricao: "Gerencia a operação de uma unidade",
    permissoes: [
      "cardapio.ver",
      "cardapio.editar",
      "cardapio.custos",
      "estoque.ver",
      "estoque.contar",
      "estoque.conferir",
      "compras.ver",
      "compras.cotar",
      "compras.pedir",
      "compras.fornecedores",
      // A loja diz o que precisa e confere o caminhão (Compras, 10/09/2026).
      "compras.requisitar",
      "compras.receber",
      "financeiro.ver",
      "checklists.ver",
      "checklists.responder",
      "checklists.editar",
      "checklists.resolver",
    ],
  },
  {
    nome: "Caixa",
    descricao: "Operação de caixa e atendimento",
    permissoes: [
      "cardapio.ver",
      "financeiro.ver",
      "checklists.ver",
      "checklists.responder",
    ],
  },
  {
    /**
     * Responde checklist, mas NÃO resolve pendência. Quem encontra o problema
     * quase nunca é quem conserta, e deixar a mesma pessoa apontar e dar baixa
     * transforma a pendência em autoavaliação.
     *
     * Vê a ficha técnica e NÃO vê o custo. O pizzaiolo precisa saber que a
     * margherita leva 200 g de mussarela; não precisa saber que ela custa
     * R$ 12,40 e sai por R$ 55.
     */
    nome: "Cozinha",
    descricao: "Produção e conferência de insumos",
    permissoes: [
      "cardapio.ver",
      "estoque.ver",
      "estoque.contar",
      "checklists.ver",
      "checklists.responder",
    ],
  },
  {
    nome: "Financeiro",
    descricao: "Contas a pagar, receber e fluxo de caixa",
    permissoes: [
      "financeiro.ver",
      "financeiro.lancar",
      "financeiro.quitar",
      "financeiro.resultado",
      "compras.ver",
      "cardapio.ver",
      "cardapio.custos",
    ],
  },
] as const;

async function main() {
  const organizacao = await db.organizacao.upsert({
    where: { slug: "vitaliano" },
    update: {},
    create: {
      nome: "Vitaliano Pizzaria",
      slug: "vitaliano",
      fusoHorario: "America/Sao_Paulo",
      moeda: "BRL",
    },
  });
  console.log(`organização: ${organizacao.nome}`);

  const unidade = await db.unidade.upsert({
    where: {
      organizacaoId_codigo: { organizacaoId: organizacao.id, codigo: "MATRIZ" },
    },
    update: {},
    create: {
      organizacaoId: organizacao.id,
      nome: "Matriz",
      codigo: "MATRIZ",
    },
  });
  console.log(`unidade: ${unidade.nome}`);

  for (const papel of PAPEIS) {
    const registro = await db.papel.upsert({
      where: {
        organizacaoId_nome: {
          organizacaoId: organizacao.id,
          nome: papel.nome,
        },
      },
      update: { descricao: papel.descricao },
      create: {
        organizacaoId: organizacao.id,
        nome: papel.nome,
        descricao: papel.descricao,
        ehSistema: true,
      },
    });

    for (const chave of papel.permissoes) {
      await db.papelPermissao.upsert({
        where: { papelId_chave: { papelId: registro.id, chave } },
        update: {},
        create: { papelId: registro.id, chave },
      });
    }
  }
  console.log(`papéis: ${PAPEIS.map((p) => p.nome).join(", ")}`);

  const EMAIL_ADMIN = "pablocdds@gmail.com";
  const existente = await db.usuario.findUnique({
    where: { email: EMAIL_ADMIN },
  });

  let senhaGerada: string | null = null;
  if (!existente?.senhaHash) {
    // Sorteada aqui e gravada em arquivo — nunca impressa no terminal.
    senhaGerada = randomBytes(9).toString("base64url");
  }

  const usuario = await db.usuario.upsert({
    where: { email: EMAIL_ADMIN },
    update: {},
    create: {
      nome: "Pablo",
      email: EMAIL_ADMIN,
      status: "ATIVO",
      senhaHash: await bcrypt.hash(senhaGerada!, 12),
    },
  });
  console.log(`usuário: ${usuario.email}`);

  const diretor = await db.papel.findUniqueOrThrow({
    where: {
      organizacaoId_nome: { organizacaoId: organizacao.id, nome: "Diretor" },
    },
  });

  // unidadeId vazio = REDE INTEIRA. É o que separa o dono do gerente de loja.
  const acessoRede = await db.acesso.findFirst({
    where: {
      usuarioId: usuario.id,
      organizacaoId: organizacao.id,
      unidadeId: null,
    },
  });
  if (!acessoRede) {
    await db.acesso.create({
      data: {
        usuarioId: usuario.id,
        organizacaoId: organizacao.id,
        unidadeId: null,
        papelId: diretor.id,
      },
    });
  }
  console.log("acesso: Diretor · rede inteira");

  // A alçada de compras do Diretor: sem limite (decisão do Pablo, 10/09/2026).
  // Versão 1 só se ainda não houver nenhuma — mudar depois é pela tela, que
  // cria a versão seguinte e guarda a anterior.
  const alcadaDoDiretor = await db.alcadaDeCompra.findFirst({
    where: { organizacaoId: organizacao.id, papelId: diretor.id },
  });
  if (!alcadaDoDiretor) {
    await db.alcadaDeCompra.create({
      data: {
        organizacaoId: organizacao.id,
        papelId: diretor.id,
        limite: null,
        versao: 1,
        chaveVigente: `${organizacao.id}:${diretor.id}`,
      },
    });
  }
  console.log("alçada de compras: Diretor · sem limite");

  if (senhaGerada) {
    const caminho = join(process.cwd(), "credenciais-primeiro-acesso.txt");
    writeFileSync(
      caminho,
      [
        "TETTEO — PRIMEIRO ACESSO",
        "",
        `e-mail: ${EMAIL_ADMIN}`,
        `senha:  ${senhaGerada}`,
        "",
        "Troque esta senha no primeiro login.",
        "Este arquivo não vai para o repositório — apague depois de usar.",
        "",
      ].join("\n"),
      "utf8",
    );
    console.log(`\nsenha gravada em: credenciais-primeiro-acesso.txt`);
  } else {
    console.log("\nusuário já tinha senha — nada alterado");
  }
}

main()
  .catch((erro) => {
    console.error(erro);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
