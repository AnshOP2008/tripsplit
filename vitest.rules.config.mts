import { defineConfig } from "vitest/config";

// Firestore security-rules tests. Need the Auth + Firestore emulators (`npm run test:rules:emu` starts them).
export default defineConfig({
  test: {
    include: ["tests/rules/**/*.test.ts"],
    environment: "node",
    testTimeout: 20_000,
    hookTimeout: 30_000,
    fileParallelism: false,
  },
});
