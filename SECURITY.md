# Security and threat model

TripSplit keeps shared money records for small groups of travellers. This document says what we protect, who might attack it, where the trust boundaries are, which control answers each threat, where that control lives in the code, and which test proves it. Test names are quoted exactly so you can search for them.

## Reporting a vulnerability

Please open a private [security advisory](https://github.com/AnshOP2008/tripsplit/security/advisories/new) on this repository rather than a public issue. Include the steps to reproduce, the affected URL or file, and what an attacker gains. Please do not test against other people's trips; create your own trip (or use the demo trip) to try things out. We will acknowledge a report, fix it, add a regression test next to the existing ones, and credit you if you wish. The same contact is published at [`/.well-known/security.txt`](public/.well-known/security.txt) (RFC 9116).

## 1. Scope and assets

In scope: the web app, the `/api/ai/[task]` and `/api/health` routes, [`firestore.rules`](firestore.rules), and the CI configuration in [`.github/`](.github).

| Asset | Where it lives | Why it matters |
|---|---|---|
| **Money ledger**: expenses, settlements, payment confirmations | `trips/{id}/expenses`, `trips/{id}/settlements` (Firestore) | Wrong or forged amounts change who owes whom |
| **Membership and roles**: `memberUids`, `adminUids`, join periods | `trips/{id}` and `trips/{id}/members` | Decides who can read, write and be charged |
| **Private messages**: direct messages between two members | `trips/{id}/messages` with `scope: 'dm'` | Must stay between the two people |
| **Phone numbers and UPI IDs** | Phone: `users/{uid}` (owner only) when hidden; UPI ID on the member document | Personal contact and payment details |
| **AI quota and keys** | Provider keys in server environment variables; free-tier quota shared by all users | Keys must never reach a browser; quota must not be burnable by strangers |

Out of scope: the security of Firebase, Vercel and the AI providers themselves, and the user's own device.

## 2. Actors

| Actor | What they can do | What we assume |
|---|---|---|
| **Anonymous visitor** | Opens the site. Every visitor gets a Firebase anonymous account on first load, so "signed in" does not mean "trusted" | Can call any Firestore endpoint or the AI route with a valid anonymous token |
| **Member** | Reads their trip, adds and edits expenses, chats, confirms payments owed to them | A member may be careless, curious or hostile toward the others |
| **Admin** | Everything a member can do, plus settings, roles, deleting, closing the trip, publishing a report link | Trusted by their own trip only |
| **Malicious member using the SDK directly** | Skips the UI and writes any document the rules allow, with any field values | The app is only a convenience; the rules are the real boundary |
| **Abuser of the AI route** | Calls `/api/ai/*` from a script to get free LLM output or exhaust the quota | May hold many anonymous accounts and spoof `x-forwarded-for` |

## 3. Trust boundaries

```
 Browser (untrusted)
   |  1. Firestore SDK  ---> [ firestore.rules ] ---> Firestore        (identity: Firebase ID token)
   |
   |  2. fetch /api/ai/*  ---> Next.js route (verifies token, limits, validates)
   |                              |  ---> AI providers (keys in server env only)
```

1. **Browser to Firestore.** The browser talks to Firestore directly, so nothing in the browser can be trusted. Every permission is enforced in [`firestore.rules`](firestore.rules) and tested against the real rules on the emulator. The UI hides what you cannot do, and the rules refuse it anyway.
2. **Browser to the Next.js API route to AI providers.** The route verifies the caller's Firebase ID token, rate-limits, validates input with zod, calls a provider with a server-only key, validates the reply with zod, and returns it. The browser never sees a provider key, and the model can neither write to the database nor change an amount.

## 4. Threats and controls (STRIDE)

S = Spoofing, T = Tampering, R = Repudiation, I = Information disclosure, D = Denial of service, E = Elevation of privilege. Tests under *rules* are in [`tests/rules/firestore.rules.test.ts`](tests/rules/firestore.rules.test.ts) (16 tests, run on the Firebase emulators in CI).

| | Threat | Control | Where in code | Test that proves it |
|---|---|---|---|---|
| I | A stranger reads or edits a trip | Every trip read and write needs the caller's uid in `memberUids` | `firestore.rules` (`isMember`, `match /trips/{tripId}`) | rules: *a stranger cannot read a trip, its members or its expenses* |
| I | Enumerating every trip through the join-code index | `joinCodes` and `publicReports` allow `get` only (exact ID), never `list` | `firestore.rules` (`match /joinCodes`, `match /publicReports`) | rules: *a join code can be looked up by its value, but codes cannot be listed*; *read-only report links open one by one but cannot be listed; only an admin publishes* |
| T | A joiner backdates their join time to dodge or share earlier costs | Self-join must add one period whose `joinedAt` is within 5 minutes of the server clock | `firestore.rules` (`match /members`) | rules: *a joiner cannot backdate their join time (late-joiner rule, §4.1.3)* |
| E | A member promotes themselves, edits trip settings, closes the trip, or marks someone else as left | Admin-only paths; members may edit only their own name, colour, UPI ID and phone visibility | `firestore.rules` (`isAdmin`, `onlyChanges`) | rules: *a member cannot change trip settings or close the trip*; *a member cannot mark someone else as left or change their role; the admin can* |
| T | A stale client silently overwrites a newer edit | Stops and expenses carry `version`; an update must raise it by exactly 1 (`bumpsVersion`). The client uses a transaction and tells the user on conflict | `firestore.rules`; [`src/lib/db/ops-core.ts`](src/lib/db/ops-core.ts) (`versionedUpdate`) | rules: *a stale edit (version not bumped by exactly 1) is rejected, so no edit is silently lost*; *stops also need a version bump; legs need a supported travel mode (§4.2.3)*. unit (`tests/unit/versioned-update.test.ts`): *uses the transaction normally and does not write twice*; *a fallback write refused by the rules (stale version) becomes a conflict* |
| D | The Firestore read quota runs out and edits are blocked | When the transaction's read fails for quota, the client falls back to one write of `version + 1`, which the rules still check; any other error is passed through | `versionedUpdate` in [`src/lib/db/ops-core.ts`](src/lib/db/ops-core.ts) | unit: *when the read quota is exhausted, falls back to one write of version + 1*; *other errors are passed through unchanged (no silent fallback)* |
| T | Fractional, negative or forged amounts; rewriting who created an expense; deleting evidence | Amounts must be positive integers (minor units); `createdBy` is immutable; only admins delete | `firestore.rules` (`match /expenses`) | rules: *amounts must be positive whole minor units*; *nobody can rewrite who created an expense, and only admins can delete* |
| T | Adding costs to a finished trip | A closed trip takes no new expenses | `firestore.rules` (`isOpen`) | rules: *after the admin closes the trip, nobody can add expenses* |
| S | The payer, or a third member, marks a payment as received | Only the receiver (or an admin) moves a payment from `pending` to `confirmed` or `declined`; the payer can edit only their own note | `firestore.rules` (`match /settlements`) | rules: *Riya's 'I paid' to Aman stays pending until Aman (not Karan) confirms it* |
| I | A third member reads a private message | Messages with `scope: 'dm'` are readable only by the two `dmUids` | `firestore.rules` (`match /messages`) | rules: *a private message can be read only by its two people*; e2e chat privacy test in [`tests/e2e`](tests/e2e) |
| T | A member changes someone else's poll vote | A member may change only their own vote | `firestore.rules` (`match /messages`) | rules: *members can change only their own poll vote* |
| I | Other members see a phone number the owner hid | The number is stored in `users/{uid}`, readable and writable only by that user | `firestore.rules` (`match /users`) | rules and e2e (the owner-only path is the same rule as the stranger test above) |
| D | Oversized documents written by editing instead of creating | Edits keep the same size limits as creation (checklist, own name, own message) | `firestore.rules` | rules: *edits keep the same size limits as creation (checklist, own name, own message)* |
| T | Planting or deleting AI cache entries | The `ai` cache has a fixed shape (`data`, `source`, `at`), a bounded `source`, and no deletes | `firestore.rules` (`match /ai/{docId}`) | rules: *cached AI suggestions have a fixed shape and cannot be deleted* |
| S | The AI route used as a free anonymous LLM proxy | Firebase ID token verified (RS256, issuer, audience, expiry) with `jose`; no token returns 401 | [`src/lib/ai/verify-user.ts`](src/lib/ai/verify-user.ts); route | ai-route: *refuses callers without a Firebase sign-in (401)*; *refuses a malformed token (401)* |
| D | Quota exhaustion by one user, one address or a swarm | Sliding-window limits: 8 per minute and 150 per day per user, 20 per minute per IP, 120 per minute per server instance; bounded memory (5,000 keys) | `allow()` in [`src/lib/ai/providers.ts`](src/lib/ai/providers.ts); route | ai-route: *rate-limits each user to 8 requests a minute (429)*. rate-limit: *allows up to the limit inside the window, then blocks*; *opens again once the window has passed*; *keeps separate budgets per key (one user cannot exhaust another's)* |
| T | Oversized or malformed AI input | zod limits on every field; 400 names the bad fields, before any provider is called | route (`ParseIn`, `ReceiptIn`, `SuggestIn`, `InsightsIn`, `ChatIn`) | ai-route: *rejects invalid input with 400 and names the bad fields, before any AI call*; *chat must end with a user question (400)*; *returns 404 for an unknown task* |
| T | Prompt injection or unsafe model output | Replies must be JSON that passes a zod schema; AI output only pre-fills forms or is shown as text. It cannot write to the database or change an amount, and every suggestion is shown to the user before it is saved | [`src/lib/ai/schemas.ts`](src/lib/ai/schemas.ts); `chatJSON` in `providers.ts` | ai-route tests (validation); money maths is separate deterministic code in [`src/lib/money/`](src/lib/money) |
| T | XSS, clickjacking, mixed content, data exfiltration from the page | CSP with an allow-listed `connect-src`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri` and `form-action 'self'`; HSTS; `X-Frame-Options: DENY`; nosniff; Referrer-Policy; Permissions-Policy; Markdown rendered with `skipHtml` | [`next.config.ts`](next.config.ts) | security-headers: *sets CSP, HSTS, nosniff, frame and referrer policies on every path* |
| R | "I never changed that expense" | The activity feed accepts only new entries whose `actorUid` is the caller's own uid; the rules define no update or delete for it, so entries cannot be rewritten or removed through the SDK. Edits log the previous version | `firestore.rules` (`match /activity`); [`src/lib/db/ops-money.ts`](src/lib/db/ops-money.ts) | No dedicated rules test yet (listed under Known limits) |

The activity feed is append-only by rule, but it is a convenience for the group rather than tamper-proof evidence, and its write protection has no dedicated test yet.

## 5. Data minimisation for AI

The AI is optional and is called only when a user asks. What each task sends to the server, and on to a provider:

| Task | Sent | Not sent |
|---|---|---|
| `parse` | The sentence the user typed (2 to 300 characters), the member **names** list (up to 30, each up to 40 characters), the speaker's name, the currency and today's date | Phone numbers, UPI IDs, chat messages, other expenses |
| `receipt` | The receipt photo, shrunk in the browser to a JPEG data URL (limit 1,500,000 characters), the currency and today's date | Anything else about the trip. If every AI provider is unavailable, the photo is read in the browser with tesseract.js and nothing leaves the device |
| `suggest` | A place name (up to 80 characters), the next stop name, the travel mode and days | Any member or money data |
| `insights` | Already-aggregated numbers: average per day, share versus group average, category percentages, up to 5 trips with name, route, days, people count, the user's own share, top category and biggest expense title | Other members' individual figures, phone numbers, messages |
| `chat` | A text summary built by [`src/lib/trip-context.ts`](src/lib/trip-context.ts) (capped at 5,500 characters for the open trip, plus up to 2,800 characters of the user's own cross-trip summary; the route caps the whole context at 9,000), and the last few chat turns (at most 12 accepted, each up to 800 characters) | See below |

What the chat summary contains: trip name, dates, currency, status and budget; member names, roles and join dates; the route with arrival and departure times, notes (first 80 characters), mode and leg length; totals, category totals, per-person paid, consumed and net, and the settlement plan; the most recent expenses (title cut to 50 characters, amount, category, who paid, split type, who shares) until the cap is reached. By its own header comment and by construction it contains **no phone numbers, no UPI IDs and no chat messages**. It does contain names and amounts, because the user asked a question about them; a user who is not comfortable with that should not use the AI tab.

Provider keys stay on the server, calls use `temperature` 0.2 and a small `max_tokens`, and the app works fully without AI. Results are cached (server for 24 hours, the device, and Firestore) so the same question is not sent twice. The trip-context summary is covered by [`tests/unit/trip-context.test.ts`](tests/unit/trip-context.test.ts).

## 6. Secrets handling

- No secrets are committed. [`.env.example`](.env.example) lists every variable; `.env.local` is never committed.
- `NEXT_PUBLIC_FIREBASE_*` is the public web configuration. Firebase protects the data with the security rules above, not by hiding this config.
- AI provider keys (`GEMINI_API_KEY`, `GROQ_API_KEY`, `MISTRAL_API_KEY`, `OPENROUTER_API_KEY`, `CEREBRAS_API_KEY`) are read only by server code: [`providers.ts`](src/lib/ai/providers.ts) and [`verify-user.ts`](src/lib/ai/verify-user.ts) start with `import "server-only"`, so importing them into a client component fails the build. In production the keys are set in Vercel's encrypted environment settings.
- The Auth emulator's unsigned tokens are accepted only when `NODE_ENV` is not production **and** `NEXT_PUBLIC_USE_EMULATORS=1`.
- A **gitleaks** job in CI scans the full git history on every run ([`ci.yml`](.github/workflows/ci.yml), "Secret scan").

## 7. Dependency and code security

- `npm audit --omit=dev --audit-level=high` runs in CI ("Dependency audit (production dependencies)") and currently reports 0 vulnerabilities. A patched `@grpc/grpc-js` is pinned through `overrides` in `package.json`.
- **Dependabot** ([`.github/dependabot.yml`](.github/dependabot.yml)) watches npm packages and Actions weekly. Its update PRs are capped at 0 so the repository keeps one branch; `npm audit` in CI is the gate.
- **CodeQL** ([`.github/workflows/codeql.yml`](.github/workflows/codeql.yml)) runs static analysis.
- **gitleaks** scans for committed secrets (above).
- CI also runs lint (including the `jsx-a11y` rules), strict type checking, unit tests with coverage thresholds, the rules tests and the end-to-end suite.

## 8. Content Security Policy and `'unsafe-inline'`

The CSP is defined in [`next.config.ts`](next.config.ts). Its `script-src` keeps `'unsafe-inline'`, and we want to be honest about why.

- Pages are **statically prerendered** and served from the CDN (`cacheComponents` is on). A nonce-based CSP needs a fresh nonce on every response, which means rendering every page per request and giving up the CDN-cached first load.
- Next.js writes inline bootstrap scripts, and the theme script that avoids a flash of the wrong colour scheme is also inline. Neither can carry a build-time nonce that stays secret.

Compensating controls:

- Every network destination is an explicit allow-list: `connect-src`, `img-src`, `frame-src`, `font-src`, `worker-src`. Even if script ran, it could not send data to an arbitrary host.
- `object-src 'none'`, `base-uri 'self'`, `form-action 'self'` and `frame-ancestors 'none'` close plugin, base-tag, form-post and framing attacks. HSTS, nosniff and `X-Frame-Options: DENY` are also set.
- `script-src` hosts are limited to `'self'`, `apis.google.com` (required by the Firebase Auth helper) and `cdn.jsdelivr.net` (tesseract.js, loaded on demand). `'unsafe-eval'` is added only in development.
- The user content that could carry script is chat text and AI Markdown. React escapes text, and Markdown is rendered with `skipHtml`.
- Images are limited to our own origin, in-browser photos (`data:`, `blob:`) and OpenStreetMap tiles.
- `Cross-Origin-Resource-Policy: same-origin`, `X-Permitted-Cross-Domain-Policies: none` and `Origin-Agent-Cluster` stop other sites from loading our responses or sharing our process.

**API responses** (`/api/*`) carry their own, stricter headers: `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` (a JSON answer may load nothing and cannot be framed) and `Cache-Control: no-store` (AI answers about a trip are never kept by a browser or proxy). The live smoke check (`node scripts/verify-live.mjs`) asserts both after every deploy.

**Exported files.** The expense CSV puts an apostrophe before any text that starts with `=`, `+`, `-`, `@`, a tab or a carriage return, so a member or expense named like a formula opens in Excel or Sheets as plain text, not as a formula (CSV injection). Test: "neutralises text a spreadsheet would run as a formula" in [`labels-time-export.test.ts`](tests/unit/labels-time-export.test.ts).

**Parser input.** The on-device expense parser reads at most 500 characters of a chat line and 20,000 characters of OCR text before any regular expression runs, which bounds the cost of backtracking on hostile input.

## 9. Known limits

- **`'unsafe-inline'` scripts.** Explained in section 8. A bug that let an attacker inject markup could run script on the page, but could still only talk to the allow-listed hosts.
- **Explicit inclusion of an off-trip member.** The rule that only an admin may include such a member in an expense is enforced in the UI and again in the money engine: `chargeableParticipants` drops an off-trip person unless the share is flagged `explicit`. The Firestore rules do not inspect the participants list, because the rules language cannot loop over a list. A member who bypassed the app and wrote to Firestore directly could set the flag; the app offers it only to admins, and every edit is logged with its previous version.
- **A trip is a shared ledger.** Any member can edit any expense. Edits are version-checked (no silent overwrites), the activity log keeps the previous version so it can be restored, and deleting is admin-only.
- **Rate limits.** They are kept in memory per server instance, so they are a speed bump, not a hard global quota. The AI providers enforce their own quotas behind them. The client IP comes from `x-forwarded-for`, which a caller can spoof; the per-user and per-day limits still apply, and creating a new anonymous account for each request is itself rate-limited by Firebase.
- **Identity.** It is device-based (Firebase anonymous auth). Someone who clears their browser data gets a new identity, and an admin can re-add them. Someone with two devices appears as two members.
- **Link-based access.** A read-only report link can be opened by anyone who has it, until an admin removes it. Join codes can be looked up by any signed-in visitor who knows the code; a 6-letter code is not a secret against guessing at scale, so use "joins need approval" or "locked" for trips that need it.
- **AI content.** AI suggestions can be wrong or odd. They are shown to the user before anything is saved, and they never touch an amount.
- **Free-plan hosting.** The live site runs on Firebase's free plan. If its daily read quota runs out, data you add still saves and edits still go through (a single version-checked write), but other people's changes may not appear until the quota resets.
- **Activity feed.** Append-only by rules (create with your own `actorUid`; no update or delete), but not covered by a dedicated rules test.
- **No external penetration test.** The evidence here is our own rules tests, unit tests, static analysis and dependency checks.
