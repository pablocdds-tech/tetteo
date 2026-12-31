import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  // Pacote enxuto para a imagem Docker: só o servidor e o que ele usa.
  output: "standalone",
  // Este app vive numa pasta de outro repositório; a raiz de rastreio é a própria pasta.
  outputFileTracingRoot: __dirname,
  turbopack: { root: __dirname },
};

export default config;
