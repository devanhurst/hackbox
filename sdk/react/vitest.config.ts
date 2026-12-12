import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";

// Tests run against @hackbox/host's source, so it needn't be built first.
export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^@hackbox\/host\/testing$/,
        replacement: fileURLToPath(new URL("../host/src/testing/index.ts", import.meta.url)),
      },
      {
        find: /^@hackbox\/host$/,
        replacement: fileURLToPath(new URL("../host/src/index.ts", import.meta.url)),
      },
    ],
  },
  test: { environment: "jsdom" },
});
