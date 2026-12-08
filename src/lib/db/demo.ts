"use client";

import { doc, writeBatch } from "firebase/firestore";
import { generateKeyBetween } from "fractional-indexing";
import { nanoid } from "nanoid";
import { firestore } from "@/lib/firebase";
import { type ChecklistItem, type Expense, type Leg, type Member, type Message, type Settlement, type Stop, type TravelMode } from "@/lib/domain";
import { createTrip, memberColor, startOfDay, type Actor } from "./ops";

/**
 * One-click demo = the exact sample scenario from the problem statement (PDF §9).
 * Every visitor gets their own private copy, so evaluators can edit freely.
 * The visitor plays Aman (the admin who created the trip).
 *
 * Expected result (verified by unit tests): Karan → Aman ₹2,900 · Riya → Aman ₹1,700 · Neha → Aman ₹300.
 */
export async function createDemoTrip(actor: Actor): Promise<string> {
  const tz = "Asia/Kolkata";
  const today = new Date();
  const ymd = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: tz });
  const start = new Date(today.getTime() - 5 * 86_400_000);
  const startDate = ymd(start);
  const endDate = ymd(today);
  const day0 = startOfDay(startDate, tz);
  const at = (day: number, hour: number, min = 0) => day0 + (day - 1) * 86_400_000 + hour * 3_600_000 + min * 60_000;

  const tripId = await createTrip(
    { uid: actor.uid, name: "Aman" },
    {
      name: "Rajasthan Trip",
      origin: "Delhi",
      destination: "Udaipur",
      startDate,
      endDate,
      baseCurrency: "INR",
      timeZone: tz,
      joinPolicy: "approval",
      budget: 3000000,
      coverEmoji: "🐪",
      originPlace: { lat: 28.6139, lng: 77.209, label: "Delhi, India" },
      destinationPlace: { lat: 24.5854, lng: 73.7125, label: "Udaipur, Rajasthan, India" },
    },
    { isDemo: true, joinedAt: at(1, 6), skipStops: true },
  );

  const db = firestore();
  const batch = writeBatch(db);
  const now = Date.now();
  const ref = (c: string, id: string) => doc(db, "trips", tripId, c, id);

  // Members who are not using the app in the demo (they could claim their spot via the invite link).
  const people: { id: string; name: string; joinedAt: number; color: string }[] = [
    { id: "m_riya", name: "Riya", joinedAt: at(1, 6), color: memberColor(1) },
    { id: "m_karan", name: "Karan", joinedAt: at(1, 6), color: memberColor(2) },
    { id: "m_neha", name: "Neha", joinedAt: at(4, 9, 30), color: memberColor(3) }, // joins on Day 4
  ];
  for (const p of people) {
    const m: Omit<Member, "id"> = {
      uid: null,
      name: p.name,
      role: "member",
      color: p.color,
      periods: [{ joinedAt: p.joinedAt, leftAt: null }],
      createdAt: now + people.indexOf(p) + 1,
    };
    batch.set(ref("members", p.id), m);
  }

  // Replace the default 2-stop route with Delhi → Jaipur → Ajmer → Pushkar → Udaipur.
  // (Ajmer was "added on Day 3 between Jaipur and Pushkar".)
  const stops: { id: string; name: string; place: string; lat: number; lng: number; arrive: number | null; depart: number | null; notes: string }[] = [
    {
      id: "s_delhi",
      name: "Delhi",
      place: "Delhi, India",
      lat: 28.6139,
      lng: 77.209,
      arrive: null,
      depart: at(1, 6),
      notes: "Meet at New Delhi station, 5:45 AM. Shatabdi to Jaipur.",
    },
    {
      id: "s_jaipur",
      name: "Jaipur",
      place: "Jaipur, Rajasthan, India",
      lat: 26.9124,
      lng: 75.7873,
      arrive: at(1, 10, 30),
      depart: at(3, 9),
      notes: "Hotel near Hawa Mahal. Amber Fort on Day 2 morning.",
    },
    {
      id: "s_ajmer",
      name: "Ajmer",
      place: "Ajmer, Rajasthan, India",
      lat: 26.4499,
      lng: 74.6399,
      arrive: at(3, 11, 30),
      depart: at(3, 16),
      notes: "Added on Day 3. Ajmer Sharif Dargah.",
    },
    {
      id: "s_pushkar",
      name: "Pushkar",
      place: "Pushkar, Rajasthan, India",
      lat: 26.4897,
      lng: 74.5511,
      arrive: at(3, 17),
      depart: at(5, 8),
      notes: "Sunset at Savitri Temple. Neha joins here on Day 4.",
    },
    {
      id: "s_udaipur",
      name: "Udaipur",
      place: "Udaipur, Rajasthan, India",
      lat: 24.5854,
      lng: 73.7125,
      arrive: at(5, 15),
      depart: null,
      notes: "Lake Pichola boat ride.",
    },
  ];
  let pos: string | null = null;
  for (const s of stops) {
    pos = generateKeyBetween(pos, null);
    const st: Omit<Stop, "id"> = {
      name: s.name,
      place: s.place,
      lat: s.lat,
      lng: s.lng,
      position: pos,
      arriveAt: s.arrive,
      departAt: s.depart,
      notes: s.notes,
      skippedBy: [],
      version: 1,
      updatedAt: now,
      updatedBy: actor.uid,
    };
    batch.set(ref("stops", s.id), st);
  }
  const modes: TravelMode[] = ["train", "car", "car", "bus"];
  for (const [i, from] of stops.entries()) {
    const to = stops[i + 1];
    const mode = modes[i];
    if (!to || !mode) continue; // the last stop has no leg after it
    const l: Omit<Leg, "id"> = { fromId: from.id, toId: to.id, mode, updatedAt: now, updatedBy: actor.uid };
    batch.set(ref("legs", `${from.id}__${to.id}`), l);
  }

  const exp = (
    id: string,
    e: Partial<Expense> & Pick<Expense, "title" | "amount" | "category" | "spentAt" | "paidBy" | "participants">,
  ): [string, Omit<Expense, "id">] => [
    id,
    {
      currency: "INR",
      fxRate: 1,
      splitType: "equal",
      isFixed: false,
      stopId: null,
      notes: "",
      createdBy: actor.uid,
      createdAt: now,
      updatedAt: now,
      updatedBy: actor.uid,
      version: 1,
      deletedAt: null,
      ...e,
    },
  ];
  const everyoneThen = (ids: string[]) => ids.map((memberId) => ({ memberId }));
  const expenses = [
    exp("e_hotel", {
      title: "Jaipur hotel booking (2 nights)",
      amount: 900000,
      category: "stay",
      spentAt: at(1, 12),
      paidBy: actor.uid,
      participants: everyoneThen([actor.uid, "m_riya", "m_karan"]),
      isFixed: true,
      stopId: "s_jaipur",
      notes: "Pre-booked fixed cost",
    }),
    exp("e_dinner", {
      title: "Dinner at Chokhi Dhani",
      amount: 240000,
      category: "food",
      spentAt: at(2, 20, 30),
      paidBy: "m_riya",
      participants: everyoneThen([actor.uid, "m_riya", "m_karan"]),
      stopId: "s_jaipur",
    }),
    exp("e_scooter", {
      title: "Scooter rental",
      amount: 120000,
      category: "transport",
      spentAt: at(4, 11),
      paidBy: "m_karan",
      participants: everyoneThen([actor.uid, "m_riya", "m_karan", "m_neha"]),
      stopId: "s_pushkar",
    }),
  ];
  for (const [id, e] of expenses) batch.set(ref("expenses", id), e);
  // ---- Chat, polls, a bill post, a pending payment and a checklist, so every feature has something to show.
  const me = actor.uid;
  const who: Record<string, string> = { [me]: "Aman", m_riya: "Riya", m_karan: "Karan", m_neha: "Neha" };
  let mi = 0;
  const msg = (authorId: string, atMs: number, section: string, m: Partial<Message>) => {
    const id = `msg_${String(++mi).padStart(2, "0")}`;
    const data: Omit<Message, "id"> = {
      scope: "group",
      section,
      dmUids: null,
      // Offline friends have no account: their demo messages get a placeholder uid that matches no one.
      authorUid: authorId === me ? me : `demo:${authorId}`,
      authorId,
      authorName: who[authorId] ?? authorId,
      at: atMs,
      kind: "text",
      ...m,
    };
    batch.set(ref("messages", id), data);
    return id;
  };
  const welcome = msg("m_riya", at(1, 6, 5), "general", {
    text: "Welcome to the Rajasthan trip! 🐪 Post bills here, and tap “I had this” on a bill to claim your part.",
    pinned: true,
  });
  msg(me, at(1, 6, 9), "general", {
    text: "Hotel in Jaipur is booked and added as an expense ✅",
    replyTo: { id: welcome, authorName: "Riya", snippet: "Welcome to the Rajasthan trip! 🐪" },
  });
  msg("m_karan", at(4, 19), "general", {
    kind: "poll",
    poll: {
      question: "Last dinner in Udaipur?",
      options: [
        { id: "o1", text: "Ambrai (lake view)" },
        { id: "o2", text: "Street food at Hathi Pol" },
        { id: "o3", text: "Hotel rooftop" },
      ],
    },
    votes: { m_riya: "o1", m_karan: "o2", m_neha: "o1" },
  });
  msg("m_riya", at(4, 21), "general", {
    kind: "bill",
    text: "Lassi and snacks by Pushkar lake. Tap “I had this” and type your part!",
    bill: { title: "Lassi & snacks, Pushkar", total: 64000, paidBy: "m_riya", spentAt: at(4, 20, 30), category: "food", expenseId: null, remainder: "payer" },
    claims: {
      m_riya: { amount: 18000, items: "Mango lassi, kachori", at: at(4, 21, 2) },
      m_karan: { amount: 22000, items: "2 lassis, samosa", at: at(4, 21, 5) },
    },
  });
  msg("m_neha", at(4, 9, 35), "travel", { text: "Taking the 7 AM bus from Ajmer, reaching Pushkar around 9:30 🚌" });
  msg("m_karan", at(3, 10), "travel", { text: "Ajmer → Pushkar is only ~30 min by car. We can leave Ajmer by 4 PM and still catch the sunset." });
  msg("m_neha", at(5, 9), "payments", { text: "Sent ₹300 for the scooter on UPI. Aman, please confirm when you see it 🙏" });
  // More everyday chat, so the group chat looks lived-in.
  msg("m_karan", at(1, 6, 20), "general", { text: "On the Shatabdi! Window seats 🚆" });
  msg("m_riya", at(1, 10, 45), "travel", { text: "Reached Jaipur. Hotel is a 10 min walk from Hawa Mahal." });
  const amber = msg("m_karan", at(1, 19), "travel", { text: "Amber Fort opens at 8. Leave the hotel by 7:30 tomorrow?" });
  msg(me, at(1, 19, 5), "travel", {
    text: "Yes, and the elephant ride is a no from me 🙅",
    replyTo: { id: amber, authorName: "Karan", snippet: "Amber Fort opens at 8. Leave the hotel by 7:30 tomorrow?" },
  });
  msg("m_riya", at(2, 9, 30), "general", { text: "Amber Fort views are unreal 🏰" });
  msg("m_karan", at(2, 13), "general", { text: "Lunch at LMB, try the ghewar!" });
  msg("m_riya", at(2, 20, 45), "payments", { text: "Chokhi Dhani dinner is on me, added it ✅" });
  msg("m_karan", at(3, 8, 45), "travel", { text: "Change of plan: let's add Ajmer between Jaipur and Pushkar. It's on the way." });
  msg(me, at(3, 8, 50), "travel", { text: "Done, added Ajmer as a stop. The route and map updated for everyone." });
  msg("m_riya", at(3, 12, 30), "general", { text: "The Dargah was so peaceful 🙏" });
  msg("m_karan", at(3, 18, 30), "general", { text: "Sunset from Savitri Temple 🌅 worth the climb" });
  msg("m_neha", at(4, 9, 40), "general", { text: "Hi all! Just joined in Pushkar 👋 Only add me to things from today." });
  msg("m_riya", at(4, 9, 45), "general", { text: "Welcome Neha! The app already leaves you out of the Jaipur costs." });
  msg("m_karan", at(4, 11, 10), "payments", { text: "Scooter rental for all 4 of us, ₹1,200. Added." });
  msg("m_neha", at(4, 18), "travel", { text: "Camel safari at the dunes tomorrow morning before we leave?" });
  msg(me, at(5, 8, 15), "travel", { text: "Bus to Udaipur leaves at 8:30. See you at the stand!" });
  msg("m_riya", at(5, 16), "general", { text: "Udaipur! Lake Pichola boat ride at 5 🚤" });
  msg("m_karan", at(2, 21, 30), "exp:e_dinner", { text: "Was the tip included in this?" });
  msg("m_riya", at(2, 21, 40), "exp:e_dinner", { text: "Yes, 10% tip is in the ₹2,400." });

  // Neha says she paid her ₹300: it waits for Aman (you) to confirm, and doesn't count until then.
  const pay: Omit<Settlement, "id"> = {
    from: "m_neha",
    to: me,
    amount: 30000,
    paidAt: at(5, 9),
    method: "upi",
    status: "pending",
    payerNote: "Scooter share, sent on UPI",
    receiverNote: null,
    confirmedAt: null,
    confirmedBy: null,
    createdBy: me,
  };
  batch.set(ref("settlements", "p_neha"), pay);

  const list: [string, ChecklistItem["kind"], boolean, string | null][] = [
    ["Power bank and chargers", "packing", true, me],
    ["Sunscreen and caps", "packing", false, "m_riya"],
    ["Book the Lake Pichola boat ride", "todo", false, "m_karan"],
    ["Print hotel vouchers", "todo", true, me],
  ];
  list.forEach(([text, kind, done, assignee], i) => {
    const c: Omit<ChecklistItem, "id"> = { text, kind, done, doneBy: done ? assignee : null, assignee, createdBy: me, createdAt: now + i };
    batch.set(ref("checklist", `c_${i}`), c);
  });

  batch.update(doc(db, "trips", tripId), { status: "active" });
  batch.set(doc(db, "trips", tripId, "activity", nanoid(12)), {
    actorUid: actor.uid,
    actorName: "TripSplit",
    type: "demo",
    summary: "set up this demo from the sample scenario: Delhi → Jaipur → Ajmer → Pushkar → Udaipur, Neha joins on Day 4",
    at: now + 10,
  });
  await batch.commit();
  return tripId;
}
