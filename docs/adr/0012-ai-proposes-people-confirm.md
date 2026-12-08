# ADR 0012: AI only proposes; people confirm; providers in a fallback chain

**Status:** Accepted

## Context

The problem statement forbids letting a language model do the money maths (§7), and free AI tiers hit rate limits.

## Decision

AI is used to pre-fill forms (parse a sentence, read a receipt), suggest places, write insights and answer chat questions. Every reply must pass a zod schema (`src/lib/ai/schemas.ts`) and is shown to the user before anything is saved; the model never writes to the database or changes an amount. `chatJSON` in `src/lib/ai/providers.ts` tries Gemini first, then Groq, Mistral, OpenRouter and Cerebras, whichever have keys, skipping a provider on rate limit, server error, timeout or invalid JSON, with a cooldown. We rejected AI-computed splits and a single provider.

## Consequences

- The app works fully with no AI: rule-based parsing and in-browser OCR are the fallbacks.
- The fallback chain survives a provider's rate limit, at the cost of different models giving slightly different wording.
- Output is untrusted text: Markdown is rendered with `skipHtml`.
- What is sent to providers is limited and documented in `SECURITY.md`.

**Where in the code:** `src/lib/ai/providers.ts`, `src/lib/ai/schemas.ts`

[All decisions](../DECISIONS.md)
