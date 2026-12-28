import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

import { browserFiles } from "./packages/parser/tests/browser-files.ts";

/** The tests that need a real browser: `npm run test:browser`. */
export default defineConfig({
  plugins: [browserFiles()],
  optimizeDeps: { include: ["fflate", "@xmlez/adapter-sax", "@xmlez/adapter-domparser"] },
  resolve: {
    // As in vitest.config.ts: workspace packages are read from their sources.
    conditions: ["@shapefile-ts/source"],
  },
  test: {
    include: ["packages/*/tests/**/*.browser.ts"],
    browser: {
      enabled: true,
      headless: true,
      screenshotFailures: false,
      provider: playwright(),
      instances: [{ browser: "chromium" }, { browser: "firefox" }, { browser: "webkit" }],
    },
  },
});
