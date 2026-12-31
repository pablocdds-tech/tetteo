# =============================================================================
# PÁGINA DE LINKS — imagem de produção
#
# Três etapas: instala, compila, e monta a imagem final só com o servidor
# pronto (saída "standalone" do Next). Node 24, a mesma versão do Tetteo.
#
# Contexto de build: esta pasta (servicos/pagina-de-links).
# =============================================================================

FROM node:24-alpine AS base
WORKDIR /app

FROM base AS dependencias
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM base AS compilacao
COPY --from=dependencias /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM base AS execucao
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=8080
ENV HOSTNAME=0.0.0.0
# Reservas, candidaturas, sugestões, conteúdo publicado e imagens ficam aqui.
# Monte um volume persistente neste caminho: sem ele, tudo se perde a cada publicação.
ENV DATA_DIR=/dados

COPY --from=compilacao /app/.next/standalone ./
COPY --from=compilacao /app/.next/static ./.next/static
COPY --from=compilacao /app/public ./public
# Conteúdo de partida, lido em tempo de execução (o painel publica por cima, em DATA_DIR).
COPY --from=compilacao /app/src/config ./src/config

# A pasta de dados nasce com o dono certo, para o volume herdar a permissão.
RUN mkdir -p /dados && chown node:node /dados
VOLUME /dados

# Usuário sem privilégios, que já vem na imagem do Node.
USER node
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/api/saude > /dev/null || exit 1

CMD ["node", "server.js"]
