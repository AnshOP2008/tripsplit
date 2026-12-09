import "server-only";

/**
 * Provider fallback chain for AI suggestions.
 * Every provider speaks the OpenAI chat-completions format. We try them in order and move to the
 * next one on a rate limit (429), server error, timeout or bad JSON. If every provider fails the
 * caller gets an error and the UI falls back to non-AI behaviour, so the core app never depends on AI.
 *
 * AI output is ONLY used to pre-fill forms and show travel tips. No money is ever calculated by it.
 */

interface Provider {
  name: string;
  url: string;
  key: string | undefined;
  textModel: string;
  visionModel?: string;
  headers?: Record<string, string>;
}

function providers(): Provider[] {
  const env = process.env;
  // Google Gemini is the primary model (text and vision); the others are automatic fallbacks
  // when it is rate-limited, slow or returns invalid JSON.
  const all: Provider[] = [
    {
      name: "gemini",
      url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
      key: env.GEMINI_API_KEY,
      textModel: env.GEMINI_TEXT_MODEL || "gemini-flash-lite-latest",
      visionModel: env.GEMINI_VISION_MODEL || "gemini-flash-latest",
    },
    {
      name: "groq",
      url: "https://api.groq.com/openai/v1/chat/completions",
      key: env.GROQ_API_KEY,
      textModel: env.GROQ_MODEL || "openai/gpt-oss-20b",
    },
    {
      name: "mistral",
      url: "https://api.mistral.ai/v1/chat/completions",
      key: env.MISTRAL_API_KEY,
      textModel: "mistral-small-latest",
      visionModel: "mistral-small-latest",
    },
    {
      name: "openrouter",
      url: "https://openrouter.ai/api/v1/chat/completions",
      key: env.OPENROUTER_API_KEY,
      textModel: env.OPENROUTER_MODEL || "openai/gpt-oss-20b:free",
      headers: { "X-Title": "TripSplit" },
    },
    {
      name: "cerebras",
      url: "https://api.cerebras.ai/v1/chat/completions",
      key: env.CEREBRAS_API_KEY,
      textModel: "gpt-oss-120b",
    },
  ];
  return all.filter((p) => !!p.key);
}

/** Providers that hit a rate limit are skipped for a while instead of being retried on every request. */
const cooldown = new Map<string, number>();

export type Message = {
  role: "system" | "user" | "assistant";
  content:
    string | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[];
};

type ChatOpts<T> = {
  messages: Message[];
  vision?: boolean;
  maxTokens?: number;
  validate: (x: unknown) => T;
};

/** Tries each configured provider in order and returns the first validated answer. */
export async function chatJSON<T>(opts: ChatOpts<T>): Promise<{ data: T; provider: string }> {
  const list = providers().filter((p) => (opts.vision ? !!p.visionModel : true));
  if (list.length === 0) throw new Error("No AI provider is configured");
  const errors: string[] = [];
  for (const p of list) {
    if ((cooldown.get(p.name) ?? 0) > Date.now()) {
      errors.push(`${p.name}: cooling down`);
      continue;
    }
    const answer = await askProvider(p, opts);
    if ("data" in answer) return { data: answer.data, provider: p.name };
    errors.push(`${p.name}: ${answer.error}`);
  }
  throw new Error(`All AI providers failed (${errors.join("; ")})`);
}

/** One provider call. A provider that rate-limits or fails is rested for a while so the next one is tried first. */
async function askProvider<T>(
  p: Provider,
  opts: ChatOpts<T>,
): Promise<{ data: T } | { error: string }> {
  // The timeout covers the whole call, including reading the body; it is always cleared.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.vision ? 25_000 : 12_000);
  try {
    const res = await fetch(p.url, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${p.key}`,
        ...p.headers,
      },
      body: JSON.stringify({
        model: opts.vision ? p.visionModel : p.textModel,
        messages: opts.messages,
        temperature: 0.2,
        max_tokens: opts.maxTokens ?? 400,
        response_format: { type: "json_object" },
      }),
    });
    if (res.status === 429) {
      const retry = Number(res.headers.get("retry-after")) || 60;
      cooldown.set(p.name, Date.now() + Math.min(retry, 600) * 1000);
      return { error: "rate limited" };
    }
    if (!res.ok) {
      if (res.status >= 500 || res.status === 401 || res.status === 403) {
        cooldown.set(p.name, Date.now() + 60_000);
      }
      return { error: `HTTP ${res.status}` };
    }
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = json.choices?.[0]?.message?.content ?? "";
    return { data: opts.validate(JSON.parse(extractJson(text))) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  } finally {
    clearTimeout(timer);
  }
}

function extractJson(s: string): string {
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  return start >= 0 && end > start ? s.slice(start, end + 1) : s;
}

/** Sliding-window limiter so one visitor (or a burst from many) can't burn the shared free quota. */
const hits = new Map<string, number[]>();
const MAX_KEYS = 5_000;
export function allow(key: string, limit = 8, windowMs = 60_000): boolean {
  const now = Date.now();
  if (hits.size > MAX_KEYS) {
    // Bounded memory: drop keys whose newest hit is older than a day.
    for (const [k, list] of hits) if (now - (list.at(-1) ?? 0) > 86_400_000) hits.delete(k);
  }
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= limit) return false;
  list.push(now);
  hits.set(key, list);
  return true;
}

/** Small in-memory cache so the same suggestion isn't requested twice from one server instance. */
const cache = new Map<string, { at: number; value: unknown }>();
export function cached<T>(key: string): T | undefined {
  const v = cache.get(key);
  if (v && Date.now() - v.at < 24 * 3600_000) return v.value as T;
  return undefined;
}
export function remember(key: string, value: unknown) {
  const oldest = cache.keys().next().value;
  if (cache.size > 500 && oldest !== undefined) cache.delete(oldest);
  cache.set(key, { at: Date.now(), value });
}
