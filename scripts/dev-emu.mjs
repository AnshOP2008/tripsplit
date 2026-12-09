// Local testing without touching the live Firebase project:
//   1. npx firebase-tools emulators:start --only auth,firestore --project demo-tripsplit   (needs Java)
//   2. node scripts/dev-emu.mjs        → http://localhost:3100, wired to the emulators
import { spawn } from "node:child_process";

const env = {
  ...process.env,
  NEXT_PUBLIC_USE_EMULATORS: "1",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-tripsplit",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "demo-tripsplit.firebaseapp.com",
  NEXT_PUBLIC_FIREBASE_API_KEY: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "demo-key",
  NEXT_PUBLIC_FIREBASE_APP_ID: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "demo-app",
  NEXT_DIST_DIR: ".next-emu",
};
const child = spawn("npx", ["next", "dev", "-p", process.env.PORT || "3100"], {
  env,
  stdio: "inherit",
  shell: true,
});
child.on("exit", (code) => process.exit(code ?? 0));
