# ADR 0011: Permissions enforced in firestore.rules and tested on the emulator

**Status:** Accepted

## Context

The browser talks to Firestore directly, so any client, including one that skips our UI, can send any write. Checking roles only in the UI would not protect anyone.

## Decision

Roles, membership, payment confirmation, DM privacy, join-time sanity, version bumps and size limits are all enforced in `firestore.rules`, and a rules test suite (16 tests, `tests/rules/firestore.rules.test.ts`) runs the real rules on the Firebase emulators in CI. The UI hides what you cannot do, and the rules refuse it anyway.

## Consequences

- The database is the trust boundary, and each rule has a named test (see the threat table in `SECURITY.md`).
- Rules cannot loop over lists or run arbitrary code, which causes the documented explicit-flag limit (ADR 0004).
- Rule changes need emulator tests, which makes CI slower but catches regressions before deploy.

**Where in the code:** `firestore.rules`, `tests/rules/firestore.rules.test.ts`

[All decisions](../DECISIONS.md)
