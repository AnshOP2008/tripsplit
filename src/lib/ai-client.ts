"use client";

import type { Category } from "@/lib/domain";
import { auth } from "@/lib/firebase";
import { isPositive } from "@/lib/money";
import type { Suggestion } from "@/lib/ai/schemas";
import {
  isArrayOf,
  isNamedReason,
  isOptionalString,
  isPlaceReason,
  isRecord,
  isString,
} from "@/lib/guards";

/** Longest chat line the local parser reads, and longest OCR text scanned for a total. */
const MAX_PARSE_CHARS = 500;
const MAX_OCR_CHARS = 20_000;

export interface ParsedExpense {
  title?: string | undefined;
  amount?: number | undefined;
  currency?: string | undefined;
  category?: string | undefined;
  paidBy?: string | undefined;
  splitWith?: string[] | undefined;
  date?: string | undefined;
  notes?: string | undefined;
}

const today = () => new Date().toLocaleDateString("en-CA");

const CATEGORY_WORDS: [Category, RegExp][] = [
  ["stay", /\b(hotel|hostel|stay|room|airbnb|homestay|resort|lodge|booking)\b/i],
  [
    "food",
    /\b(dinner|lunch|breakfast|food|snacks?|cafe|coffee|tea|chai|drinks?|restaurant|meal|thali|dhaba|pizza|biryani)\b/i,
  ],
  [
    "transport",
    /\b(cab|taxi|uber|ola|auto|bus|train|flight|fuel|petrol|diesel|toll|parking|scooter|bike|rental|metro|ferry|ticket to)\b/i,
  ],
  ["activities", /\b(entry|tickets?|museum|fort|tour|safari|boat|activity|show|guide|park)\b/i],
  ["shopping", /\b(shopping|souvenirs?|market|clothes|gift)\b/i],
];

/**
 * Rule-based parser, tried BEFORE calling any AI so common phrasings cost no API quota:
 *   "Riya paid 2400 for dinner, split all"   "I paid ₹1200 scooter split between me, Karan and Neha"
 */
export function ruleParse(text: string, members: string[], me: string): ParsedExpense | null {
  // Chat lines are short; the cap keeps every pattern below linear in practice.
  const trimmed = text.trim().slice(0, MAX_PARSE_CHARS);
  const amt = pickAmount(trimmed);
  if (!amt) return null;
  let amount = Number((amt[1] ?? "").replace(/,/g, ""));
  if (/\d\s*k\b/i.test(amt[0])) amount *= 1000;
  if (!isPositive(amount)) return null;
  const out: ParsedExpense = { amount };
  const currency = currencyMark(trimmed, amt);
  if (currency) out.currency = currency;
  const payer = trimmed.match(/^(\w+)\s+(?:paid|spent|bought|gave)/i);
  if (payer) out.paidBy = payerName((payer[1] ?? "").toLowerCase(), members);
  const forMatch = trimmed.match(
    /\bfor\s+(?:the\s+)?([a-z][\w\s'-]{1,40}?)(?:[,.]|\s+split|\s+between|\s+among|\s+with|$)/i,
  );
  if (forMatch) out.title = capitalise((forMatch[1] ?? "").trim());
  const splitWith = splitNames(trimmed.toLowerCase(), members, me);
  if (splitWith) out.splitWith = splitWith;
  const category = CATEGORY_WORDS.find(([, re]) => re.test(trimmed));
  if (category) {
    out.category = category[0];
    // "450 dinner" has no "for …", so the category word becomes the title.
    out.title ??= capitalise(trimmed.match(category[1])?.[0] ?? category[0]);
  }
  if (/\byesterday\b/i.test(trimmed)) {
    out.date = new Date(Date.now() - 86_400_000).toLocaleDateString("en-CA");
  }
  // Confident enough to skip AI only if we got an amount and a title.
  return out.title ? out : null;
}

/** The mark before the number ("$40") or the word after it ("40 usd", "40 euros"); rupees otherwise. */
function currencyMark(text: string, amt: RegExpMatchArray): "USD" | "EUR" | undefined {
  const after =
    text.slice((amt.index ?? 0) + amt[0].length).match(/^\s*(?:usd|dollars?|eur|euros?)\b/i)?.[0] ??
    "";
  const mark = amt[0] + after;
  if (/€|eur/i.test(mark)) return "EUR";
  if (/\$|usd|dollar/i.test(mark)) return "USD";
  return undefined;
}

/** "I paid" and "me paid" mean the speaker; otherwise the member whose name the first word matches. */
function payerName(word: string, members: string[]): string | undefined {
  if (word === "i" || word === "me") return "me";
  return members.find((member) => word.includes(member.toLowerCase()));
}

/** Who shares the cost: "split with all" → everyone; "between Riya and me" → those names. */
function splitNames(lower: string, members: string[], me: string): string[] | undefined {
  const split = lower.match(/(?:split|between|among|with)\s+(.+)$/);
  if (!split) return undefined;
  const [, who = ""] = split;
  if (/\b(all|everyone|everybody|group)\b/.test(who)) return ["all"];
  const names = members.filter((member) => who.includes(member.toLowerCase()));
  if (/\b(me|myself|i)\b/.test(who) && me) names.push(me);
  return names.length ? [...new Set(names)] : undefined;
}

/**
 * The number that is the price. A number with a currency mark or "k" wins; otherwise the first
 * number that isn't a day, night, head or time count ("Day 2 dinner 2400" → 2400, not 2).
 */
function pickAmount(text: string): RegExpMatchArray | null {
  const all = [
    ...text.matchAll(
      /(?:(?<![a-z])(?:₹|rs\.?|inr|\$|usd|€|eur))?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(?:k\b)?/gi,
    ),
  ];
  const isCount = (found: RegExpMatchArray) =>
    /(?:\b(?:day|night|room|seat|table|no\.?)|#)\s*$/i.test(text.slice(0, found.index)) ||
    /^\s*(?:people|persons?|pax|adults?|kids|nights?|days?|hrs?|hours?|am|pm)\b/i.test(
      text.slice((found.index ?? 0) + found[0].length),
    );
  const marked = all.find((found) => /₹|rs|inr|\$|usd|€|eur|\d\s*k\b/i.test(found[0]));
  return marked ?? all.find((found) => !isCount(found)) ?? null;
}

function capitalise(word: string) {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** POST to the AI route with the user's Firebase ID token (the route refuses anonymous callers). */
export async function aiFetch(task: string, body: unknown): Promise<Response> {
  const token = await auth()
    .currentUser?.getIdToken()
    .catch(() => undefined);
  return fetch(`/api/ai/${task}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

async function post<T>(task: string, payload: unknown): Promise<T> {
  const response = await aiFetch(task, payload);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `AI request failed (${response.status})`);
  return body as T;
}

export async function parseExpenseText(
  text: string,
  members: string[],
  currency: string,
  me: string,
): Promise<{ data: ParsedExpense; source: string }> {
  const local = ruleParse(text, members, me);
  if (local) return { data: local, source: "rules" };
  try {
    return await post("parse", { text, members, currency, me, today: today() });
  } catch (error) {
    // Last resort: at least take the amount.
    const numberMatch = text.match(/\d[\d,]*(?:\.\d+)?/);
    if (numberMatch) {
      return {
        data: {
          amount: Number(numberMatch[0].replace(/,/g, "")),
          title: text.replace(numberMatch[0], "").trim().slice(0, 40) || undefined,
        },
        source: "rules",
      };
    }
    throw error;
  }
}

/** Downscale to keep uploads small and fast (also saves AI tokens). */
async function toDataUrl(file: File, max = 1280): Promise<string> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.8);
}

export async function scanReceipt(
  file: File,
  currency: string,
): Promise<{ data: ParsedExpense; source: string }> {
  const image = await toDataUrl(file);
  try {
    return await post("receipt", { image, currency, today: today() });
  } catch {
    // Offline / AI unavailable: read the text on the device with Tesseract and pick the total.
    const { recognize } = await import("tesseract.js");
    const { data } = await recognize(image, "eng");
    const parsed = totalFromText(data.text);
    if (!parsed.amount) throw new Error("Couldn't find a total on the receipt");
    return { data: parsed, source: "ocr" };
  }
}

/** Find the grand total in OCR text: prefer lines with "total", else the largest amount. */
export function totalFromText(text: string): ParsedExpense {
  const lines = text
    .slice(0, MAX_OCR_CHARS)
    .split(/\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const num = (line: string) =>
    [...line.matchAll(/\d[\d,]*(?:\.\d{2})?/g)]
      .map((match) => match[0])
      .filter((digits) => digits.includes(".") || digits.length >= 3)
      .map((digits) => Number(digits.replace(/,/g, "")))
      .filter((n) => n > 0 && n < 1e7);
  const totalLine = [...lines]
    .reverse()
    .find(
      (line) => /grand\s*total|total|amount\s*due|net\s*payable/i.test(line) && num(line).length,
    );
  const amount = totalLine ? Math.max(...num(totalLine)) : Math.max(0, ...lines.flatMap(num));
  const title = lines.find((line) => /[a-z]{3,}/i.test(line))?.slice(0, 40);
  return { amount: amount || undefined, title };
}

export interface InsightsResult {
  summary: string;
  spending: string[];
  lastTrip: string;
  nextTrips: { place: string; why: string }[];
}

/** An insights answer as the server sends it and this device saves it. */
export function isInsightsResult(value: unknown): value is InsightsResult {
  return (
    isRecord(value) &&
    isString(value["summary"]) &&
    isArrayOf(value["spending"], isString) &&
    isString(value["lastTrip"]) &&
    isArrayOf(value["nextTrips"], isPlaceReason)
  );
}

/** A stop suggestion as the server sends it and the trip's AI cache stores it. */
export function isSuggestion(value: unknown): value is Suggestion {
  return (
    isRecord(value) &&
    isString(value["summary"]) &&
    isOptionalString(value["bestTime"]) &&
    isArrayOf(value["mustSee"], isNamedReason) &&
    isArrayOf(value["food"], isNamedReason) &&
    isArrayOf(value["tips"], isString) &&
    (value["alongTheWay"] === undefined || isArrayOf(value["alongTheWay"], isNamedReason))
  );
}

/** One AI call per click, and only when the numbers changed since the last answer (cached by hash). */
export async function fetchInsights(
  hash: string,
  data: unknown,
): Promise<{ data: InsightsResult; source: string; cached?: boolean }> {
  return post("insights", { hash, data });
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/** One AI call per question: the compact trip context plus the last few messages. */
export async function askTripAI(
  context: string,
  messages: ChatTurn[],
): Promise<{ data: { reply: string }; source: string }> {
  return post("chat", {
    context: context.slice(0, 9000),
    messages: messages
      .slice(-10)
      .map((message) => ({ role: message.role, content: message.content.slice(0, 800) })),
  });
}
