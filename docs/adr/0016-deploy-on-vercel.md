# ADR 0016: Deployed on Vercel

**Status:** Accepted

## Context

The problem statement lists the allowed hosting options (§7), and the project wants git-based deploys and preview URLs on a free tier.

## Decision

The app is a Next.js application deployed on Vercel, with Firebase for the database and authentication (`docs/DEPLOYMENT.md`). Security headers are set in `next.config.ts`, and AI keys are set as encrypted Vercel environment variables. We rejected Cloud Run and Firebase Hosting.

## Consequences

- Deploys from git, preview URLs, a CDN for the prerendered pages and a free tier.
- The app depends on Vercel's runtime for the AI route; in-memory rate limits are per instance (see ADR 0013 and `SECURITY.md`).
- Firestore rules are deployed to Firebase separately from the Vercel deploy.

**Where in the code:** `docs/DEPLOYMENT.md`, `next.config.ts`

[All decisions](../DECISIONS.md)
