// Logique d'abonnement partagée par les webhooks (Wave, SasPay) et la vérification au retour du client.
import { serviceClient } from "./supabase-server";
import { getCheckoutSession } from "./wave";
import { getSaspayCheckout } from "./saspay";

export type PaymentState = "payé" | "en_attente" | "échoué" | "expiré" | "introuvable";

/**
 * Interroge Wave sur l'état réel de la session, puis confirme (ou clôt) le paiement en base.
 * On ne se fie jamais au seul contenu d'un webhook ni au retour du navigateur : la source de vérité est l'API Wave.
 */
export async function reconcileWavePayment(paymentId: string, sessionId: string): Promise<PaymentState> {
  const db = serviceClient();
  const session = await getCheckoutSession(sessionId);

  if (session.client_reference !== paymentId) {
    await db.rpc("billing_close_payment", { p_payment: paymentId, p_status: "échoué", p_note: "Session Wave d'un autre paiement" });
    return "échoué";
  }

  if (session.payment_status === "succeeded") {
    const amount = Number(session.amount);
    const { data, error } = await db.rpc("billing_confirm_payment", {
      p_payment: paymentId,
      p_provider_ref: session.id,
      p_txn: session.transaction_id,
      p_amount: Number.isInteger(amount) ? amount : -1,
      p_currency: session.currency,
    });
    if (error) throw error;
    return (data?.status ?? "en_attente") as PaymentState;
  }

  if (session.checkout_status === "expired" || session.payment_status === "cancelled") {
    const status = session.checkout_status === "expired" ? "expiré" : "échoué";
    await db.rpc("billing_close_payment", {
      p_payment: paymentId,
      p_status: status,
      p_note: session.last_payment_error?.message ?? null,
    });
    return status;
  }
  return "en_attente";
}

/**
 * Même principe pour SasPay : l'état est relu auprès de l'API SasPay (jamais depuis l'URL de retour
 * ni depuis le seul contenu du webhook), et la session doit porter l'identifiant de ce paiement.
 */
export async function reconcileSaspayPayment(paymentId: string, sessionId: string): Promise<PaymentState> {
  const db = serviceClient();
  const session = await getSaspayCheckout(sessionId);

  if (session.metadata?.payment_id !== paymentId) {
    await db.rpc("billing_close_payment", { p_payment: paymentId, p_status: "échoué", p_note: "Session SasPay d'un autre paiement" });
    return "échoué";
  }

  if (session.status === "PAID") {
    const amount = Number(session.amount);
    const { data, error } = await db.rpc("billing_confirm_payment", {
      p_payment: paymentId,
      p_provider_ref: session.id,
      p_txn: typeof session.transaction === "string" ? session.transaction : (session.transaction as { id?: string } | null)?.id ?? session.id,
      p_amount: Number.isInteger(amount) ? amount : -1,
      p_currency: session.currency,
    });
    if (error) throw error;
    return (data?.status ?? "en_attente") as PaymentState;
  }

  if (session.status === "EXPIRED" || session.status === "CANCELLED") {
    const status = session.status === "EXPIRED" ? "expiré" : "échoué";
    await db.rpc("billing_close_payment", { p_payment: paymentId, p_status: status, p_note: status === "échoué" ? "Paiement annulé" : null });
    return status;
  }
  return "en_attente";
}

/**
 * Les événements SasPay ne citent pas la session de paiement : à chaque événement (et chaque jour),
 * on revérifie les paiements SasPay encore en attente des 3 derniers jours.
 */
export async function reconcilePendingSaspay(): Promise<{ checked: number; paid: number }> {
  const db = serviceClient();
  const since = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const { data, error } = await db
    .from("payments")
    .select("id, provider_ref")
    .eq("provider", "saspay")
    .eq("status", "en_attente")
    .not("provider_ref", "is", null)
    .gte("created_at", since)
    .limit(50);
  if (error) throw error;
  let paid = 0;
  for (const p of data ?? []) {
    try {
      if ((await reconcileSaspayPayment(p.id, p.provider_ref)) === "payé") paid++;
    } catch (err) {
      console.error("Rapprochement SasPay", p.id, err);
    }
  }
  return { checked: data?.length ?? 0, paid };
}
