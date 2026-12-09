"use client";

import { doc, writeBatch } from "firebase/firestore";
import { generateKeyBetween } from "fractional-indexing";
import { nanoid } from "nanoid";
import { firestore } from "@/lib/firebase";
import {
  type Category,
  type ChecklistItem,
  type Expense,
  type Leg,
  type Member,
  type Message,
  type Settlement,
  type Stop,
} from "@/lib/domain";
import { createTrip, memberColor, startOfDay, type Actor } from "./ops";
import { EXAMPLES } from "./example-trips";
import { ME, type ExampleSpec, type When } from "./examples-data";

export { EXAMPLES };
export type { ExampleSpec };

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;
/** The name the visitor plays in every example trip (the admin). */
const VISITOR_NAME = "Aman";
/** How much of the quoted message a reply preview keeps. */
const REPLY_SNIPPET_CHARS = 60;

type MessageSpec = ExampleSpec["messages"][number];
type ExpenseSpec = ExampleSpec["expenses"][number];

/** Shared context for turning one example's compact spec into Firestore documents. */
interface Build {
  x: ExampleSpec;
  actorUid: string;
  now: number;
  /** Timestamp for a trip-relative [day, hour, minute]. */
  at: (w: When) => number;
  /** Member id for a spec id (the visitor's placeholder becomes their uid). */
  id: (p: string) => string;
}

/** The Firestore expense for one example expense. */
function exampleExpense(b: Build, e: ExpenseSpec): Omit<Expense, "id"> {
  const { x, actorUid, now, at, id } = b;
  return {
    title: e.title,
    amount: e.amount,
    currency: e.currency ?? x.currency,
    fxRate: e.fxRate ?? 1,
    category: e.category,
    spentAt: at(e.at),
    paidBy: id(e.paidBy),
    splitType: e.split ?? "equal",
    participants: e.parts.map((p) =>
      typeof p === "string" ? { memberId: id(p) } : { memberId: id(p[0]), value: p[1] },
    ),
    isFixed: e.fixed ?? false,
    stopId: e.stop ?? null,
    notes: e.notes ?? "",
    createdBy: actorUid,
    createdAt: now,
    updatedAt: now,
    updatedBy: actorUid,
    version: 1,
    deletedAt: null,
  };
}

function messageKind(spec: MessageSpec): "poll" | "bill" | "text" {
  if (spec.poll) return "poll";
  return spec.bill ? "bill" : "text";
}

/** The quoted-message preview for a reply (nothing when the message is not a reply or its target is unknown). */
function replyTo(m: MessageSpec, x: ExampleSpec, names: Record<string, string>, ids: string[]) {
  const target = m.reply === undefined ? undefined : x.messages[m.reply];
  const id = m.reply === undefined ? undefined : ids[m.reply];
  if (!target || id === undefined) return {};
  return {
    replyTo: {
      id,
      authorName: names[target.by] ?? target.by,
      snippet: (target.text ?? "").slice(0, REPLY_SNIPPET_CHARS),
    },
  };
}

/** The Firestore message for one example chat message (`ids` are the ids of earlier messages, for replies). */
function exampleMessage(
  b: Build,
  m: MessageSpec,
  names: Record<string, string>,
  ids: string[],
): Omit<Message, "id"> {
  const { x, actorUid, at, id } = b;
  return {
    scope: "group",
    section: m.section ?? "general",
    dmUids: null,
    // Friends in the example have no account: their messages carry a placeholder uid that matches no one.
    authorUid: m.by === ME ? actorUid : `demo:${m.by}`,
    authorId: id(m.by),
    authorName: names[m.by] ?? m.by,
    at: at(m.at),
    kind: messageKind(m),
    ...(m.text ? { text: m.text } : {}),
    ...(m.pinned ? { pinned: true } : {}),
    ...replyTo(m, x, names, ids),
    ...(m.poll
      ? {
          poll: {
            question: m.poll.question,
            options: m.poll.options.map((t, k) => ({ id: `o${k + 1}`, text: t })),
          },
          votes: Object.fromEntries(
            Object.entries(m.poll.votes).map(([who, k]) => [id(who), `o${k + 1}`]),
          ),
        }
      : {}),
    ...(m.bill
      ? {
          bill: {
            title: m.bill.title,
            total: m.bill.total,
            paidBy: id(m.bill.paidBy),
            spentAt: at(m.bill.at),
            category: "food" satisfies Category,
            expenseId: null,
            remainder: "payer" as const,
          },
          claims: Object.fromEntries(
            Object.entries(m.bill.claims).map(([who, [amount, items]]) => [
              id(who),
              { amount, items, at: at(m.at) },
            ]),
          ),
        }
      : {}),
  };
}

/** Creates the visitor's own copy of an example trip (they play Aman, the admin). */
export async function createExampleTrip(actor: Actor, key: string): Promise<string> {
  const x = EXAMPLES.find((e) => e.key === key);
  if (!x) throw new Error("Unknown example");
  const tz = x.timeZone;
  const today = new Date();
  const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: tz });
  const startDate = ymd(new Date(today.getTime() - x.startedDaysAgo * DAY_MS));
  const endDate = ymd(new Date(today.getTime() + (x.days - 1 - x.startedDaysAgo) * DAY_MS));
  const day0 = startOfDay(startDate, tz);
  const now = Date.now();
  // Nothing in the example happens in the future, so "today" never shows messages from later on.
  const at = ([d, h, m = 0]: When) =>
    Math.min(day0 + (d - 1) * DAY_MS + h * HOUR_MS + m * MINUTE_MS, now - MINUTE_MS * (10 + d));
  const id = (p: string) => (p === ME ? actor.uid : p);
  const b: Build = { x, actorUid: actor.uid, now, at, id };
  const first = x.stops[0];
  const last = x.stops.at(-1);
  if (!first || !last) throw new Error(`Example "${x.name}" needs at least one stop`);

  const tripId = await createTrip(
    { uid: actor.uid, name: VISITOR_NAME },
    {
      name: x.name,
      origin: first.name,
      destination: last.name,
      startDate,
      endDate,
      baseCurrency: x.currency,
      timeZone: tz,
      joinPolicy: "approval",
      budget: x.budget,
      coverEmoji: x.emoji,
      originPlace: { lat: first.lat, lng: first.lng, label: first.place },
      destinationPlace: { lat: last.lat, lng: last.lng, label: last.place },
    },
    { isDemo: true, joinedAt: day0, skipStops: true },
  );

  const db = firestore();
  const batch = writeBatch(db);
  const ref = (c: string, docId: string) => doc(db, "trips", tripId, c, docId);

  x.people.forEach((p, i) => {
    const m: Omit<Member, "id"> = {
      uid: null,
      name: p.name,
      role: "member",
      color: memberColor(i + 1),
      periods: [{ joinedAt: p.join ? at(p.join) : day0, leftAt: p.leave ? at(p.leave) : null }],
      createdAt: now + i + 1,
    };
    batch.set(ref("members", p.id), m);
  });

  let pos: string | null = null;
  for (const s of x.stops) {
    pos = generateKeyBetween(pos, null);
    const st: Omit<Stop, "id"> = {
      name: s.name,
      place: s.place,
      lat: s.lat,
      lng: s.lng,
      position: pos,
      arriveAt: s.arrive ? at(s.arrive) : null,
      departAt: s.depart ? at(s.depart) : null,
      notes: s.notes,
      skippedBy: [],
      version: 1,
      updatedAt: now,
      updatedBy: actor.uid,
    };
    batch.set(ref("stops", s.id), st);
  }
  for (const [i, mode] of x.modes.entries()) {
    const from = x.stops[i];
    const to = x.stops[i + 1];
    if (!from || !to) {
      throw new Error(`Example "${x.name}" has a travel mode with no stops to join`);
    }
    const l: Omit<Leg, "id"> = {
      fromId: from.id,
      toId: to.id,
      mode,
      updatedAt: now,
      updatedBy: actor.uid,
    };
    batch.set(ref("legs", `${from.id}__${to.id}`), l);
  }

  for (const e of x.expenses) batch.set(ref("expenses", e.id), exampleExpense(b, e));

  const names: Record<string, string> = {
    [ME]: VISITOR_NAME,
    ...Object.fromEntries(x.people.map((p) => [p.id, p.name])),
  };
  const ids: string[] = [];
  x.messages.forEach((m, i) => {
    const msgId = `msg_${String(i + 1).padStart(2, "0")}`;
    ids.push(msgId);
    batch.set(ref("messages", msgId), exampleMessage(b, m, names, ids));
  });

  if (x.pending) {
    const pay: Omit<Settlement, "id"> = {
      from: x.pending.from,
      to: actor.uid,
      amount: x.pending.amount,
      paidAt: at(x.pending.at),
      method: "upi",
      status: "pending",
      payerNote: x.pending.note,
      receiverNote: null,
      confirmedAt: null,
      confirmedBy: null,
      createdBy: actor.uid,
    };
    batch.set(ref("settlements", "p_pending"), pay);
  }

  x.checklist.forEach(([text, kind, done, assignee], i) => {
    const c: Omit<ChecklistItem, "id"> = {
      text,
      kind,
      done,
      doneBy: done && assignee ? id(assignee) : null,
      assignee: assignee ? id(assignee) : null,
      createdBy: actor.uid,
      createdAt: now + i,
    };
    batch.set(ref("checklist", `c_${i}`), c);
  });

  batch.update(doc(db, "trips", tripId), { status: "active" });
  batch.set(doc(db, "trips", tripId, "activity", nanoid(12)), {
    actorUid: actor.uid,
    actorName: "TripSplit",
    type: "demo",
    summary: x.activity,
    at: now + 10,
  });
  await batch.commit();
  return tripId;
}
