import { requireUser, serviceClient, jsonError, dbMessage, HttpError, SITE_URL } from "@/lib/server/supabase-server";
import { createCheckoutSession, waveConfigured } from "@/lib/server/wave";
import { createFedapayTransaction, fedapayConfigured } from "@/lib/server/fedapay";

const PLAN_LABEL: Record<string, string> = { pro: "Pro", entreprise: "Entreprise" };

/**
 * Démarre le paiement d'un abonnement.
 * 1. La base crée un paiement « en attente » et calcule elle-même le montant (forfait × période).
 * 2. Le prestataire (FedaPay ou Wave) crée la page de paiement ; le client y est redirigé.
 * Le forfait n'est activé qu'après confirmation par le prestataire (webhook ou vérification au retour).
 */
export async function POST(request: Request) {
  try {
    const { client, user } = await requireUser(request);

    const body = (await request.json().catch(() => ({}))) as { plan?: unknown; cycle?: unknown; provider?: unknown };
    const plan = typeof body.plan === "string" ? body.plan : "";
    const cycle = typeof body.cycle === "string" ? body.cycle : "";
    const wanted = body.provider === "wave" || body.provider === "fedapay" ? body.provider : null;
    // FedaPay par défaut (plusieurs pays, Mobile Money et cartes), Wave si demandé et activé.
    const provider = wanted === "wave" && waveConfigured() ? "wave" : fedapayConfigured() ? "fedapay" : waveConfigured() ? "wave" : null;
    if (!provider) throw new HttpError(503, "Le paiement en ligne n'est pas encore activé. Écrivez-nous sur WhatsApp.");

    const { data: payment, error } = await client.rpc("billing_start_payment", { p_plan: plan, p_cycle: cycle, p_provider: provider });
    if (error) throw new HttpError(400, dbMessage(error.message));

    const back = `${SITE_URL}/settings?tab=billing&paiement=${payment.id}`;
    const db = serviceClient();
    try {
      let ref: string;
      let url: string;
      if (provider === "fedapay") {
        const fullName = String(user.user_metadata?.full_name ?? user.user_metadata?.name ?? "").trim();
        const [firstname, ...rest] = fullName.split(/\s+/).filter(Boolean);
        const { transaction, url: payUrl } = await createFedapayTransaction({
          amount: payment.amount,
          description: `Abonnement WiFacture ${PLAN_LABEL[plan] ?? plan} (${cycle})`,
          reference: payment.id,
          callbackUrl: back,
          customer: { firstname: firstname || "Client", lastname: rest.join(" ") || "WiFacture", email: user.email },
          metadata: { payment_id: payment.id, organization_id: String(payment.organization_id) },
        });
        ref = String(transaction.id);
        url = payUrl;
      } else {
        const session = await createCheckoutSession({
          amount: payment.amount,
          clientReference: payment.id,
          successUrl: back,
          errorUrl: `${back}&echec=1`,
        });
        ref = session.id;
        url = session.wave_launch_url;
      }
      const { error: saveErr } = await db.from("payments").update({ provider_ref: ref, checkout_url: url }).eq("id", payment.id);
      if (saveErr) throw saveErr;
      return Response.json({ url, payment_id: payment.id, provider });
    } catch (err) {
      await db.rpc("billing_close_payment", {
        p_payment: payment.id,
        p_status: "échoué",
        p_note: `Création de la page de paiement ${provider === "fedapay" ? "FedaPay" : "Wave"} impossible`,
      });
      throw err;
    }
  } catch (err) {
    return jsonError(err);
  }
}
