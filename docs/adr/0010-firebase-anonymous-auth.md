# ADR 0010: Firebase anonymous auth, joining with just a name

**Status:** Accepted

## Context

Travellers should not hit a sign-in wall in the middle of a trip, and evaluators should be able to try the app in one click.

## Decision

Every visitor is signed in with `signInAnonymously` on first load (`src/lib/session.tsx`) and joins a trip with a name. The Firebase ID token gives a stable uid for the rules and for the AI route. We rejected email and OAuth sign-up.

## Consequences

- Frictionless onboarding; the demo trip opens in one click.
- Identity is per device: clearing browser data gives a new identity, and someone with two devices appears as two members unless an admin handles it. This is listed in the Known limitations.
- "Signed in" does not mean trusted, so every permission is checked by the rules by membership and role, and abuse of the AI route is limited by token verification and rate limits.

**Where in the code:** `src/lib/session.tsx`, `src/lib/ai/verify-user.ts`

[All decisions](../DECISIONS.md)
