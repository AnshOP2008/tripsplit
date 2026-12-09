// CI end-to-end run (used inside `firebase emulators:exec`): builds the app wired to the Auth and
// Firestore emulators, starts it on :3200, runs the whole Playwright suite (AI mocked), then stops it.
import { spawn, spawnSync } from "node:child_process";

const env = {
  ...process.env,
  NEXT_PUBLIC_USE_EMULATORS: "1",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-tripsplit",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "demo-tripsplit.firebaseapp.com",
  NEXT_PUBLIC_FIREBASE_API_KEY: "demo-key",
  NEXT_PUBLIC_FIREBASE_APP_ID: "demo-app",
  NEXT_DIST_DIR: ".next-prodemu",
};
const run = (cmd, args, extra = {}) =>
  spawnSync(cmd, args, { env: { ...env, ...extra }, stdio: "inherit", shell: true });

if (run("npx", ["next", "build"]).status !== 0) process.exit(1);
const server = spawn("npx", ["next", "start", "-p", "3200"], {
  env,
  stdio: "inherit",
  shell: true,
});

const base = "http://localhost:3200";
for (let i = 0; i < 60; i++) {
  try {
    if ((await fetch(base)).ok) break;
  } catch {
    /* not up yet */
  }
  await new Promise((r) => setTimeout(r, 1000));
}
const result = run("npx", ["playwright", "test", "--workers=2", "--reporter=line"], {
  E2E_BASE_URL: base,
});
server.kill();
process.exit(result.status ?? 1);
