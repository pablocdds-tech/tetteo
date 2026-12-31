import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  // Este app vive numa pasta de outro repositório; a raiz de rastreio é a própria pasta.
  outputFileTracingRoot: __dirname,
  turbopack: { root: __dirname },
};

export default config;
