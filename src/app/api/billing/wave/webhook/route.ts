import { verifyWaveWebhook } from "@/lib/server/wave";
import { reconcileWavePayment } from "@/lib/server/billing";
import { serviceClient } from "@/lib/server/supabase-server";

/**
 * Webhook Wave (à déclarer dans le portail Wave Business, mode « Signing Secret ») :
 *   URL : https://<votre-domaine>/api/billing/wave/webhook
 * 1. La signature HMAC est vérifiée sur le corps brut.
 * 2. L'état de la session est revérifié auprès de l'API Wave avant toute activation.
 * 3. Le traitement est idempotent : un même événement reçu deux fois n'active qu'une fois.
 */
export async function POST(request: Request) {
  const secret = process.env.WAVE_WEBHOOK_SECRET;
  if (!secret) return new Response("Webhook non configuré", { status: 503 });

  const raw = await request.text();
  if (!verifyWaveWebhook(raw, request.headers.get("wave-signature"), secret)) {
    return new Response("Signature invalide", { status: 401 });
  }

  let event: { type?: string; data?: { id?: string; client_reference?: string | null } };
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("Corps invalide", { status: 400 });
  }

  const sessionId = event.data?.id;
  const paymentId = event.data?.client_reference;
  const relevant = event.type === "checkout.session.completed" || event.type === "checkout.session.payment_failed";
  if (!relevant || !sessionId || !paymentId || !/^[0-9a-f-]{36}$/i.test(paymentId)) {
    return Response.json({ ignored: true });
  }

  try {
    // Le paiement doit exister et correspondre à cette session (ou ne pas encore en avoir).
    const { data: pay } = await serviceClient().from("payments").select("id, provider_ref").eq("id", paymentId).maybeSingle();
    if (!pay || (pay.provider_ref && pay.provider_ref !== sessionId)) return Response.json({ ignored: true });

    const status = await reconcileWavePayment(paymentId, sessionId);
    return Response.json({ status });
  } catch (err) {
    console.error("Webhook Wave", err);
    // 500 : Wave renverra l'événement plus tard.
    return new Response("Erreur temporaire", { status: 500 });
  }
}
