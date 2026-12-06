import { defineConfig } from "vite";

// The `openapi-studio validate` command: one Node file that bundles its dependencies, so npx needs no install step.
export default defineConfig({
  ssr: { noExternal: true },
  build: {
    ssr: "src/cli/index.ts",
    emptyOutDir: false,
    target: "node20",
    rollupOptions: { output: { entryFileNames: "openapi-studio-cli.mjs", format: "es", banner: "#!/usr/bin/env node" } },
  },
});
