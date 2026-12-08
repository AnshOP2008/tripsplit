# ADR 0008: Optimistic concurrency with a `version` field

**Status:** Accepted

## Context

Two people can edit the same stop or expense at once (§5). Last-write-wins silently loses one edit; locks need a server and break offline.

## Decision

Stops and expenses carry an integer `version`. An update must raise it by exactly 1, and `firestore.rules` enforces this (`bumpsVersion`). The client's `versionedUpdate` (`src/lib/db/ops-core.ts`) runs a transaction; if the read quota is exhausted it falls back to a single write of `version + 1`, which the rules still check, and a stale value becomes a `ConflictError` the UI reports. Other errors are passed through.

## Consequences

- Neither of two simultaneous edits is lost silently; the second editor is told and keeps their text. Tests: rules *a stale edit (version not bumped by exactly 1) is rejected, so no edit is silently lost*, the unit tests in `tests/unit/versioned-update.test.ts`, and an end-to-end test of two people editing one stop.
- The rule is enforced on the server, so a hostile client cannot skip it.
- A rejected edit costs the user a retry. The fallback path trades a transaction for availability when the quota runs out.

**Where in the code:** `firestore.rules`, `src/lib/db/ops-core.ts`

[All decisions](../DECISIONS.md)
