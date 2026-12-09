// Production build wired to the Firebase emulators, to test the real CSP and headers locally:
//   build:  NEXT_PUBLIC_USE_EMULATORS=1 NEXT_DIST_DIR=.next-prodemu (+ demo Firebase config) npx next build
//   start:  node scripts/start-prod-emu.mjs   → http://localhost:3200
import { spawn } from "node:child_process";

const env = {
  ...process.env,
  NEXT_PUBLIC_USE_EMULATORS: "1",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-tripsplit",
  NEXT_DIST_DIR: ".next-prodemu",
};
const child = spawn("npx", ["next", "start", "-p", process.env.PORT || "3200"], {
  env,
  stdio: "inherit",
  shell: true,
});
child.on("exit", (code) => process.exit(code ?? 0));
