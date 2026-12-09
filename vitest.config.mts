import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/components/**/*.test.tsx"],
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
        "src/lib/guards.ts",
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
      // Overall gate, then stricter gates per area: the money engine decides who owes whom, so it must stay fully covered.
      thresholds: {
        statements: 90,
        branches: 90,
        lines: 90,
        functions: 90,
        "src/lib/money/**": { statements: 97, branches: 92, lines: 98, functions: 100 },
        "src/lib/ai/**": { statements: 90, branches: 85, lines: 95, functions: 90 },
        "src/lib/{payments,ics,insights,route-suggest,route-order,trip-context,ai-chats,expense-form}.ts":
          {
            statements: 95,
            branches: 85,
            lines: 95,
            functions: 95,
          },
      },
    },
  },
});
