// Logique d'abonnement partagée par le webhook Wave et la vérification au retour du client.
import { serviceClient } from "./supabase-server";
import { getCheckoutSession } from "./wave";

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
