import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { allow, cached, chatJSON, remember } from "@/lib/ai/providers";
import { InsightsSchema, ParsedExpenseSchema, SuggestionSchema } from "@/lib/ai/schemas";
import { AuthError, verifyFirebaseUser } from "@/lib/ai/verify-user";

/**
 * POST /api/ai/parse    { text, members[], currency, me, today }   → proposed expense fields
 * POST /api/ai/receipt  { image (data URL), currency, today }       → proposed expense fields from a photo
 * POST /api/ai/suggest  { place, next?, mode?, days? }              → places to visit, food, tips, stops along the way
 * POST /api/ai/insights { hash, data }                              → spending suggestions, last-trip recap, next-trip ideas
 * POST /api/ai/chat     { context, messages[] }                     → a chat reply about the trip(s) in `context`
 *
 * Keys stay on the server. Responses are suggestions only and are validated with zod.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ task: string }> }) {
  const { task } = await ctx.params;
  const handler = Object.hasOwn(HANDLERS, task) ? HANDLERS[task as Task] : undefined;
  if (!handler) return NextResponse.json({ error: "Unknown task" }, { status: 404 });

  let uid: string;
  try {
    uid = await verifyFirebaseUser(req.headers.get("authorization"));
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof AuthError ? e.message : "Sign-in required" },
      { status: 401 },
    );
  }
  // Limit per signed-in user and per network address (Vercel sets x-forwarded-for; spoofed values
  // still hit the per-user limit, and a new anonymous account per request is itself rate-limited by Firebase).
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!withinLimits(uid, ip)) {
    return NextResponse.json({ error: "Too many AI requests. Wait a minute." }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON" }, { status: 400 });
  }

  try {
    return NextResponse.json(await handler(body));
  } catch (e) {
    return failure(e);
  }
}

/** Per signed-in user per minute and per day, per network address, and for this server instance. */
function withinLimits(uid: string, ip: string): boolean {
  return (
    allow(`u:${uid}`) &&
    allow(`ip:${ip}`, 20) &&
    allow(`day:${uid}`, 150, 86_400_000) &&
    allow("all", 120)
  );
}

/** Bad input is the caller's fault (400) and says which field; provider failures say only "busy" (503). */
function failure(e: unknown) {
  if (e instanceof z.ZodError) {
    return NextResponse.json(
      { error: "Invalid request", fields: e.issues.map((i) => i.path.join(".")) },
      { status: 400 },
    );
  }
  if (e instanceof BadRequest) return NextResponse.json({ error: e.message }, { status: 400 });
  return NextResponse.json(
    { error: "AI is busy right now. The rest of the app works without it." },
    { status: 503 },
  );
}

type Task = "parse" | "receipt" | "suggest" | "insights" | "chat";
/** One handler per task; anything else in the URL is a 404. */
const HANDLERS: Record<Task, (body: unknown) => Promise<unknown>> = {
  parse,
  receipt,
  suggest,
  insights,
  chat,
};
class BadRequest extends Error {}

/** A calendar day, YYYY-MM-DD. */
const IsoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ParseIn = z.object({
  text: z.string().min(2).max(300),
  members: z.array(z.string().max(40)).max(30),
  currency: z.string().length(3),
  me: z.string().max(40),
  today: IsoDay,
});

async function parse(body: unknown) {
  const i = ParseIn.parse(body);
  const { data, provider } = await chatJSON({
    maxTokens: 200,
    validate: (x) => ParsedExpenseSchema.parse(x),
    messages: [
      {
        role: "system",
        content:
          'Extract one shared trip expense from the user text. Reply ONLY JSON: {"title":string,"amount":number,"currency":"ISO","category":"stay|food|transport|activities|shopping|other","paidBy":name|"me","splitWith":[names] or ["all"],"date":"YYYY-MM-DD"}. Omit unknown fields. Names must be from the member list.',
      },
      {
        role: "user",
        content: `Members: ${i.members.join(", ")}. Speaker: ${i.me}. Default currency ${i.currency}. Today ${i.today}.\nText: ${i.text}`,
      },
    ],
  });
  return { data, source: provider };
}

const ReceiptIn = z.object({
  image: z.string().startsWith("data:image/").max(1_500_000),
  currency: z.string().length(3),
  today: IsoDay,
});

async function receipt(body: unknown) {
  const i = ReceiptIn.parse(body);
  const { data, provider } = await chatJSON({
    vision: true,
    maxTokens: 250,
    validate: (x) => ParsedExpenseSchema.parse(x),
    messages: [
      {
        role: "system",
        content:
          'Read this bill/receipt. Reply ONLY JSON: {"title":short merchant or item,"amount":GRAND TOTAL as number,"currency":"ISO","category":"stay|food|transport|activities|shopping|other","date":"YYYY-MM-DD","notes":"up to 5 main line items, comma separated"}. Omit unknown fields.',
      },
      {
        role: "user",
        content: [
          { type: "text", text: `Default currency ${i.currency}. Today ${i.today}.` },
          { type: "image_url", image_url: { url: i.image } },
        ],
      },
    ],
  });
  return { data, source: provider };
}

const SuggestIn = z.object({
  place: z.string().min(2).max(80),
  next: z.string().max(80).optional(),
  mode: z.string().max(20).optional(),
  days: z.number().min(0).max(30).optional(),
});

async function suggest(body: unknown) {
  const i = SuggestIn.parse(body);
  const key = `s:${i.place.toLowerCase()}|${(i.next ?? "").toLowerCase()}|${i.mode ?? ""}`;
  const hit = cached<{ data: unknown; source: string }>(key);
  if (hit) return { ...hit, cached: true };
  const { data, provider } = await chatJSON({
    maxTokens: 550,
    validate: (x) => SuggestionSchema.parse(x),
    messages: [
      {
        role: "system",
        content:
          'You are a concise travel guide for group trips. Reply ONLY JSON: {"summary":1 sentence,"bestTime":"when to visit / ideal stay","mustSee":[{"name","why"}] (4),"food":[{"name","why"}] (3 local dishes or famous eateries),"tips":[2 short practical tips],"alongTheWay":[{"name","why"}] (up to 2 worthwhile stops between this place and the next one, only if a next place is given)}. Keep each "why" under 15 words.',
      },
      {
        role: "user",
        content: `Place: ${i.place}.${i.days ? ` Staying ~${i.days} day(s).` : ""}${i.next ? ` Next stop: ${i.next}${i.mode ? ` by ${i.mode}` : ""}.` : ""}`,
      },
    ],
  });
  const out = { data, source: provider };
  remember(key, out);
  return out;
}

// Small, already-aggregated numbers computed by the app (lib/insights.ts). ~250 tokens in, ≤380 out.
const InsightsIn = z.object({
  hash: z.string().max(20),
  data: z.object({
    currency: z.string().length(3),
    avgPerDay: z.number(),
    vsGroupAverage: z.number(),
    categoriesPct: z.record(z.string().max(20), z.number()),
    trips: z
      .array(
        z.object({
          name: z.string().max(40),
          route: z.string().max(120),
          days: z.number(),
          people: z.number(),
          myShare: z.number(),
          groupAvgShare: z.number(),
          topCategory: z.string().max(20).nullable(),
          biggest: z.string().max(60).nullable(),
        }),
      )
      .max(5),
    notes: z.array(z.string().max(60)).max(8),
  }),
});

async function insights(body: unknown) {
  const i = InsightsIn.parse(body);
  const key = `i:${i.hash}`;
  const hit = cached<{ data: unknown; source: string }>(key);
  if (hit) return { ...hit, cached: true };
  const { data, provider } = await chatJSON({
    maxTokens: 380,
    validate: (x) => InsightsSchema.parse(x),
    messages: [
      {
        role: "system",
        content:
          'You are a friendly travel-budget coach. Use ONLY the numbers given; never invent or recalculate amounts. Reply ONLY JSON: {"summary":"2 short sentences on how this person spends on trips","spending":[up to 3 specific, practical tips to spend less or smarter, citing their category % or vs-group figure],"lastTrip":"1-2 sentences recapping their most recent trip","nextTrips":[3 {"place","why"} ideas for a next trip that fit their style, budget per day and usual group size; why under 18 words]}. vsGroupAverage 1.2 means they consumed 20% more than the average member.',
      },
      { role: "user", content: JSON.stringify(i.data) },
    ],
  });
  const out = { data, source: provider };
  remember(key, out);
  return out;
}

// Chat about the user's trip(s). The app packs a compact text summary (computed exactly by the app)
// and the recent messages. Capped in size so one question costs at most ~1.5k tokens.
const ChatIn = z.object({
  context: z.string().max(9000),
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(800) }))
    .min(1)
    .max(12),
});
const ChatOut = z.object({ reply: z.string().min(1).max(6000) });

async function chat(body: unknown) {
  const i = ChatIn.parse(body);
  if (i.messages.at(-1)?.role !== "user") {
    throw new BadRequest("The last message must be a question");
  }
  const { data, provider } = await chatJSON({
    maxTokens: 900,
    validate: (x) => ChatOut.parse(x),
    messages: [
      {
        role: "system",
        content: `You are TripSplit's friendly travel assistant inside a group-trip app. Answer the user's questions about their trip(s) using the TRIP DATA below, and general travel questions from your own knowledge. All amounts in the data are exact and calculated by the app: quote them, never recalculate balances or invent amounts; if asked to do maths on money, point to the numbers given. Be practical and specific; keep it under 250 words. Format the reply in Markdown: **bold** for place names and key facts, "- " bullet lists, "###" small headings when covering several stops, and links as [Place name](url). For a place, link Google Maps as https://www.google.com/maps/search/?api=1&query=Place+Name+City. Reply ONLY JSON: {"reply": string}.\n\nTRIP DATA:\n${i.context}`,
      },
      ...i.messages.map((m) => ({
        role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
        content: m.content,
      })),
    ],
  });
  return { data, source: provider };
}
