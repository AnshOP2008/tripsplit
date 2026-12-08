# Architecture

TripSplit is a Next.js 16 app on Vercel with Cloud Firestore as the shared, real-time database. Money logic is a pure TypeScript library with no UI, no database and no AI, so it is fully unit-testable and identical on every device.

```mermaid
flowchart TB
  subgraph Client["Browser (every member)"]
    Screens["Screens<br/>src/components/trip/*"] --> Ctx["Trip context<br/>context.tsx · useTrip.ts (listeners)"]
    Screens --> Money["Money engine (pure)<br/>src/lib/money/*"]
    Screens --> Ops["Writes<br/>src/lib/db/ops-*.ts, chat-ops, checklist-ops"]
    Ctx --> Money
  end
  Ops -->|transactions, version checks| FS[(Cloud Firestore)]
  Ctx <-->|onSnapshot, offline cache| FS
  FS --- Rules["firestore.rules<br/>(membership, roles, payments, privacy)"]
  Screens -->|ID token| API["/api/ai/[task]<br/>verify token → zod → rate limit → provider chain"]
  API --> Gemini["Google Gemini (first)"] & Others["Groq · Mistral · OpenRouter · Cerebras (fallback)"]
  Screens --> Ext["OSM tiles · Photon · OSRM · Frankfurter · Open-Meteo"]
```

## Module map

| Layer | Folder | Responsibility |
|---|---|---|
| Routes | `src/app/` | `page.tsx` (home, examples), `new/`, `join/[code]/`, `trip/[id]/`, `r/[id]/` (read-only report), `insights/`; `error.tsx`, `not-found.tsx` and `global-error.tsx`; API in `api/ai/[task]` and `api/health` |
| Screens | `src/components/trip/` | One file per tab (`overview`, `route-planner`, `expenses`, `balances`, `chat`, `ai-tab`, `report`, `people`). Sub-parts live in focused modules (`route-items`, `suggest-times-dialog`, `settle-plan`, `chat-composer`, `chat-poll`, `chat-bill`, `people-settings`, `shell-parts`) |
| Design system | `src/components/ui/`, `bits.tsx`, `globals.css` | shadcn/Base UI primitives, shared bits (Money, Avatar, EmptyState) and one set of colour and spacing tokens for light and dark |
| Money engine | `src/lib/money/` | `allocate` (largest remainder), `split`, `eligibility` (join/leave periods), `balances` (net and as-of), `settle` (exact minimum payments), `bill` (chat bills), `analytics` (report), `format` (minor units) |
| Data access | `src/lib/db/` | `useTrip.ts` (listeners); `ops-core.ts` (refs, versioned update, activity log); `ops.ts` (trips, members, profile); `ops-route.ts` (stops and legs); `ops-money.ts` (expenses, payments, reminders); `chat-ops`, `checklist-ops`; `demo`/`examples` seeders |
| AI | `src/lib/ai/`, `src/lib/ai-client.ts` | Provider chain with timeouts and cool-downs, zod schemas, token verification. The client side has a no-AI sentence parser and OCR fallback |
| Helpers | `src/lib/*.ts` | Time zones, geo and routing, calendar (`.ics` and Google Calendar), insights, payments state, AI trip context |

## Data flow for one expense

1. The user saves the expense sheet. `addExpense` writes one document with integer `amount`, `participants` (with `explicit` flags) and `version: 1`.
2. Firestore rules check membership, that the trip is open, the integer amount, `createdBy` and the version.
3. Every member's listener receives the document, and `computeBalances` and `settle` re-run locally.
4. Editing calls `updateExpense`, which commits only if the stored version still matches; the rules require `version + 1`. A stale editor is told instead of overwriting.

## Quality gates

`npm run lint` (ESLint, Next and jsx-a11y rules) · `npm run typecheck` (strict) · `npm run coverage` (thresholds) · `npm run test:rules:emu` · Playwright e2e and axe on the emulators and the live site · `npm audit` · `scripts/verify-live.mjs`. CI runs all of these on every push (three jobs: check, security-rules, e2e). The e2e suite also runs against the live site after each deploy.
