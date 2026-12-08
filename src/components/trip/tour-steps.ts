import type { TabKey } from "./shell";

/** One tour step: which tab to open, what to highlight (CSS selector) and what the card says. */
export interface Step {
  section: string;
  tab?: TabKey;
  target?: string;
  title: string;
  body: string;
}

/** Tour steps in order, grouped by section. */
export const STEPS: Step[] = [
  {
    section: "Welcome",
    title: "Welcome to the demo trip 👋",
    body: "This is your own copy of the sample Rajasthan trip: 4 friends, Delhi → Jaipur → Ajmer → Pushkar → Udaipur. You are Aman, the admin. Change anything you like; nobody else sees it. Use Next, skip a section, or jump straight to the part you care about.",
  },

  {
    section: "Overview",
    tab: "overview",
    target: "nav[aria-label='Trip sections'] [aria-current='page']",
    title: "Your trip at a glance",
    body: "Today’s stop, what the group spent against the budget, your own balance, and the shared checklist (packing list and to-dos you can tick and assign).",
  },
  {
    section: "Overview",
    tab: "overview",
    target: "[aria-label='Add expense (shortcut: N)']",
    title: "Add an expense",
    body: "Anyone can add what they paid: amount, who paid, who shared it, and how to split it (equally, exact amounts, percentages or shares). On a computer, press N.",
  },
  {
    section: "Overview",
    tab: "overview",
    target: "[aria-label^='Inbox']",
    title: "Inbox",
    body: "Things that need you: payments waiting for your OK, join requests and replies. Neha says she sent you ₹300. Open the inbox to confirm it; it only counts once you do.",
  },
  {
    section: "Overview",
    tab: "overview",
    target: "[aria-label='Invite people']",
    title: "Invite friends",
    body: "Share a link, a 6-letter code or a QR. No sign-up: friends just type their name. You choose whether anyone can join or you approve each one.",
  },

  {
    section: "Route",
    tab: "route",
    target: "[data-tour='route-map']",
    title: "Route and map",
    body: "Every stop on a free OpenStreetMap map, with road distance and driving time for each leg.",
  },
  {
    section: "Route",
    tab: "route",
    target: "[data-tour='route-stops']",
    title: "Plan the stops",
    body: "Add a stop between two others, drag to reorder, skip a stop for yourself, and set arrive/leave times. Pick train, car, bus or flight for each leg.",
  },
  {
    section: "Route",
    tab: "route",
    target: "[data-tour='route-suggest']",
    title: "Suggested times and directions",
    body: "TripSplit suggests arrival times from the leave time plus the travel time for each leg, and the quickest way to travel. Open any leg in Google Maps for turn-by-turn directions.",
  },

  {
    section: "Expenses",
    tab: "expenses",
    target: "nav[aria-label='Trip sections'] [aria-current='page']",
    title: "Every rupee, searchable",
    body: "Filter by person, category or stop. Each expense has comments. Fixed costs (like the pre-booked hotel) and late joiners are handled: Neha joined on Day 4, so she isn’t charged for the Jaipur hotel.",
  },

  {
    section: "Balances",
    tab: "balances",
    target: "nav[aria-label='Trip sections'] [aria-current='page']",
    title: "Who owes whom",
    body: "Balances are exact to the paisa and settled in the fewest payments. Tap a name to see why they owe that amount.",
  },
  {
    section: "Balances",
    tab: "balances",
    target: "[data-tour='settle-plan']",
    title: "Pay and confirm",
    body: "Pay opens your UPI app with the amount filled in, or shows a QR. The payer taps “I paid” with a note, the receiver confirms “Received”, and only then it counts. Receivers can send a reminder that lands in the payer’s inbox (and WhatsApp).",
  },

  {
    section: "Chat",
    tab: "chat",
    target: "nav[aria-label='Trip sections'] [aria-current='page']",
    title: "Group chat",
    body: "#general, #payments and #travel, plus any section you add with ＋. Reply to a message, reply privately, pin it, send photos and polls, or message one person privately.",
  },
  {
    section: "Chat",
    tab: "chat",
    target: "nav[aria-label='Trip sections'] [aria-current='page']",
    title: "Bills in the chat",
    body: "Post a bill (a photo works, AI can read it). Everyone taps “I had this” and types their part. One tap turns it into an exact-split expense, and each person gets a Pay button and a ✓ when paid back. Try claiming the lassi bill!",
  },

  {
    section: "Analytics",
    tab: "report",
    target: "nav[aria-label='Trip sections'] [aria-current='page']",
    title: "Trip report",
    body: "Spending by category, person, day and stop. Export to CSV or a calendar file, share a read-only link, and close the trip when everyone is settled. At the bottom, tap a question to ask the AI about this trip.",
  },

  {
    section: "People",
    tab: "people",
    target: "nav[aria-label='Trip sections'] [aria-current='page']",
    title: "People and settings",
    body: "Who is on the trip and when they joined or left (that decides what they share). Add your UPI ID and phone number, and choose whether the group sees your number.",
  },

  {
    section: "AI",
    tab: "overview",
    target: "[data-tour='ai']",
    title: "AI help",
    body: "Tap a question, like ideas for each stop, and it opens in the AI chat ready to send. “Insights on my travels” opens My travels with spending insights across all your trips. AI only runs when you send, and it never does the maths: every amount is calculated by the app.",
  },
  {
    section: "AI",
    tab: "ai",
    target: "[data-tour='ai-chat']",
    title: "AI chat",
    body: "A chat that knows this trip: route, people, expenses and balances. Replies come with bold text, lists and Google Maps links. Start a new chat any time; older chats stay in the list. Each question sends only the last 10 messages of the chat.",
  },

  {
    section: "Done",
    title: "You’re all set 🎉",
    body: "Restart this guide any time with the Guide button at the top. Create your own trip from the home page when you’re ready.",
  },
];

/** Section names in tour order. */
export const SECTIONS = [...new Set(STEPS.map((s) => s.section))];
