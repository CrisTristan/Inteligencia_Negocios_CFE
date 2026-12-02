import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  /**
   * El PDF lee la fuente de la firma con fs en tiempo de ejecución; así se
   * copia también en el build de producción.
   */
  outputFileTracingIncludes: {
    "/reporter/export/pdf": ["./src/assets/fonts/**/*"],
  },
  /** Por ahora la única vista es /reporter: la raíz redirige ahí. */
  async redirects() {
    return [{ source: "/", destination: "/reporter", permanent: false }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
