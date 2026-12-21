// Intégration SasPay (https://docs.saspay.me) : page de paiement hébergée, Mobile Money de 18 pays africains
// (Sénégal : Wave, Orange Money, Free Money, Wizall ; Côte d'Ivoire, Bénin, Mali, Burkina, Togo, Niger, Cameroun…).
// Variables d'environnement (serveur uniquement, dans Vercel — jamais dans le code) :
//   SASPAY_SECRET_KEY      clé secrète (sk_live_… ou sk_test_…), scope PAYIN ou BOTH
//   SASPAY_WEBHOOK_SECRET  secret de signature du webhook (affiché une seule fois dans le tableau de bord SasPay)
//   SASPAY_ENV             facultatif : « live » ou « sandbox » (déduit de la clé sinon)
import { createHmac, timingSafeEqual } from "node:crypto";
import { HttpError } from "./supabase-server";

export type SaspaySessionStatus = "PENDING" | "PAID" | "EXPIRED" | "CANCELLED";

export interface SaspaySession {
  id: string;
  checkout_url: string;
  amount: string; // décimal, ex. « 5000.00 »
  currency: string;
  status: SaspaySessionStatus;
  metadata: Record<string, unknown> | null;
  paid_at: string | null;
  transaction: unknown;
}

export function saspayConfigured() {
  return Boolean(process.env.SASPAY_SECRET_KEY);
}

function baseUrl() {
  const key = process.env.SASPAY_SECRET_KEY ?? "";
  // C'est l'adresse (et non le préfixe de la clé) qui choisit l'environnement chez SasPay.
  const env = (process.env.SASPAY_ENV ?? (key.startsWith("sk_test") ? "sandbox" : "live")).toLowerCase();
  return env === "sandbox" ? "https://sandbox-api.saspay.me/api/v1" : "https://api.saspay.me/api/v1";
}

async function call<T>(path: string, init: { method: "GET" | "POST"; body?: object }): Promise<T> {
  const key = process.env.SASPAY_SECRET_KEY;
  if (!key) throw new HttpError(503, "Le paiement en ligne n'est pas encore activé.");
  const res = await fetch(`${baseUrl()}${path}`, {
    method: init.method,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) {
    console.error("SasPay API", res.status, text.slice(0, 500));
    throw new HttpError(502, "Le service de paiement ne répond pas correctement. Réessayez dans un instant.");
  }
  const body = JSON.parse(text) as Record<string, unknown>;
  // Réponses enveloppées { success, data, code } ou objet direct selon les exemples de la documentation.
  return ((body && typeof body === "object" && "data" in body && body.data ? body.data : body) as T);
}

function checkSession(s: SaspaySession) {
  if (!s || typeof s.id !== "string") throw new HttpError(502, "Réponse inattendue du service de paiement.");
  return s;
}

export async function createSaspayCheckout(input: {
  amount: number;
  description: string;
  returnUrl: string;
  customer: { name: string; email: string; phone?: string | null };
  metadata: Record<string, string>;
}) {
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw new HttpError(400, "Montant invalide.");
  const body: Record<string, unknown> = {
    amount: `${input.amount}.00`,
    currency: "XOF",
    description: input.description.slice(0, 250),
    customer_name: input.customer.name.slice(0, 120),
    customer_email: input.customer.email,
    return_url: input.returnUrl,
    metadata: input.metadata,
  };
  if (input.customer.phone) body.customer_phone = input.customer.phone;
  const s = checkSession(await call<SaspaySession>("/checkout-sessions/", { method: "POST", body }));
  if (!s.checkout_url) throw new HttpError(502, "Le service de paiement n'a pas renvoyé de page de paiement.");
  return s;
}

export async function getSaspayCheckout(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, "Session de paiement invalide.");
  return checkSession(await call<SaspaySession>(`/checkout-sessions/${id}/`, { method: "GET" }));
}

/**
 * Vérifie un webhook SasPay : en-têtes X-Webhook-Signature (hex) et X-Webhook-Timestamp (secondes).
 * Signature = HMAC-SHA256(secret, `${timestamp}.${corps brut}`). Tolérance : 5 minutes.
 */
export function verifySaspayWebhook(rawBody: string, signature: string | null, timestamp: string | null, secret: string, now = Date.now()) {
  if (!signature || !timestamp || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex"), "utf8");
  const given = Buffer.from(signature.trim().toLowerCase(), "utf8");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
