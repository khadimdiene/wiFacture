import { waveConfigured } from "@/lib/server/wave";
import { saspayConfigured } from "@/lib/server/saspay";

/** Indique au navigateur quels moyens de paiement en ligne sont activés. */
export async function GET() {
  const server = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  return Response.json(
    { wave: waveConfigured() && server, saspay: saspayConfigured() && server },
    { headers: { "Cache-Control": "no-store" } },
  );
}
