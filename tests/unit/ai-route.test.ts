import { beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * The AI route's guard rails, without calling any AI provider: sign-in required, unknown tasks,
 * input validation (400, not 500) and the per-user rate limit. Uses the emulator token path
 * (unsigned test tokens are accepted only outside production with emulators on).
 */
vi.mock("server-only", () => ({}));

const token = (sub: string) => {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub, aud: "demo-tripsplit", iat: Math.floor(Date.now() / 1000) })}.`;
};

let POST: typeof import("@/app/api/ai/[task]/route").POST;
beforeAll(async () => {
  process.env.NEXT_PUBLIC_USE_EMULATORS = "1";
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = "demo-tripsplit";
  ({ POST } = await import("@/app/api/ai/[task]/route"));
});

const call = (task: string, body: unknown, auth?: string) =>
  POST(
    new NextRequest(`http://localhost/api/ai/${task}`, {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: {
        "content-type": "application/json",
        ...(auth ? { authorization: `Bearer ${auth}` } : {}),
      },
    }),
    { params: Promise.resolve({ task }) },
  );

describe("POST /api/ai/[task]", () => {
  it("refuses callers without a Firebase sign-in (401)", async () => {
    const r = await call("parse", { text: "dinner 500" });
    expect(r.status).toBe(401);
  });

  it("refuses a malformed token (401)", async () => {
    const r = await call("parse", { text: "dinner 500" }, "not-a-jwt");
    expect(r.status).toBe(401);
  });

  it("returns 404 for an unknown task", async () => {
    const r = await call("delete-everything", {}, token("u-404"));
    expect(r.status).toBe(404);
  });

  it("rejects invalid input with 400 and names the bad fields, before any AI call", async () => {
    const r = await call(
      "parse",
      { text: "x".repeat(5000), members: [], currency: "INR", me: "A", today: "2026-12-08" },
      token("u-400"),
    );
    expect(r.status).toBe(400);
    expect((await r.json()).fields).toContain("text");
    const bad = await call("chat", "{not json", token("u-400b"));
    expect(bad.status).toBe(400);
  });

  it("chat must end with a user question (400)", async () => {
    const r = await call(
      "chat",
      { context: "trip", messages: [{ role: "assistant", content: "hi" }] },
      token("u-chat"),
    );
    expect(r.status).toBe(400);
  });

  it("rate-limits each user to 8 requests a minute (429)", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 10; i++) {
      statuses.push((await call("parse", { text: "" }, token("u-rate"))).status);
    }
    expect(statuses.slice(0, 8).every((s) => s === 400)).toBe(true);
    expect(statuses.slice(8)).toEqual([429, 429]);
  });
});
