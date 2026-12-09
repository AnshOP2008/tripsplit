import { NextResponse } from "next/server";

/** Liveness check for uptime monitors: no database or AI call, so it is free and always fast. */
export function GET() {
  return NextResponse.json(
    {
      ok: true,
      service: "tripsplit",
      aiConfigured: Boolean(process.env.GEMINI_API_KEY || process.env.GROQ_API_KEY),
      time: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
