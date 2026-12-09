// Smoke test for a deployed TripSplit (default: the live site). No dependencies; Node 22+.
//   node scripts/verify-live.mjs [https://tripsplit-gdg.vercel.app]
// Checks: pages load, security headers are present, the health route answers, the AI route
// refuses anonymous callers, and unknown pages get a real 404.
const base = (process.argv[2] ?? "https://tripsplit-gdg.vercel.app").replace(/\/$/, "");
let failed = 0;
const check = (ok, label) => {
  console.log(`${ok ? "✓" : "✗"} ${label}`);
  if (!ok) failed++;
};

const home = await fetch(base);
check(home.ok, `GET / → ${home.status}`);
const html = await home.text();
check(html.includes("Try the demo trip"), "home page offers the one-click demo");
for (const h of [
  "content-security-policy",
  "strict-transport-security",
  "x-content-type-options",
  "x-frame-options",
  "referrer-policy",
  "permissions-policy",
])
  check(home.headers.has(h), `header: ${h}`);
check(
  /frame-ancestors 'none'/.test(home.headers.get("content-security-policy") ?? ""),
  "CSP blocks framing",
);

for (const path of ["/new", "/insights"]) {
  const r = await fetch(base + path);
  check(r.ok, `GET ${path} → ${r.status}`);
}
const missing = await fetch(`${base}/this-page-does-not-exist`);
check(missing.status === 404, `unknown page → ${missing.status} (expects 404)`);

const health = await fetch(`${base}/api/health`)
  .then((r) => r.json())
  .catch(() => null);
check(health?.ok === true, "GET /api/health → ok");

const ai = await fetch(`${base}/api/ai/parse`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: "{}",
});
check(ai.status === 401, `POST /api/ai/parse without sign-in → ${ai.status} (expects 401)`);
check(
  /default-src 'none'/.test(ai.headers.get("content-security-policy") ?? ""),
  "API responses load nothing (CSP default-src 'none')",
);
check(
  /no-store/.test(ai.headers.get("cache-control") ?? ""),
  "API responses are never cached (Cache-Control: no-store)",
);

console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
