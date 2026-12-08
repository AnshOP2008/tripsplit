# How TripSplit was built: prompt log

TripSplit was built in the 1-day PromptWars window (7–8 Dec 2026) by prompting an AI coding agent. Each phase below shows what was asked, the rules given to the agent, and how the result was checked. Commit times are from `git log`.

## Standing instructions given to the agent

- **Follow the problem statement PDF strictly.** Every feature maps to §4/§5/§9, and extras must work live and be listed in the README (§6).
- **Money is deterministic code.** No LLM computes an amount (§7). Integer minor units, exact rounding, property tests.
- **No secrets in the repo** (`.env.example` only), AI keys server-side, and an AI quota treated as scarce (mock AI in tests, call only on user action).
- **Test before pushing:** lint → types → unit → e2e on the Firebase emulators → build. After deploying, e2e against the live site. Never leave the live link broken.

## Phases

| When (IST) | Prompt (summary) | Result | How it was verified |
|---|---|---|---|
| 7 Dec 10:41 | "Scaffold the money engine first: splits, late joiners, balances, minimal settlement, with property tests; Firestore data layer and rules." | `src/lib/money/*`, `firestore.rules` | 40 unit and property tests, including the §9 numbers |
| 7 Dec 11:02–11:18 | "Build every §4 screen: create/join with approval, route planner with map and modes, expenses, balances, report; AI only for suggestions." | All core tabs | Multi-browser e2e of the §9 story; CI |
| 7 Dec 12:11–15:20 | "Apply the chosen design (lime/coral neo-brutalist, Poppins/Inter), mobile first, light and dark." | Design system and all screens restyled | e2e updated; screenshots in both themes |
| 7 Dec 17:11–17:42 | "Real-world settle-up: 'I paid' → receiver confirms, UPI/QR pay screen, inbox; group chat with sections, private chats, polls, bills; checklist, calendar, read-only report." | Payments, chat, extras | Rules for receiver-only confirmation and private DMs; e2e with 3 users |
| 7 Dec 18:40–20:29 | "Make the demo a guided tour; suggested times, faster-mode hints, Google Maps directions; AI chat about the trip (no phones/UPI sent); reminders." | Demo, tour, route intelligence, AI chat | Unit tests for route suggestions and AI context; e2e with AI mocked |
| 8 Dec 11:23–12:53 | "Polish for phones: full-screen chats, sidebar menu, bottom bar; example trips (Goa, Kerala, Europe)." | Mobile UX, examples | e2e at a phone viewport |
| 8 Dec 15:15–16:03 | "Act as the AI judge: score the repo on code quality, security, efficiency, testing, accessibility and alignment; close every gap with evidence." | CSP and headers, AI-route auth, rules hardening and rules tests, axe a11y (0 violations), coverage, smaller modules, docs, CI e2e | Cold-judge re-runs went from 75 to 87/100; Lighthouse; 17/17 e2e on the live site |

## Prompting patterns that worked

1. **Spec-first, test-first:** "write the property test that the §5 rule implies, then the code."
2. **Evidence over claims:** every README number had to come from a run (test counts, coverage, Lighthouse, axe), and stale numbers were fixed.
3. **Independent review:** a fresh agent with no context judged the repo cold, and its weaknesses became the next prompts.
4. **Guard rails in the prompt:** "don't change visible text or labels (e2e depends on them)", "keep line endings", "no `any`", "AI never computes money".
