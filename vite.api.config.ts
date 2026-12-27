import path from "node:path";
import { defineConfig } from "vite";

/** Bundles the backend into one file, dist-api/index.js. */
export default defineConfig({
  publicDir: false,
  resolve: { alias: { "@": path.resolve("src") } },
  build: { ssr: "src/server/index.ts", outDir: "dist-api", target: "node20" },
});
