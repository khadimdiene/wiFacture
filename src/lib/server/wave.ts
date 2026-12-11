// Intégration Wave Checkout (https://docs.wave.com/checkout et /webhook).
// Variables d'environnement (serveur uniquement) :
//   WAVE_API_KEY          clé API Wave Business (wave_sn_prod_…)
//   WAVE_SIGNING_SECRET   optionnel : secret de signature des requêtes, si activé sur la clé
//   WAVE_WEBHOOK_SECRET   secret de signature du webhook (wave_sn_WHS_…)
import { createHmac, timingSafeEqual } from "node:crypto";
import { HttpError } from "./supabase-server";

const API = "https://api.wave.com/v1/checkout/sessions";

export interface WaveSession {
  id: string;
  amount: string;
  currency: string;
  checkout_status: "open" | "complete" | "expired";
  payment_status: "processing" | "cancelled" | "succeeded";
  client_reference: string | null;
  transaction_id: string | null;
  wave_launch_url: string;
  when_expires: string;
  last_payment_error?: { code: string; message: string } | null;
}

export function waveConfigured() {
  return Boolean(process.env.WAVE_API_KEY);
}

function headers(body: string) {
  const key = process.env.WAVE_API_KEY;
  if (!key) throw new HttpError(503, "Le paiement Wave n'est pas encore activé.");
  const h: Record<string, string> = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  const signing = process.env.WAVE_SIGNING_SECRET;
  if (signing) {
    const t = Math.floor(Date.now() / 1000);
    const sig = createHmac("sha256", signing).update(`${t}${body}`).digest("hex");
    h["Wave-Signature"] = `t=${t},v1=${sig}`;
  }
  return h;
}

async function call<T>(path: string, init: { method: "GET" | "POST"; body?: object }): Promise<T> {
  const body = init.body ? JSON.stringify(init.body) : "";
  const res = await fetch(`${API}${path}`, {
    method: init.method,
    headers: headers(body),
    body: init.body ? body : undefined,
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) {
    console.error("Wave API", res.status, text.slice(0, 500));
    throw new HttpError(502, "Wave ne répond pas correctement. Réessayez dans un instant.");
  }
  return JSON.parse(text) as T;
}

export function createCheckoutSession(input: { amount: number; clientReference: string; successUrl: string; errorUrl: string }) {
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw new HttpError(400, "Montant invalide.");
  return call<WaveSession>("", {
    method: "POST",
    body: {
      amount: String(input.amount), // XOF : entier, sans décimales
      currency: "XOF",
      client_reference: input.clientReference,
      success_url: input.successUrl,
      error_url: input.errorUrl,
    },
  });
}

export function getCheckoutSession(id: string) {
  if (!/^cos-[A-Za-z0-9_-]+$/.test(id)) throw new HttpError(400, "Session Wave invalide.");
  return call<WaveSession>(`/${id}`, { method: "GET" });
}

/**
 * Vérifie l'en-tête Wave-Signature d'un webhook : « t=<timestamp>,v1=<hex>[,v1=<hex>] ».
 * Signature = HMAC-SHA256(secret, timestamp + corps brut), en hexadécimal. Tolérance : 5 minutes.
 */
export function verifyWaveWebhook(rawBody: string, header: string | null, secret: string, now = Date.now()) {
  if (!header) return false;
  let timestamp = "";
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const [k, v] = part.trim().split("=", 2);
    if (k === "t") timestamp = v ?? "";
    else if (k === "v1" && v) signatures.push(v);
  }
  if (!/^\d+$/.test(timestamp) || signatures.length === 0) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > 300) return false;

  const expected = Buffer.from(createHmac("sha256", secret).update(timestamp + rawBody).digest("hex"), "utf8");
  return signatures.some((s) => {
    const given = Buffer.from(s, "utf8");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
