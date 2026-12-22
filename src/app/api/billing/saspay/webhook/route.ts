import { verifySaspayWebhook } from "@/lib/server/saspay";
import { reconcilePendingSaspay } from "@/lib/server/billing";

/**
 * Webhook SasPay (à déclarer dans le tableau de bord SasPay → Webhooks) :
 *   URL : https://<votre-domaine>/api/billing/saspay/webhook
 *   Événements : transaction.success, transaction.failed, transaction.cancelled
 * 1. La signature HMAC (X-Webhook-Signature / X-Webhook-Timestamp) est vérifiée sur le corps brut.
 * 2. L'événement ne cite pas la session de paiement : on revérifie auprès de l'API SasPay
 *    chaque paiement SasPay encore en attente. Rien n'est activé sur la seule foi du webhook.
 * 3. Idempotent : billing_confirm_payment n'active qu'une fois un même paiement.
 */
// Vérification de l'adresse par SasPay (ou par un navigateur) : l'endpoint répond qu'il est en ligne.
export function GET() {
  return Response.json({ ok: true });
}
export function HEAD() {
  return new Response(null, { status: 200 });
}

export async function POST(request: Request) {
  const secret = process.env.SASPAY_WEBHOOK_SECRET;
  // Le secret n'est affiché par SasPay qu'après la création du webhook : en attendant, on accuse
  // réception sans rien traiter (les paiements restent vérifiés au retour du client et chaque matin).
  if (!secret) return Response.json({ ok: true, configured: false });

  const raw = await request.text();
  const ok = verifySaspayWebhook(raw, request.headers.get("x-webhook-signature"), request.headers.get("x-webhook-timestamp"), secret);
  // Appel non signé (test d'adresse de SasPay, robot) : on répond « en ligne » sans rien traiter.
  // Sans risque : aucun abonnement n'est activé ici sans revérification auprès de l'API SasPay.
  if (!ok) {
    console.warn("Webhook SasPay : signature absente ou invalide, appel ignoré");
    return Response.json({ ok: true, processed: false });
  }

  let event: { event?: string };
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("Corps invalide", { status: 400 });
  }
  const name = event.event ?? request.headers.get("x-webhook-event") ?? "";
  if (name === "webhook.test") return Response.json({ ok: true });
  if (!name.startsWith("transaction.") && !name.startsWith("checkout")) return Response.json({ ignored: true });

  try {
    return Response.json(await reconcilePendingSaspay());
  } catch (err) {
    console.error("Webhook SasPay", err);
    // 500 : SasPay renverra l'événement plus tard.
    return new Response("Erreur temporaire", { status: 500 });
  }
}
