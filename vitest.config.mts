import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    include: ["src/**/*.test.ts", "tests/unit/**/*.test.ts", "tests/components/**/*.test.tsx"],
    environment: "node",
    // `npm run coverage`: the pure, deterministic logic (money engine and helpers). Firestore writes
    // and React screens are covered by the Playwright end-to-end tests and the security-rules tests instead.
    coverage: {
      provider: "v8",
      include: [
        "src/lib/money/**/*.ts",
        "src/lib/payments.ts",
        "src/lib/ics.ts",
        "src/lib/insights.ts",
        "src/lib/route-suggest.ts",
        "src/lib/trip-context.ts",
        "src/lib/ai-chats.ts",
        "src/lib/route-order.ts",
        "src/lib/expense-form.ts",
        "src/lib/labels.ts",
        "src/lib/export.ts",
        "src/lib/time.ts",
        "src/lib/fx.ts",
        "src/lib/ai/schemas.ts",
        "src/lib/ai/providers.ts",
      ],
      exclude: ["**/*.test.ts"],
      reporter: ["text", "text-summary"],
      thresholds: { statements: 90, lines: 90, functions: 90, "src/lib/money/**": { statements: 90, lines: 95, functions: 100 } },
    },
  },
});
