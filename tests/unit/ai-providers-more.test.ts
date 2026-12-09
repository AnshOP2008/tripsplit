import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The AI provider fallback chain and its cache, with `fetch` mocked (no network, no real keys).
 * Each test re-imports the module so its in-memory cooldown and cache start empty.
 */
vi.mock("server-only", () => ({}));

const KEYS = [
  "GEMINI_API_KEY",
  "GROQ_API_KEY",
  "MISTRAL_API_KEY",
  "OPENROUTER_API_KEY",
  "CEREBRAS_API_KEY",
] as const;
const saved: Record<string, string | undefined> = {};
type Mod = typeof import("@/lib/ai/providers");

const load = async (keys: Partial<Record<(typeof KEYS)[number], string>>): Promise<Mod> => {
  for (const k of KEYS) delete process.env[k];
  Object.assign(process.env, keys);
  vi.resetModules();
  return import("@/lib/ai/providers");
};
const reply = (content: string, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
const hostOf = (call: unknown[]) => new URL(String(call[0])).hostname;
const msg = [{ role: "user" as const, content: "hi" }];
const asObj = (x: unknown) => {
  if (typeof x !== "object" || x === null) throw new Error("not an object");
  return x as Record<string, unknown>;
};

beforeEach(() => {
  for (const k of KEYS) saved[k] = process.env[k];
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("chatJSON provider chain", () => {
  it("fails fast with a clear error when no provider key is set, without calling the network", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const { chatJSON } = await load({});
    await expect(chatJSON({ messages: msg, validate: asObj })).rejects.toThrow(
      "No AI provider is configured",
    );
    expect(fetch).not.toHaveBeenCalled();
  });

  it("asks Gemini first with a bearer key, JSON mode and the token cap, and returns its validated answer", async () => {
    const fetch = vi.fn(async () => reply('{"ok":true}'));
    vi.stubGlobal("fetch", fetch);
    const { chatJSON } = await load({ GEMINI_API_KEY: "g-test", GROQ_API_KEY: "q-test" });
    const r = await chatJSON({ messages: msg, maxTokens: 123, validate: asObj });
    expect(r).toEqual({ data: { ok: true }, provider: "gemini" });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(new URL(url).hostname).toBe("generativelanguage.googleapis.com");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer g-test");
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({
      max_tokens: 123,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: msg,
    });
  });

  it("pulls the JSON object out of prose or a code fence around it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => reply('Sure!\n```json\n{"a":{"b":1}}\n```\nDone.')),
    );
    const { chatJSON } = await load({ GROQ_API_KEY: "q-test" });
    expect((await chatJSON({ messages: msg, validate: asObj })).data).toEqual({ a: { b: 1 } });
  });

  it("moves on after a rate limit and then skips the limited provider on the next request", async () => {
    const fetch = vi.fn(async (url: string) =>
      url.includes("googleapis") ? reply("", 429, { "retry-after": "30" }) : reply('{"n":1}'),
    );
    vi.stubGlobal("fetch", fetch);
    const { chatJSON } = await load({ GEMINI_API_KEY: "g", GROQ_API_KEY: "q" });
    expect((await chatJSON({ messages: msg, validate: asObj })).provider).toBe("groq");
    fetch.mockClear();
    expect((await chatJSON({ messages: msg, validate: asObj })).provider).toBe("groq");
    expect(fetch.mock.calls.map(hostOf)).toEqual(["api.groq.com"]);
  });

  it("falls back on a server error, invalid JSON or an answer that fails validation", async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url.includes("googleapis")) return reply("", 503);
      if (url.includes("groq")) return reply("not json at all");
      if (url.includes("mistral")) return reply('{"wrong":1}');
      return reply('{"right":1}');
    });
    vi.stubGlobal("fetch", fetch);
    const { chatJSON } = await load({
      GEMINI_API_KEY: "g",
      GROQ_API_KEY: "q",
      MISTRAL_API_KEY: "m",
      OPENROUTER_API_KEY: "o",
    });
    const validate = (x: unknown) => {
      const o = asObj(x);
      if (!("right" in o)) throw new Error("schema");
      return o;
    };
    const r = await chatJSON({ messages: msg, validate });
    expect(r.provider).toBe("openrouter");
    expect(fetch.mock.calls.map(hostOf)).toEqual([
      "generativelanguage.googleapis.com",
      "api.groq.com",
      "api.mistral.ai",
      "openrouter.ai",
    ]);
    expect((fetch.mock.calls[3] as unknown as [string, RequestInit])[1].headers).toMatchObject({
      "X-Title": "TripSplit",
    });
  });

  it("reports every provider's failure when all of them fail", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("cerebras")) throw new Error("network down");
        return reply("", 400);
      }),
    );
    const { chatJSON } = await load({ GROQ_API_KEY: "q", CEREBRAS_API_KEY: "c" });
    await expect(chatJSON({ messages: msg, validate: asObj })).rejects.toThrow(
      /All AI providers failed \(groq: HTTP 400; cerebras: network down\)/,
    );
  });

  it("sends photos only to providers with a vision model, using that model", async () => {
    const fetch = vi.fn(async () => reply('{"v":1}'));
    vi.stubGlobal("fetch", fetch);
    const { chatJSON } = await load({
      GROQ_API_KEY: "q",
      CEREBRAS_API_KEY: "c",
      MISTRAL_API_KEY: "m",
    });
    const r = await chatJSON({ messages: msg, vision: true, validate: asObj });
    expect(r.provider).toBe("mistral");
    expect(fetch.mock.calls.map(hostOf)).toEqual(["api.mistral.ai"]);
    await load({ GROQ_API_KEY: "q" }).then((m) =>
      expect(m.chatJSON({ messages: msg, vision: true, validate: asObj })).rejects.toThrow(
        "No AI provider is configured",
      ),
    );
  });
});

describe("suggestion cache", () => {
  it("returns what was remembered, and nothing for an unknown key", async () => {
    const { cached, remember } = await load({});
    remember("k", { tip: "Go early" });
    expect(cached("k")).toEqual({ tip: "Go early" });
    expect(cached("other")).toBeUndefined();
  });

  it("forgets an entry after 24 hours", async () => {
    vi.useFakeTimers({ now: 0 });
    const { cached, remember } = await load({});
    remember("k", 1);
    vi.setSystemTime(24 * 3600_000 - 1);
    expect(cached("k")).toBe(1);
    vi.setSystemTime(24 * 3600_000);
    expect(cached("k")).toBeUndefined();
  });

  it("stays bounded: past 500 entries the oldest is evicted first", async () => {
    const { cached, remember } = await load({});
    for (let i = 0; i < 502; i++) remember(`k${i}`, i);
    expect(cached("k0")).toBeUndefined();
    expect(cached("k1")).toBe(1);
    expect(cached("k501")).toBe(501);
  });
});
