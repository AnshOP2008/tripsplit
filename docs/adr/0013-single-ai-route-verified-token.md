# ADR 0013: One AI route with token verification, validation and rate limits

**Status:** Accepted

## Context

A public endpoint that calls paid or quota-limited models would become a free LLM proxy, and provider keys must never reach the browser.

## Decision

All AI calls go through `POST /api/ai/[task]`. It verifies the Firebase ID token with `jose` (RS256, issuer, audience, expiry), applies per-user (8 per minute, 150 per day), per-IP (20 per minute) and per-instance (120 per minute) sliding-window limits, validates the body with zod, and only then calls a provider with a server-only key. Failures return 401, 404, 400 (naming the bad fields), 429 or 503.

## Consequences

- Strangers cannot use the route, malformed input is rejected before any provider call, and keys stay on the server (`import "server-only"`). Tests: `tests/unit/ai-route.test.ts` and `tests/unit/rate-limit.test.ts`.
- Limits are in memory per server instance, so they are a speed bump rather than a global quota; the providers' own quotas stand behind them.
- The IP comes from `x-forwarded-for` and can be spoofed, so the per-user limits matter most.

**Where in the code:** `src/app/api/ai/[task]/route.ts`, `src/lib/ai/verify-user.ts`, `src/lib/ai/providers.ts`

[All decisions](../DECISIONS.md)
