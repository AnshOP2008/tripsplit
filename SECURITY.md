# Security

TripSplit handles shared money records for small groups. This page describes what we protect, how, and where the proof is.

## Reporting a problem

Please open a private [security advisory](https://github.com/AnshOP2008/tripsplit/security/advisories/new) on this repository rather than a public issue.

## What we protect

| Asset | Threat | Defence | Proof |
|---|---|---|---|
| Trip data (route, expenses, balances, chat) | A stranger reads or edits a trip | Every read and write requires membership (`memberUids`) in [`firestore.rules`](firestore.rules) | `tests/rules`: *a stranger cannot read a trip, its members or its expenses* |
| Trip discovery | Enumerating every trip through the join-code index | `joinCodes` and `publicReports` allow `get` only (exact ID), never `list` | *join codes can be looked up by value, but cannot be listed* |
| Late-joiner fairness (§4.3.3) | A joiner backdates their join time to dodge or share earlier costs | On self-join the rules require one period whose `joinedAt` is within 5 minutes of the **server** clock | *a joiner cannot backdate their join time* |
| Roles (§4.1.5) | A member promotes themselves, changes settings, closes the trip or marks others as left | Admin-only paths in the rules; members may edit only their own name, colour, UPI ID and phone visibility | *a member cannot change trip settings…*, *…cannot mark someone else as left* |
| Concurrent edits (§5) | A stale client silently overwrites a newer edit | Stops and expenses carry `version`; an update must raise it by exactly 1, otherwise it is rejected and the user is told | *a stale edit is rejected*; e2e *two people editing the same stop at once* |
| Money integrity | Fractional, negative or forged amounts; rewriting who created an expense | Amounts must be positive integers (minor units); `createdBy` is immutable; only admins delete; a closed trip takes no new expenses | *amounts must be positive whole minor units*, *nobody can rewrite who created an expense…*, *after the admin closes the trip…* |
| Payments | The payer, or a third member, marks a payment as received | Only the receiver (or an admin) can move a payment from `pending` to `confirmed`/`declined`; the payer can edit only their own note | *Riya's "I paid" to Aman stays pending until Aman (not Karan) confirms it* |
| Private messages | A third member reads a DM | Messages with `scope: 'dm'` are readable only by the two `dmUids` | *a private message can be read only by its two people*; e2e chat privacy test |
| Hidden phone numbers | Other members see a number the owner hid | Stored in `users/{uid}`, readable and writable only by that user | rules + e2e |
| AI quota and keys | The AI route used as a free, anonymous LLM proxy; key leaks | Firebase ID token verified (RS256, issuer, audience, expiry) with `jose`; per-user (8/min, 150/day), per-IP (20/min) and per-instance (120/min) sliding-window limits with bounded memory; keys only in server env vars | [`tests/unit/ai-route.test.ts`](tests/unit/ai-route.test.ts) · [`tests/unit/rate-limit.test.ts`](tests/unit/rate-limit.test.ts) |
| AI input and output | Oversized or malformed input; prompt injection; unsafe output | zod limits on every field (400 with field names); trip text is sent as data in a fixed system prompt; replies must be JSON that passes a zod schema; the model can't write to the database or change an amount, and every AI suggestion is shown to the user before it is saved | `ai-route.test.ts`; [`schemas.ts`](src/lib/ai/schemas.ts) |
| Browser | XSS, clickjacking, mixed content, data exfiltration | CSP with an allow-listed `connect-src`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri`/`form-action 'self'`; HSTS; `X-Frame-Options: DENY`; nosniff; Referrer- and Permissions-Policy; AI Markdown rendered with `skipHtml` | [`tests/unit/security-headers.test.ts`](tests/unit/security-headers.test.ts) |

## Secrets

- No secrets are committed, now or in history. [`.env.example`](.env.example) lists every variable.
- The `NEXT_PUBLIC_FIREBASE_*` values are the public web config. Firebase protects the data with the security rules above, not by hiding this config.
- AI provider keys are read only by server code (`import "server-only"`), and are set in Vercel's encrypted environment settings.

## Dependencies

`npm audit --omit=dev --audit-level=high` runs in CI and currently reports 0 vulnerabilities. A patched `@grpc/grpc-js` is pinned through `overrides` in `package.json`.

## Known limits

- **`'unsafe-inline'` scripts.** The pages are prerendered once and served from the CDN, so a fresh nonce per request isn't possible. Next.js needs its inline bootstrap scripts, and so does the theme script. Everything else in the CSP is an allow-list (`connect-src`, `img-src`, `frame-src`), and `object-src`, `base-uri`, `form-action` and `frame-ancestors` are locked down. The user content that could carry script is chat text and AI Markdown, which React escapes, and Markdown is rendered with `skipHtml`.

- **Explicit inclusion of an off-trip member.** The rule that only an admin may include such a member in an expense is enforced in the UI and again in the money engine: `chargeableParticipants` drops an off-trip person unless the share is flagged `explicit`. The Firestore rules don't inspect the participants list, because the rules language can't loop over a list.
- **Rate limits.** They are kept in memory per server instance, so they are a speed bump, not a hard global quota. The AI providers enforce their own quotas behind them.
- **Identity.** It is device-based (Firebase anonymous auth). Someone who clears their browser data gets a new identity, and an admin can re-add them.
