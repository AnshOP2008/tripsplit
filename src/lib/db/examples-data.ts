import type { Category, ChecklistItem, TravelMode } from "@/lib/domain";
import type { SplitType } from "@/lib/money";

/** [day of the trip (1 = first), hour, minute] in the trip's time zone. */
export type When = [number, number, number?];
/** Stands for the visitor (Aman) in the data below; replaced by their member id. */
export const ME = "me";

/** One example trip, written compactly: times are trip days, people are referred to by id. */
export interface ExampleSpec {
  key: string;
  name: string;
  emoji: string;
  tagline: string;
  highlights: string[];
  currency: string;
  timeZone: string;
  /** The trip started this many days ago (0 = today). */
  startedDaysAgo: number;
  days: number;
  budget: number;
  people: { id: string; name: string; join?: When; leave?: When }[];
  stops: { id: string; name: string; place: string; lat: number; lng: number; arrive?: When; depart?: When; notes: string }[];
  modes: TravelMode[];
  expenses: {
    id: string;
    title: string;
    amount: number;
    currency?: string;
    fxRate?: number;
    category: Category;
    at: When;
    paidBy: string;
    split?: SplitType;
    parts: (string | [string, number])[];
    stop?: string;
    fixed?: boolean;
    notes?: string;
  }[];
  messages: {
    by: string;
    at: When;
    section?: string;
    text?: string;
    pinned?: boolean;
    reply?: number; // index of an earlier message
    poll?: { question: string; options: string[]; votes: Record<string, number> };
    bill?: { title: string; total: number; paidBy: string; at: When; claims: Record<string, [number, string]> };
  }[];
  pending?: { from: string; amount: number; at: When; note: string };
  checklist: [string, ChecklistItem["kind"], boolean, string | null][];
  activity: string;
}

/** Example trips besides the PDF's Rajasthan scenario, each showing different features. */
export const EXAMPLES: ExampleSpec[] = [
  {
    key: "goa",
    name: "Goa Beach Week",
    emoji: "🏖️",
    tagline: "5 friends · Mumbai → Panaji → Baga → Palolem",
    highlights: ["Kabir leaves early on Day 3", "Exact split for scooters", "Parasailing for 3 of 5"],
    currency: "INR",
    timeZone: "Asia/Kolkata",
    startedDaysAgo: 3,
    days: 6,
    budget: 6000000,
    people: [
      { id: "m_ishaan", name: "Ishaan" },
      { id: "m_meera", name: "Meera" },
      { id: "m_kabir", name: "Kabir", leave: [3, 18] },
      { id: "m_tara", name: "Tara" },
    ],
    stops: [
      { id: "s_mumbai", name: "Mumbai", place: "Mumbai, Maharashtra, India", lat: 19.076, lng: 72.8777, depart: [1, 7], notes: "6:00 AM at T2. IndiGo 6E 5321." },
      { id: "s_panaji", name: "Panaji", place: "Panaji, Goa, India", lat: 15.4909, lng: 73.8278, arrive: [1, 8, 15], depart: [1, 13], notes: "Fontainhas walk and lunch, pick up scooters." },
      { id: "s_baga", name: "Baga", place: "Baga, Goa, India", lat: 15.5553, lng: 73.7517, arrive: [1, 14], depart: [4, 10], notes: "Villa near Baga beach. Saturday night market at Arpora." },
      { id: "s_palolem", name: "Palolem", place: "Palolem, Goa, India", lat: 15.01, lng: 74.0232, arrive: [4, 12, 30], notes: "Beach huts. Kayaking to Butterfly Beach." },
    ],
    modes: ["flight", "bike", "car"],
    expenses: [
      { id: "e_flights", title: "Flights Mumbai → Goa (5)", amount: 2250000, category: "transport", at: [1, 6], paidBy: ME, parts: [ME, "m_ishaan", "m_meera", "m_kabir", "m_tara"], fixed: true, notes: "Booked a month ago" },
      { id: "e_villa", title: "Villa in Baga (3 nights)", amount: 2400000, category: "stay", at: [1, 14], paidBy: "m_meera", parts: [ME, "m_ishaan", "m_meera", "m_kabir", "m_tara"], stop: "s_baga", fixed: true },
      { id: "e_scooters", title: "3 scooters for the week", amount: 450000, category: "transport", at: [1, 12, 30], paidBy: "m_ishaan", split: "exact", parts: [[ME, 100000], ["m_ishaan", 100000], ["m_meera", 100000], ["m_kabir", 50000], ["m_tara", 100000]], stop: "s_panaji", notes: "Kabir only needed his for 2 days" },
      { id: "e_shack", title: "Dinner at a beach shack", amount: 380000, category: "food", at: [1, 21], paidBy: "m_kabir", parts: [ME, "m_ishaan", "m_meera", "m_kabir", "m_tara"], stop: "s_baga" },
      { id: "e_para", title: "Parasailing at Calangute", amount: 450000, category: "activities", at: [2, 11], paidBy: "m_tara", parts: [ME, "m_tara", "m_ishaan"], stop: "s_baga", notes: "Meera and Kabir skipped it" },
      { id: "e_fort", title: "Fort Aguada entry + parking", amount: 60000, category: "activities", at: [2, 16], paidBy: ME, parts: [ME, "m_ishaan", "m_meera", "m_kabir", "m_tara"], stop: "s_baga" },
      { id: "e_market", title: "Arpora night market snacks", amount: 210000, category: "food", at: [2, 22], paidBy: "m_meera", parts: [ME, "m_ishaan", "m_meera", "m_kabir", "m_tara"], stop: "s_baga" },
      { id: "e_fuel", title: "Fuel for the scooters", amount: 90000, category: "transport", at: [3, 10], paidBy: "m_kabir", parts: [ME, "m_ishaan", "m_meera", "m_kabir", "m_tara"] },
      { id: "e_grocery", title: "Groceries for the villa", amount: 160000, category: "food", at: [3, 19], paidBy: "m_ishaan", parts: [ME, "m_ishaan", "m_meera", "m_tara"], stop: "s_baga", notes: "After Kabir left" },
      { id: "e_cab", title: "Cab Baga → Palolem", amount: 350000, category: "transport", at: [4, 10], paidBy: ME, parts: [ME, "m_ishaan", "m_meera", "m_tara"] },
    ],
    messages: [
      { by: "m_meera", at: [1, 5, 30], text: "Goa week is ON 🌴 Post every bill here, the app does the maths. Kabir, your flight back is Day 3 evening, right?", pinned: true },
      { by: "m_kabir", at: [1, 5, 40], text: "Yes 😢 leaving Day 3 at 6 PM. Don't add me to anything after that!", reply: 0 },
      { by: ME, at: [1, 6, 5], text: "Flights added as a fixed expense. Boarding in 20 min ✈️" },
      { by: "m_ishaan", at: [1, 12, 40], section: "travel", text: "Got 3 scooters in Panaji. Kabir only pays half since he leaves early, I set an exact split." },
      { by: "m_tara", at: [1, 13, 10], section: "travel", text: "Baga is 25 min from Panaji on the coastal road. Let's go before the afternoon heat." },
      { by: "m_meera", at: [1, 20, 30], text: "Sunset at Baga was unreal 🌅" },
      { by: "m_kabir", at: [1, 21, 30], text: "Paid for the shack dinner, it's in the app." },
      { by: "m_tara", at: [2, 9], section: "travel", poll: { question: "Day 2 plan?", options: ["Parasailing at Calangute", "Dudhsagar falls day trip", "Lazy villa day"], votes: { m_tara: 0, m_ishaan: 0, m_meera: 2, m_kabir: 2 } } },
      { by: ME, at: [2, 9, 15], section: "travel", text: "Parasailing wins with me. Meera and Kabir can chill at the villa and won't be charged for it." },
      { by: "m_tara", at: [2, 12], text: "Parasailing done 🪂 added for the 3 of us only." },
      { by: "m_meera", at: [2, 22, 30], section: "payments", bill: { title: "Night market drinks", total: 120000, paidBy: "m_meera", at: [2, 22, 20], claims: { m_meera: [30000, "Kokum soda, feni"], m_ishaan: [40000, "2 beers"], m_tara: [25000, "Mojito"] } }, text: "Drinks at the market. Tap “I had this” and put your part." },
      { by: "m_kabir", at: [3, 17, 30], text: "Off to the airport. Settling my share now, thanks guys ❤️" },
      { by: "m_kabir", at: [3, 17, 35], section: "payments", text: "Sent Aman ₹2,000 on UPI for my part. Please confirm 🙏" },
      { by: "m_ishaan", at: [3, 19, 30], section: "payments", text: "Groceries were after Kabir left, so only 4 of us split it." },
      { by: "m_tara", at: [4, 9], section: "travel", text: "Cab to Palolem booked for 10 AM. Huts are right on the beach 🛖" },
      { by: "m_meera", at: [4, 13], text: "Palolem is so quiet compared to Baga. Kayaking tomorrow?" },
    ],
    pending: { from: "m_kabir", amount: 200000, at: [3, 17, 35], note: "My share before leaving, UPI" },
    checklist: [
      ["Sunscreen SPF 50", "packing", true, "m_tara"],
      ["Driving licences for the scooters", "packing", true, ME],
      ["Return scooters by Day 4, 9 AM", "todo", false, "m_ishaan"],
      ["Book kayaks at Palolem", "todo", false, "m_meera"],
    ],
    activity: "set up this example: 5 friends in Goa, Kabir leaves early on Day 3",
  },
  {
    key: "kerala",
    name: "Kerala Family Trip",
    emoji: "🛶",
    tagline: "2 families · Kochi → Munnar → Alleppey → Varkala",
    highlights: ["Split by shares (a parent pays for a child)", "Percent split", "Dev joins on Day 3"],
    currency: "INR",
    timeZone: "Asia/Kolkata",
    startedDaysAgo: 20,
    days: 6,
    budget: 12000000,
    people: [
      { id: "m_priya", name: "Priya" },
      { id: "m_vikram", name: "Vikram" },
      { id: "m_sana", name: "Sana" },
      { id: "m_dev", name: "Dev", join: [3, 9] },
    ],
    stops: [
      { id: "s_kochi", name: "Kochi", place: "Kochi, Kerala, India", lat: 9.9312, lng: 76.2673, depart: [2, 8], notes: "Fort Kochi, Chinese fishing nets at sunset." },
      { id: "s_munnar", name: "Munnar", place: "Munnar, Kerala, India", lat: 10.0889, lng: 77.0595, arrive: [2, 12, 30], depart: [4, 8], notes: "Tea gardens, Eravikulam park. Dev joins here on Day 3." },
      { id: "s_alleppey", name: "Alleppey", place: "Alappuzha, Kerala, India", lat: 9.4981, lng: 76.3388, arrive: [4, 13], depart: [5, 10], notes: "Overnight houseboat on the backwaters." },
      { id: "s_varkala", name: "Varkala", place: "Varkala, Kerala, India", lat: 8.7379, lng: 76.7163, arrive: [5, 13, 30], notes: "Cliff cafes and the beach." },
    ],
    modes: ["car", "car", "train"],
    expenses: [
      { id: "e_tempo", title: "Tempo traveller for the week", amount: 2800000, category: "transport", at: [1, 10], paidBy: "m_vikram", split: "shares", parts: [[ME, 1], ["m_priya", 1], ["m_vikram", 2], ["m_sana", 1]], fixed: true, notes: "Vikram counts 2: him and his son" },
      { id: "e_homestay", title: "Fort Kochi homestay", amount: 900000, category: "stay", at: [1, 14], paidBy: ME, split: "shares", parts: [[ME, 1], ["m_priya", 1], ["m_vikram", 2], ["m_sana", 1]], stop: "s_kochi" },
      { id: "e_seafood", title: "Seafood at the fishing nets", amount: 420000, category: "food", at: [1, 20], paidBy: "m_sana", parts: [ME, "m_priya", "m_vikram", "m_sana"], stop: "s_kochi" },
      { id: "e_resort", title: "Munnar resort (2 nights)", amount: 2600000, category: "stay", at: [2, 13], paidBy: "m_priya", split: "shares", parts: [[ME, 1], ["m_priya", 1], ["m_vikram", 2], ["m_sana", 1]], stop: "s_munnar", notes: "Booked before Dev joined; he paid his own room" },
      { id: "e_tea", title: "Tea museum + Eravikulam tickets", amount: 180000, category: "activities", at: [3, 10], paidBy: "m_dev", parts: [ME, "m_priya", "m_vikram", "m_sana", "m_dev"], stop: "s_munnar" },
      { id: "e_houseboat", title: "Houseboat overnight", amount: 3600000, category: "stay", at: [4, 13], paidBy: ME, split: "percent", parts: [[ME, 20], ["m_priya", 20], ["m_vikram", 30], ["m_sana", 15], ["m_dev", 15]], stop: "s_alleppey", fixed: true, notes: "Vikram's family took the bigger cabin" },
      { id: "e_ayurveda", title: "Ayurveda massages", amount: 500000, category: "activities", at: [5, 17], paidBy: "m_sana", parts: ["m_sana", "m_priya"], stop: "s_varkala" },
      { id: "e_cafe", title: "Cliff cafe dinner", amount: 360000, category: "food", at: [5, 20], paidBy: "m_dev", parts: [ME, "m_priya", "m_vikram", "m_sana", "m_dev"], stop: "s_varkala" },
      { id: "e_train", title: "Train tickets Varkala → Kochi", amount: 150000, category: "transport", at: [6, 9], paidBy: ME, parts: [ME, "m_priya", "m_vikram", "m_sana", "m_dev"] },
    ],
    messages: [
      { by: "m_priya", at: [1, 8], text: "Welcome to the Kerala trip group 🌴 Vikram's son counts as a share wherever it makes sense.", pinned: true },
      { by: "m_vikram", at: [1, 8, 10], text: "Thanks! I'll pay the tempo traveller upfront, split by shares.", reply: 0 },
      { by: ME, at: [1, 14, 20], text: "Homestay paid and added. Fort Kochi is beautiful 😍" },
      { by: "m_sana", at: [1, 20, 30], section: "payments", text: "Seafood dinner on me, it's in the app. Kids' share is free 😄" },
      { by: "m_priya", at: [2, 7, 30], section: "travel", text: "Leaving for Munnar at 8. It's a 4 hour drive with tea stops." },
      { by: "m_dev", at: [3, 9, 5], text: "Reached Munnar! Thanks for approving my join request 🙌" },
      { by: "m_vikram", at: [3, 9, 10], text: "Welcome Dev! You're only in expenses from today.", reply: 5 },
      { by: "m_sana", at: [3, 18], section: "travel", poll: { question: "Houseboat: AC or non-AC?", options: ["AC (₹36k)", "Non-AC (₹28k)"], votes: { m_sana: 0, m_priya: 0, m_vikram: 0, m_dev: 1 } } },
      { by: ME, at: [4, 13, 10], section: "payments", text: "Houseboat booked. Split by % since Vikram's family has the bigger cabin." },
      { by: "m_priya", at: [4, 19], text: "Karimeen fry on the houseboat was the best meal of the trip 🐟" },
      { by: "m_dev", at: [5, 20, 30], section: "payments", text: "Cliff cafe dinner added. Settle-up time soon?" },
      { by: "m_vikram", at: [6, 12], section: "payments", text: "I'll pay Aman on UPI once we're home. Settle-up says one payment each, nice." },
      { by: "m_sana", at: [6, 12, 30], section: "payments", text: "Same, I'll settle with Priya tonight 🙏" },
      { by: ME, at: [6, 18], text: "Back home. What a trip! The summary is on the Analytics tab." },
    ],
    pending: { from: "m_dev", amount: 150000, at: [6, 13], note: "Train + cafe share" },
    checklist: [
      ["Rain jackets for Munnar", "packing", true, "m_priya"],
      ["Motion sickness tablets", "packing", true, "m_sana"],
      ["Confirm houseboat pickup point", "todo", true, ME],
      ["Share photos album", "todo", false, "m_dev"],
    ],
    activity: "set up this example: two families in Kerala, splits by shares and percent, Dev joins on Day 3",
  },
  {
    key: "europe",
    name: "Europe by Rail",
    emoji: "🚆",
    tagline: "3 friends · Paris → Amsterdam → Berlin → Prague",
    highlights: ["Base currency EUR", "Expenses in CZK and INR", "Louvre for 2 of 3"],
    currency: "EUR",
    timeZone: "Europe/Paris",
    startedDaysAgo: 6,
    days: 10,
    budget: 450000,
    people: [
      { id: "m_zoya", name: "Zoya" },
      { id: "m_arjun", name: "Arjun" },
    ],
    stops: [
      { id: "s_paris", name: "Paris", place: "Paris, France", lat: 48.8566, lng: 2.3522, depart: [3, 9], notes: "Airbnb in Le Marais. Louvre on Day 2." },
      { id: "s_amsterdam", name: "Amsterdam", place: "Amsterdam, Netherlands", lat: 52.3676, lng: 4.9041, arrive: [3, 12, 20], depart: [5, 9], notes: "Canal cruise, Anne Frank House (book ahead)." },
      { id: "s_berlin", name: "Berlin", place: "Berlin, Germany", lat: 52.52, lng: 13.405, arrive: [5, 15, 30], depart: [8, 9], notes: "Hostel in Kreuzberg. Wall walk." },
      { id: "s_prague", name: "Prague", place: "Prague, Czechia", lat: 50.0755, lng: 14.4378, arrive: [8, 13, 30], notes: "Old Town, Charles Bridge at sunrise." },
    ],
    modes: ["train", "train", "train"],
    expenses: [
      { id: "e_visa", title: "Schengen visa fees (3)", amount: 2400000, currency: "INR", fxRate: 0.0107, category: "other", at: [1, 8], paidBy: ME, parts: [ME, "m_zoya", "m_arjun"], fixed: true, notes: "Paid in India, rupees converted at that day's rate" },
      { id: "e_rail", title: "Interrail passes (3)", amount: 99000, category: "transport", at: [1, 9], paidBy: ME, parts: [ME, "m_zoya", "m_arjun"], fixed: true },
      { id: "e_airbnb", title: "Paris Airbnb (2 nights)", amount: 36000, category: "stay", at: [1, 15], paidBy: "m_zoya", parts: [ME, "m_zoya", "m_arjun"], stop: "s_paris" },
      { id: "e_louvre", title: "Louvre tickets", amount: 4400, category: "activities", at: [2, 10], paidBy: ME, parts: [ME, "m_zoya"], stop: "s_paris", notes: "Arjun went to the Eiffel Tower instead" },
      { id: "e_bistro", title: "Bistro dinner, Le Marais", amount: 13500, category: "food", at: [2, 20], paidBy: "m_arjun", parts: [ME, "m_zoya", "m_arjun"], stop: "s_paris" },
      { id: "e_canal", title: "Canal cruise", amount: 6600, category: "activities", at: [3, 17], paidBy: "m_zoya", parts: [ME, "m_zoya", "m_arjun"], stop: "s_amsterdam" },
      { id: "e_amshotel", title: "Amsterdam hotel (2 nights)", amount: 42000, category: "stay", at: [3, 14], paidBy: ME, parts: [ME, "m_zoya", "m_arjun"], stop: "s_amsterdam" },
      { id: "e_hostel", title: "Berlin hostel (3 nights)", amount: 27000, category: "stay", at: [5, 16], paidBy: "m_arjun", parts: [ME, "m_zoya", "m_arjun"], stop: "s_berlin" },
      { id: "e_doner", title: "Döner + currywurst crawl", amount: 4200, category: "food", at: [5, 21], paidBy: ME, parts: [ME, "m_zoya", "m_arjun"], stop: "s_berlin" },
      { id: "e_prague", title: "Prague dinner (CZK)", amount: 240000, currency: "CZK", fxRate: 0.0398, category: "food", at: [6, 20], paidBy: "m_zoya", parts: [ME, "m_zoya", "m_arjun"], notes: "Booked a Prague place ahead, paid in koruna" },
    ],
    messages: [
      { by: "m_zoya", at: [1, 7], text: "Europe trip chat 🇪🇺 Base currency is EUR, but add things in whatever currency you paid; the app converts at that day's rate.", pinned: true },
      { by: ME, at: [1, 8, 10], text: "Added the visa fees in INR. Converted automatically 👍", reply: 0 },
      { by: ME, at: [1, 9, 15], section: "payments", text: "Interrail passes done, 3 × €330. Added as a fixed cost." },
      { by: "m_zoya", at: [1, 18], text: "Le Marais Airbnb is tiny but cute 🥐" },
      { by: "m_arjun", at: [2, 8], section: "travel", poll: { question: "Day 2 morning?", options: ["Louvre", "Eiffel Tower", "Montmartre"], votes: { m_zoya: 0, m_arjun: 1 } } },
      { by: ME, at: [2, 8, 10], section: "travel", text: "Louvre for me and Zoya, Arjun does the Eiffel Tower. Tickets only split between the two of us." },
      { by: "m_arjun", at: [2, 21], text: "Bistro dinner on me. Best steak frites ever." },
      { by: "m_zoya", at: [3, 8, 30], section: "travel", text: "Thalys to Amsterdam at 9:13 from Gare du Nord, 3h20." },
      { by: "m_zoya", at: [3, 18], text: "Canal cruise at golden hour 🚤 added." },
      { by: "m_arjun", at: [4, 11], section: "travel", text: "Anne Frank House was sold out 😕 Rijksmuseum instead?" },
      { by: ME, at: [5, 9, 5], section: "travel", text: "ICE to Berlin, change at Duisburg. ~6h." },
      { by: "m_arjun", at: [5, 16, 10], section: "payments", text: "Hostel paid for 3 nights in Kreuzberg." },
      { by: ME, at: [5, 21, 30], text: "Currywurst crawl was a 10/10 🌭" },
      { by: "m_zoya", at: [6, 10], section: "travel", text: "Booked dinner in Prague for our first night, paid in CZK already." },
      { by: "m_arjun", at: [6, 12], section: "payments", text: "Sending Aman €120 now so I'm not too far behind." },
    ],
    pending: { from: "m_arjun", amount: 12000, at: [6, 12], note: "Partial, Revolut" },
    checklist: [
      ["Universal plug adapters", "packing", true, ME],
      ["Book Anne Frank House", "todo", false, "m_arjun"],
      ["Seat reservations Berlin → Prague", "todo", false, "m_zoya"],
      ["Travel insurance PDFs offline", "packing", true, "m_zoya"],
    ],
    activity: "set up this example: 3 friends by train across Europe, base currency EUR with expenses in CZK and INR",
  },
];
