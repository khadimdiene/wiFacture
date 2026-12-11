import { waveConfigured } from "@/lib/server/wave";

/** Indique au navigateur quels moyens de paiement en ligne sont activés. */
export async function GET() {
  return Response.json(
    { wave: waveConfigured() && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
