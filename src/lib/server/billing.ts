// Logique d'abonnement partagée par les webhooks (Wave, FedaPay) et la vérification au retour du client.
import { serviceClient } from "./supabase-server";
import { getCheckoutSession } from "./wave";
import { getFedapayTransaction, fedapayPaid } from "./fedapay";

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
 * Même principe pour FedaPay : l'état est relu auprès de l'API FedaPay (jamais depuis l'URL de retour
 * ni depuis le seul contenu du webhook), et la transaction doit porter la référence de ce paiement.
 */
export async function reconcileFedapayPayment(paymentId: string, transactionId: string): Promise<PaymentState> {
  const db = serviceClient();
  const tx = await getFedapayTransaction(transactionId);
  const ref = tx.merchant_reference ?? (tx.custom_metadata?.payment_id as string | undefined) ?? null;

  if (ref !== paymentId) {
    await db.rpc("billing_close_payment", { p_payment: paymentId, p_status: "échoué", p_note: "Transaction FedaPay d'un autre paiement" });
    return "échoué";
  }

  if (fedapayPaid(tx.status)) {
    const amount = Number(tx.amount);
    const { data, error } = await db.rpc("billing_confirm_payment", {
      p_payment: paymentId,
      p_provider_ref: String(tx.id),
      p_txn: tx.reference ?? String(tx.id),
      p_amount: Number.isInteger(amount) ? amount : -1,
      p_currency: tx.currency?.iso ?? "XOF",
    });
    if (error) throw error;
    return (data?.status ?? "en_attente") as PaymentState;
  }

  if (["declined", "canceled", "refunded", "expired"].includes(tx.status)) {
    const status = tx.status === "expired" ? "expiré" : "échoué";
    await db.rpc("billing_close_payment", {
      p_payment: paymentId,
      p_status: status,
      p_note: tx.status === "declined" ? "Paiement refusé" : tx.status === "canceled" ? "Paiement annulé" : null,
    });
    return status;
  }
  return "en_attente";
}
