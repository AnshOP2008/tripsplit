import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { createRequire } from "node:module";

// Use the jsx-a11y copy that eslint-config-next already ships (no second install, no peer conflict).
const fromNext = createRequire(createRequire(import.meta.url).resolve("eslint-config-next"));
const jsxA11y = fromNext("eslint-plugin-jsx-a11y");

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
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
