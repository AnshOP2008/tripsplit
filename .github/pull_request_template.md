## What changed and why

<!-- One or two sentences. Link the issue if there is one. -->

## How it was checked

- [ ] `npm run check` passes (lint, formatting, types, unit tests with coverage gates)
- [ ] `npm run test:rules:emu` passes, if `firestore.rules` or a write path changed
- [ ] `npm run e2e` passes on the emulators, if a screen or flow changed
- [ ] New logic has a unit test; a money change has a property test or an exact worked example

## Money and security

- [ ] Amounts stay integers in minor units; no floating-point totals
- [ ] No new secret, key or token in the code, and nothing private in logs
- [ ] Any new user input is validated (zod on the server, rules in Firestore)
