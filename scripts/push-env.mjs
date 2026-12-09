// Copies non-empty variables from .env.local to the linked Vercel project (production + preview).
// Values are piped through stdin and never printed.
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const lines = readFileSync(".env.local", "utf8").replace(/^﻿/, "").split(/\r?\n/);
for (const line of lines) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (!m || m[1].startsWith("VERCEL_")) continue;
  const name = m[1];
  const value = m[2]
    .replace(/\s+#.*$/, "")
    .trim()
    .replace(/^"(.*)"$/, "$1");
  if (!value) continue;
  for (const target of ["production", "preview"]) {
    spawnSync("vercel", ["env", "rm", name, target, "--yes"], { stdio: "ignore", shell: true });
    const r = spawnSync("vercel", ["env", "add", name, target], {
      input: value,
      stdio: ["pipe", "ignore", "pipe"],
      shell: true,
    });
    console.log(
      `${name} → ${target}: ${
        r.status === 0
          ? "ok"
          : "FAILED " +
            String(r.stderr)
              .split("\n")
              .find((l) => l.includes("Error"))
      }`,
    );
  }
}
