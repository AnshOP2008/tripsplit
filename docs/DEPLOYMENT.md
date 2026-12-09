# Deployment

TripSplit is a Next.js app on **Vercel**, a host the problem statement allows (§7), with **Firebase** (Cloud Firestore and Anonymous Auth) as the database. There's no server to manage.

## One-time setup

1. **Firebase:** create a project and add a Web app. Enable **Authentication → Anonymous**, then create a **Firestore** database.
2. **Rules:** `npx firebase-tools deploy --only firestore:rules --project <project-id>`. Run `npm run test:rules:emu` first; it must pass.
3. **Vercel:** import the repo and add the variables from [`.env.example`](../.env.example). Only the `NEXT_PUBLIC_FIREBASE_*` values are required; the AI keys are optional and server-only.

## Release checklist (what we run for every change)

```bash
npm run lint && npm run typecheck && npm run coverage   # static checks + unit tests with thresholds
npm run test:rules:emu                                  # security rules in the emulators
npm run emulators & npm run dev:emu                     # local app on the emulators (:3100)
E2E_BASE_URL=http://localhost:3100 npx playwright test  # 20 e2e incl. axe
npm run build
git push                                                # CI: check, security-rules and e2e jobs
npx vercel --prod --yes                                 # deploy
node scripts/verify-live.mjs                            # live smoke: pages, headers, 404, health, AI auth
E2E_BASE_URL=https://tripsplit-gdg.vercel.app npx playwright test   # e2e against production
```

## Rollback

Every Vercel deployment is immutable. If production misbehaves, promote the previous deployment in the Vercel dashboard (Deployments → ⋯ → *Promote to Production*). Firestore rules roll back by redeploying the previous `firestore.rules` from git.

## Health

`GET /api/health` returns `{ ok: true }` without touching the database or the AI, which makes it suitable for uptime monitors.
