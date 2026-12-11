import { requireUser, serviceClient, jsonError, dbMessage, HttpError, SITE_URL } from "@/lib/server/supabase-server";
import { createCheckoutSession, waveConfigured } from "@/lib/server/wave";

/**
 * Démarre le paiement d'un abonnement.
 * 1. La base crée un paiement « en attente » et calcule elle-même le montant (forfait × période).
 * 2. Wave crée la page de paiement ; le client y est redirigé.
 * Le forfait n'est activé qu'après confirmation par Wave (webhook ou vérification au retour).
 */
export async function POST(request: Request) {
  try {
    if (!waveConfigured()) throw new HttpError(503, "Le paiement en ligne n'est pas encore activé. Écrivez-nous sur WhatsApp.");
    const { client } = await requireUser(request);

    const body = (await request.json().catch(() => ({}))) as { plan?: unknown; cycle?: unknown };
    const plan = typeof body.plan === "string" ? body.plan : "";
    const cycle = typeof body.cycle === "string" ? body.cycle : "";

    const { data: payment, error } = await client.rpc("billing_start_payment", { p_plan: plan, p_cycle: cycle, p_provider: "wave" });
    if (error) throw new HttpError(400, dbMessage(error.message));

    const back = `${SITE_URL}/settings?tab=billing&paiement=${payment.id}`;
    const db = serviceClient();
    try {
      const session = await createCheckoutSession({
        amount: payment.amount,
        clientReference: payment.id,
        successUrl: back,
        errorUrl: `${back}&echec=1`,
      });
      const { error: saveErr } = await db
        .from("payments")
        .update({ provider_ref: session.id, checkout_url: session.wave_launch_url })
        .eq("id", payment.id);
      if (saveErr) throw saveErr;
      return Response.json({ url: session.wave_launch_url, payment_id: payment.id });
    } catch (err) {
      await db.rpc("billing_close_payment", { p_payment: payment.id, p_status: "échoué", p_note: "Création de la session Wave impossible" });
      throw err;
    }
  } catch (err) {
    return jsonError(err);
  }
}
