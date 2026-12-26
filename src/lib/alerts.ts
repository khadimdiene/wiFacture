/**
 * Alertes d'activité (ventes, factures, caisse, stock) : textes communs à la cloche
 * de l'application et aux notifications envoyées sur le téléphone.
 */

export type AlertKind =
  | "sale"
  | "sale_cancel"
  | "invoice_new"
  | "invoice_paid"
  | "invoice_cancel"
  | "invoice_delete"
  | "cash_close"
  | "stock_low"
  | "stock_out"
  | "transfer";

/** Types d'alertes proposés dans les réglages, dans l'ordre d'affichage. */
export const ALERT_KINDS: { kind: AlertKind; label: string; hint: string }[] = [
  { kind: "sale", label: "Ventes en caisse", hint: "Chaque vente encaissée" },
  { kind: "sale_cancel", label: "Ventes annulées", hint: "Une vente est annulée" },
  { kind: "invoice_new", label: "Nouvelles factures", hint: "Une facture est émise" },
  { kind: "invoice_paid", label: "Factures payées", hint: "Une facture passe à payée" },
  { kind: "invoice_cancel", label: "Factures annulées", hint: "Une facture est annulée" },
  { kind: "invoice_delete", label: "Factures supprimées", hint: "Une facture est supprimée" },
  { kind: "cash_close", label: "Fermetures de caisse", hint: "Avec l'écart entre l'argent compté et l'attendu" },
  { kind: "stock_low", label: "Stock bas", hint: "Un produit atteint son seuil d'alerte" },
  { kind: "stock_out", label: "Ruptures de stock", hint: "Un produit tombe à zéro" },
  { kind: "transfer", label: "Transferts de stock", hint: "Entre boutiques ou depuis le dépôt" },
];

/** Alertes qui méritent l'attention (affichées en rouge). */
export const ALERT_WARN: AlertKind[] = ["sale_cancel", "invoice_cancel", "invoice_delete", "stock_out"];

export interface AlertData {
  ref?: string;
  amount?: number;
  method?: string;
  items?: number;
  customer?: string;
  product?: string;
  stock?: number;
  min?: number;
  expected?: number | null;
  counted?: number | null;
  diff?: number;
  sales?: number;
  count?: number;
  qty?: number;
  from?: string;
  to?: string;
  actor?: string;
  store?: string;
}

/** Titre, texte et page à ouvrir pour une alerte. `money` formate un montant dans la devise de l'entreprise. */
export function alertText(kind: string, d: AlertData, money: (n: number) => string): { title: string; body: string; url: string } {
  const by = d.actor ? ` · par ${d.actor}` : "";
  const where = d.store ? d.store : "";
  const amount = money(Number(d.amount) || 0);
  switch (kind) {
    case "sale":
      return {
        title: `Vente ${amount}`,
        body: [where, d.method, d.items ? `${d.items} article${d.items > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · ") + by,
        url: "/pos",
      };
    case "sale_cancel":
      return { title: `Vente annulée : ${amount}`, body: [where, d.ref].filter(Boolean).join(" · ") + by, url: "/pos" };
    case "invoice_new":
      return { title: `Facture ${d.ref ?? ""} : ${amount}`, body: `Client ${d.customer || "—"}${where ? ` · ${where}` : ""}${by}`, url: "/invoices" };
    case "invoice_paid":
      return { title: `Facture payée : ${amount}`, body: `${d.ref ?? ""} · ${d.customer || "—"}${by}`, url: "/invoices" };
    case "invoice_cancel":
      return { title: `Facture annulée : ${amount}`, body: `${d.ref ?? ""} · ${d.customer || "—"} · articles remis en stock${by}`, url: "/invoices" };
    case "invoice_delete":
      return { title: `Facture supprimée : ${amount}`, body: `${d.ref ?? ""} · ${d.customer || "—"}${by}`, url: "/invoices" };
    case "cash_close": {
      const diff = Number(d.diff) || 0;
      const gap = diff === 0 ? "caisse juste" : diff > 0 ? `${money(diff)} en trop` : `manque ${money(-diff)}`;
      return {
        title: `Caisse fermée${where ? ` : ${where}` : ""}`,
        body: `${money(Number(d.sales) || 0)} encaissés (${d.count ?? 0} vente${(d.count ?? 0) > 1 ? "s" : ""}) · ${gap}${by}`,
        url: "/pos",
      };
    }
    case "stock_low":
      return { title: `Stock bas : ${d.product ?? ""}`, body: `Il en reste ${d.stock ?? 0}${where ? ` à ${where}` : ""}`, url: "/inventory" };
    case "stock_out":
      return { title: `Rupture : ${d.product ?? ""}`, body: `Plus aucun en stock${where ? ` à ${where}` : ""}`, url: "/inventory" };
    case "transfer":
      return { title: `Transfert : ${d.qty ?? 0} × ${d.product ?? ""}`, body: `${d.from || "?"} → ${d.to || "?"}${by}`, url: "/inventory" };
    default:
      return { title: "Activité", body: where, url: "/dashboard" };
  }
}

/** Adresse d'un service de notifications connu (Google, Apple, Mozilla, Microsoft) : rien d'autre n'est contacté. */
export function isPushEndpoint(endpoint: string) {
  try {
    const u = new URL(endpoint);
    if (u.protocol !== "https:") return false;
    const h = u.hostname;
    return (
      h === "fcm.googleapis.com" ||
      h === "android.googleapis.com" ||
      h.endsWith(".push.apple.com") ||
      h.endsWith(".push.services.mozilla.com") ||
      h.endsWith(".notify.windows.com")
    );
  } catch {
    return false;
  }
}
