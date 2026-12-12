import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: false,
    setupFiles: ["./test/setup.ts"],
    hookTimeout: 40000,
    testTimeout: 20000,
  },
  resolve: {
    alias: {
      "@snapglint/shared": path.resolve(__dirname, "../../packages/shared/src/index.ts"),
    },
  },
});
