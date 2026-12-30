-- O Duke, marco 1: a conexão com a assinatura do ChatGPT do dono e o
-- identificador de máquina do servidor. Só acrescenta.

-- CreateEnum
CREATE TYPE "SituacaoConexaoDuke" AS ENUM ('ATIVA', 'PRECISA_ENTRAR', 'DESCONECTADA');

-- CreateTable
CREATE TABLE "duke_host" (
    "id" TEXT NOT NULL,
    "hostId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "duke_host_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "duke_conexao_chatgpt" (
    "id" TEXT NOT NULL,
    "organizacaoId" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "emissor" TEXT NOT NULL,
    "sujeito" TEXT NOT NULL,
    "email" TEXT,
    "clientId" TEXT NOT NULL,
    "escopos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "accessTokenCifrado" TEXT NOT NULL,
    "refreshTokenCifrado" TEXT NOT NULL,
    "idTokenCifrado" TEXT,
    "expiraEm" TIMESTAMP(3) NOT NULL,
    "renovarAPartirDe" TIMESTAMP(3),
    "renovadoEm" TIMESTAMP(3),
    "modelo" TEXT,
    "situacao" "SituacaoConexaoDuke" NOT NULL DEFAULT 'ATIVA',
    "ultimoErro" TEXT,
    "avisoVistoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "duke_conexao_chatgpt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "duke_conexao_chatgpt_organizacaoId_key" ON "duke_conexao_chatgpt"("organizacaoId");

-- CreateIndex
CREATE INDEX "duke_conexao_chatgpt_usuarioId_idx" ON "duke_conexao_chatgpt"("usuarioId");
