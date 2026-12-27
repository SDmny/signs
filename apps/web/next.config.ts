import type { NextConfig } from "next";
import { connectSources } from "./lib/connect-sources.ts";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Los paquetes del monorepo se publican como TypeScript.
  transpilePackages: ["@signs/capture", "@signs/codec", "@signs/norm", "@signs/schema"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // El navegador solo puede mandar datos a la app y a Supabase. Además de ser buena práctica,
  // bloquea las métricas de uso que @mediapipe/tasks-vision 1.3.0 manda a Google
  // (odml.pa.googleapis.com) y que no se pueden apagar desde su API.
  headers: async () => [
    {
      source: "/:path*",
      headers: [{ key: "Content-Security-Policy", value: `connect-src ${connectSources(process.env.NEXT_PUBLIC_SUPABASE_URL)}` }],
    },
  ],
};

export default nextConfig;
