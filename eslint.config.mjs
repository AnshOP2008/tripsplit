import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { createRequire } from "node:module";
import sonarjs from "eslint-plugin-sonarjs";

// Use the jsx-a11y copy that eslint-config-next already ships (no second install, no peer conflict).
const fromNext = createRequire(createRequire(import.meta.url).resolve("eslint-config-next"));
const jsxA11y = fromNext("eslint-plugin-jsx-a11y");

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // A disable comment that no longer suppresses anything is an error, so exceptions can't go stale.
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  // SonarJS (bug patterns, cognitive complexity) on the app code, plus hard limits on size and shape.
  { ...sonarjs.configs.recommended, files: ["src/**/*.{ts,tsx}"] },
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "sonarjs/cognitive-complexity": ["error", 15],
      // JSX status labels pick one of three strings inline; Prettier puts each branch on its own line.
      "sonarjs/no-nested-conditional": "off",
      // Class names and messages are built with small template literals inside template literals.
      "sonarjs/no-nested-template-literals": "off",
      // Branded aliases (MemberId = string) document intent at call sites.
      "sonarjs/redundant-type-aliases": "off",
      "max-lines": ["error", { max: 500, skipBlankLines: true, skipComments: true }],
      "max-depth": ["error", 4],
      "max-params": ["error", 6],
      "no-else-return": "error",
      "no-param-reassign": "error",
      "object-shorthand": "error",
      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-console": ["error", { allow: ["warn", "error"] }],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports" }],
    },
  },
  // Ratchet: these files still hold one function above the complexity cap of 15. Split them, then
  // delete their entry; new code anywhere else must stay at 15.
  {
    files: [
      "src/app/api/ai/[[]task]/route.ts",
      "src/components/trip/inbox.tsx",
      "src/components/trip/overview.tsx",
      "src/components/trip/pay-dialog.tsx",
      "src/components/trip/route-map.tsx",
      "src/lib/ai-client.ts",
      "src/lib/ai/providers.ts",
      "src/lib/geo.ts",
      "src/lib/insights.ts",
      "src/lib/route-order.ts",
    ],
    rules: { "sonarjs/cognitive-complexity": ["error", 27] },
  },
  // The local expense parser reads natural chat text ("Rahul paid 1.2k for dinner"), so its patterns are long by nature.
  // Every input is capped first (500 chars for a chat line, 20 000 for OCR text), which bounds backtracking; tests cover them.
  { files: ["src/lib/ai-client.ts"], rules: { "sonarjs/regex-complexity": "off", "sonarjs/super-linear-regex": "off" } },
  // Seed data for the example trips: long by nature, no logic.
  { files: ["src/lib/db/examples-data.ts"], rules: { "max-lines": "off" } },
  // Full jsx-a11y recommended set (eslint-config-next enables only a few of its rules).
  {
    files: ["**/*.tsx"],
    rules: {
      ...jsxA11y.flatConfigs.recommended.rules,
      // Base UI buttons render links through render={<a href />}; the link text arrives as children at runtime (axe scans confirm).
      "jsx-a11y/anchor-has-content": "off",
      // Opening a sheet or dialog moves focus to its first field, as the WAI-ARIA dialog pattern asks.
      "jsx-a11y/no-autofocus": "off",
      // Labels wrap our Switch/Input components, which render the real control.
      "jsx-a11y/label-has-associated-control": ["error", { controlComponents: ["Switch", "Checkbox", "Input", "NativeSelect"], depth: 3 }],
    },
  },
  {
    // Generated shadcn/Base UI primitives: the label primitive gets htmlFor from callers; the input-group addon only forwards clicks to its input.
    files: ["src/components/ui/**"],
    rules: {
      "sonarjs/no-nested-conditional": "off",
      "no-nested-ternary": "off",
      "jsx-a11y/label-has-associated-control": "off",
      "jsx-a11y/click-events-have-key-events": "off",
      "jsx-a11y/no-noninteractive-element-interactions": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-emu/**",
    ".next-prodemu/**",
    ".vitest/**",
    "coverage/**",
    "design/**",
    "test-results/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
