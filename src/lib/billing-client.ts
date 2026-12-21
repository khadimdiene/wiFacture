// Appels du navigateur vers les routes de paiement (/api/billing/*).
import { supabase } from "@/lib/supabase";

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Session expirée : reconnectez-vous.");
  return { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
}

export type PayProvider = "fedapay" | "wave";
export interface PaymentConfig {
  wave: boolean;
  fedapay: boolean;
}

/** Moyens de paiement en ligne activés sur le serveur. */
export async function paymentConfig(): Promise<PaymentConfig> {
  try {
    const res = await fetch("/api/billing/config", { cache: "no-store" });
    const body = await res.json();
    return { wave: Boolean(body.wave), fedapay: Boolean(body.fedapay) };
  } catch {
    return { wave: false, fedapay: false };
  }
}

export async function onlinePaymentEnabled(): Promise<boolean> {
  const c = await paymentConfig();
  return c.wave || c.fedapay;
}

/** Crée le paiement et renvoie l'adresse de la page de paiement (FedaPay ou Wave). */
export async function startCheckout(plan: string, cycle: "mensuel" | "annuel", provider?: PayProvider): Promise<string> {
  const res = await fetch("/api/billing/checkout", { method: "POST", headers: await authHeaders(), body: JSON.stringify({ plan, cycle, provider }) });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.url) throw new Error(body.error ?? "Le paiement n'a pas pu démarrer.");
  return body.url as string;
}

export interface PaymentStatus {
  status: "payé" | "en_attente" | "échoué" | "expiré";
  period_end: string | null;
  plan: string;
  amount: number;
}

export async function paymentStatus(id: string): Promise<PaymentStatus> {
  const res = await fetch(`/api/billing/status?id=${encodeURIComponent(id)}`, { headers: await authHeaders(), cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? "Impossible de vérifier le paiement.");
  return body as PaymentStatus;
}
