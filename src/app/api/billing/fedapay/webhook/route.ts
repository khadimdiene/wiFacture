import { verifyFedapayWebhook } from "@/lib/server/fedapay";
import { reconcileFedapayPayment } from "@/lib/server/billing";
import { serviceClient } from "@/lib/server/supabase-server";

/**
 * Webhook FedaPay (à déclarer dans le tableau de bord FedaPay › Webhooks) :
 *   URL : https://<votre-domaine>/api/billing/fedapay/webhook
 * 1. La signature X-FEDAPAY-SIGNATURE est vérifiée sur le corps brut.
 * 2. L'état de la transaction est relu auprès de l'API FedaPay avant toute activation.
 * 3. Le traitement est idempotent : un même événement reçu deux fois n'active qu'une fois.
 */
export async function POST(request: Request) {
  const secret = process.env.FEDAPAY_WEBHOOK_SECRET;
  if (!secret) return new Response("Webhook non configuré", { status: 503 });

  const raw = await request.text();
  if (!verifyFedapayWebhook(raw, request.headers.get("x-fedapay-signature"), secret)) {
    return new Response("Signature invalide", { status: 401 });
  }

  type Entity = { id?: number | string; merchant_reference?: string | null; custom_metadata?: { payment_id?: string } | null };
  let event: { name?: string; entity?: Entity; object?: string; data?: Entity };
  try {
    event = JSON.parse(raw);
  } catch {
    return new Response("Corps invalide", { status: 400 });
  }

  const entity = event.entity ?? event.data ?? {};
  const txId = entity.id != null ? String(entity.id) : "";
  const paymentId = entity.merchant_reference ?? entity.custom_metadata?.payment_id ?? "";
  if (!event.name?.startsWith("transaction.") || !/^\d+$/.test(txId) || !/^[0-9a-f-]{36}$/i.test(paymentId)) {
    return Response.json({ ignored: true });
  }

  try {
    const { data: pay } = await serviceClient().from("payments").select("id, provider, provider_ref").eq("id", paymentId).maybeSingle();
    if (!pay || pay.provider !== "fedapay" || (pay.provider_ref && pay.provider_ref !== txId)) return Response.json({ ignored: true });

    const status = await reconcileFedapayPayment(paymentId, txId);
    return Response.json({ status });
  } catch (err) {
    console.error("Webhook FedaPay", err);
    // 500 : FedaPay renverra l'événement plus tard.
    return new Response("Erreur temporaire", { status: 500 });
  }
}
