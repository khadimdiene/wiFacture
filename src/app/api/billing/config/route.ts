import { waveConfigured } from "@/lib/server/wave";
import { fedapayConfigured } from "@/lib/server/fedapay";

/** Indique au navigateur quels moyens de paiement en ligne sont activés. */
export async function GET() {
  const server = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  return Response.json(
    { wave: waveConfigured() && server, fedapay: fedapayConfigured() && server },
    { headers: { "Cache-Control": "no-store" } },
  );
}
