// Intégration FedaPay (https://docs.fedapay.com) : Mobile Money de plusieurs pays et cartes Visa / Mastercard.
// Variables d'environnement (serveur uniquement, à renseigner dans Vercel — jamais dans le code) :
//   FEDAPAY_SECRET_KEY      clé secrète (sk_live_… ou sk_sandbox_…)
//   FEDAPAY_WEBHOOK_SECRET  secret du webhook (wh_live_… / wh_sandbox_…)
//   FEDAPAY_ENV             facultatif : « live » ou « sandbox » (déduit de la clé sinon)
import { createHmac, timingSafeEqual } from "node:crypto";
import { HttpError } from "./supabase-server";

export interface FedapayTransaction {
  id: number;
  reference?: string;
  amount: number;
  status: string;
  merchant_reference?: string | null;
  custom_metadata?: Record<string, unknown> | null;
  currency?: { iso?: string } | null;
  last_error_code?: string | null;
}

/** Statuts FedaPay qui signifient que l'argent a bien été encaissé. */
const PAID = new Set(["approved", "transferred", "approved_partially_refunded", "transferred_partially_refunded"]);
export const fedapayPaid = (status: string) => PAID.has(status);

export function fedapayConfigured() {
  return Boolean(process.env.FEDAPAY_SECRET_KEY);
}

function baseUrl() {
  const key = process.env.FEDAPAY_SECRET_KEY ?? "";
  const env = (process.env.FEDAPAY_ENV ?? (key.startsWith("sk_sandbox") ? "sandbox" : "live")).toLowerCase();
  return env === "sandbox" ? "https://sandbox-api.fedapay.com/v1" : "https://api.fedapay.com/v1";
}

async function call<T>(path: string, init: { method: "GET" | "POST"; body?: object }): Promise<T> {
  const key = process.env.FEDAPAY_SECRET_KEY;
  if (!key) throw new HttpError(503, "Le paiement FedaPay n'est pas encore activé.");
  const res = await fetch(`${baseUrl()}${path}`, {
    method: init.method,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) {
    console.error("FedaPay API", res.status, text.slice(0, 500));
    throw new HttpError(502, "Le service de paiement ne répond pas correctement. Réessayez dans un instant.");
  }
  return JSON.parse(text) as T;
}

/** Les réponses FedaPay sont parfois enveloppées : { "v1/transaction": { … } }. */
function unwrap(body: Record<string, unknown>): FedapayTransaction {
  const inner = (body["v1/transaction"] ?? body.transaction ?? body) as FedapayTransaction;
  if (!inner || typeof inner.id !== "number") throw new HttpError(502, "Réponse inattendue du service de paiement.");
  return inner;
}

export async function createFedapayTransaction(input: {
  amount: number;
  description: string;
  reference: string;
  callbackUrl: string;
  customer: { firstname: string; lastname: string; email?: string | null };
  metadata: Record<string, string>;
}) {
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw new HttpError(400, "Montant invalide.");
  const customer: Record<string, string> = { firstname: input.customer.firstname, lastname: input.customer.lastname };
  if (input.customer.email) customer.email = input.customer.email;
  const created = unwrap(
    await call<Record<string, unknown>>("/transactions", {
      method: "POST",
      body: {
        description: input.description.slice(0, 250),
        amount: input.amount, // XOF : entier, sans décimales
        currency: { iso: "XOF" },
        callback_url: input.callbackUrl,
        merchant_reference: input.reference,
        custom_metadata: input.metadata,
        customer,
      },
    }),
  );
  const token = await call<{ token?: string; url?: string }>(`/transactions/${created.id}/token`, { method: "POST" });
  if (!token.url) throw new HttpError(502, "Le service de paiement n'a pas renvoyé de page de paiement.");
  return { transaction: created, url: token.url };
}

export async function getFedapayTransaction(id: string | number) {
  if (!/^\d+$/.test(String(id))) throw new HttpError(400, "Transaction invalide.");
  return unwrap(await call<Record<string, unknown>>(`/transactions/${id}`, { method: "GET" }));
}

/**
 * Vérifie l'en-tête X-FEDAPAY-SIGNATURE d'un webhook : « t=<timestamp>,s=<hex> ».
 * Signature = HMAC-SHA256(secret, `${timestamp}.${corps brut}`) en hexadécimal. Tolérance : 5 minutes.
 */
export function verifyFedapayWebhook(rawBody: string, header: string | null, secret: string, now = Date.now()) {
  if (!header) return false;
  let timestamp = "";
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const [k, v] = part.trim().split("=", 2);
    if (k === "t") timestamp = v ?? "";
    else if (k === "s" && v) signatures.push(v);
  }
  if (!/^\d+$/.test(timestamp) || signatures.length === 0) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > 300) return false;

  const expected = Buffer.from(createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex"), "utf8");
  return signatures.some((s) => {
    const given = Buffer.from(s, "utf8");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
