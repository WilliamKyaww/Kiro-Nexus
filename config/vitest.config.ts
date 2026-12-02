// Unit-test configuration for `npm test`. It lives here rather than at the repository root
// because the root vitest.config.ts went missing from the working tree on 24 November 2026 and
// Will chose on 2 December to commit that deletion (DEC-053). Paths point back to the root.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: here("../"),
  resolve: {
    alias: {
      "@nexus/schema": here("../packages/schema/src/index.ts"),
      "@nexus/markdown": here("../packages/markdown/src/index.ts"),
    },
  },
  test: {
    include: ["packages/**/*.test.ts", "server/src/**/*.test.ts", "apps/web/src/**/*.test.ts"],
    globalSetup: [here("../server/test/global-setup.ts")],
    environment: "node",
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
