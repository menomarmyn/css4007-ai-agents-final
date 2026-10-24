// Bundles the one-shot runner into a single file so GitHub Actions needs no `pnpm install` (saves free minutes).
import { build } from "esbuild";
import path from "node:path";
await build({
  entryPoints: ["src/worker/once.ts"], bundle: true, platform: "node", target: "node22", format: "esm",
  outfile: "dist/agent-once.mjs", alias: { "@": path.resolve("src") },
  external: ["pg-native", "pg-boss", "unpdf", "mammoth"],
  banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" },
  legalComments: "none", logLevel: "warning",
});
console.log("dist/agent-once.mjs built");
