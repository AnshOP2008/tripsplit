# Contributing

Thanks for helping. This page says how to run the project, what the checks enforce, and where code goes.

## Set up

```bash
npm ci
cp .env.example .env.local   # Firebase web config; AI keys are optional
npm run dev                  # http://localhost:3000
```

To work without a real Firebase project, run the emulators (needs Java 21) and the emulator-backed dev server:

```bash
npm run emulators            # Auth :9099, Firestore :8080
npm run dev:emu              # http://localhost:3100, talks only to the emulators
```

## Before you open a pull request

```bash
npm run check                # lint, formatting, types, unit tests with coverage gates
npm run test:rules:emu       # Firestore security-rules tests
npm run e2e                  # Playwright, against the emulators
```

CI runs the same commands, plus `npm audit`, the production build, CodeQL and a secret scan.
A pull request can merge only when all of them pass.

## What the checks enforce

| Check | Limit |
|---|---|
| TypeScript | `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitReturns`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `noUnusedLocals`, `noUnusedParameters` |
| ESLint | Next.js core-web-vitals and TypeScript sets, full `jsx-a11y` recommended set, SonarJS recommended set |
| Complexity | cognitive complexity ≤ 15 per function (no exceptions), nesting depth ≤ 4, ≤ 6 parameters, ≤ 500 lines per file |
| Style | Prettier (100 columns, LF), `eqeqeq`, no `any`, type-only imports marked, no `console.log` |
| Exceptions | every `eslint-disable` names its rule and gives a reason; an unused one fails lint |
| Tests | coverage ≥ 90% overall; money engine ≥ 98% lines and 100% functions |

## Where code goes

- `src/lib/money/`: the money engine. Pure functions, integers in minor units, no React, no Firebase. Every change needs a unit test; rounding or settlement changes also need a property test.
- `src/lib/db/`: every Firestore read and write. Screens never call Firestore directly.
- `src/lib/ai/` and `src/app/api/ai/`: the only server code. Inputs are validated with zod; keys never reach the browser.
- `src/components/trip/`: one file per screen or dialog, using the shared primitives in `src/components/ui/`.
- `firestore.rules`: who may read and write what. Every rule has a test in `tests/rules/`.

## Commit messages

Say what changed and why in plain words, for example: "Settlement: prefer the payer who owes most when two plans tie".

## Reporting security problems

Please don't open a public issue. Follow [SECURITY.md](SECURITY.md).
