/**
 * Forfaits WiFacture — affichage (site, page Abonnement).
 * Les limites réellement appliquées sont dans la table `plans` de la base
 * (voir supabase_schema.sql) : garder les deux synchronisés.
 */

export type PlanCode = "gratuit" | "pro" | "entreprise";

export type ModuleKey =
  | "dashboard"
  | "invoices"
  | "quotes"
  | "orders"
  | "contacts"
  | "pos"
  | "inventory"
  | "purchases"
  | "cessions"
  | "reporting"
  | "team"
  | "settings"
  | "logistics"
  | "manufacturing"
  | "accounting";

export interface PlanInfo {
  code: PlanCode;
  name: string;
  tagline: string;
  priceMonthly: number | null;
  priceYearly: number | null;
  limits: { stores: number | null; users: number | null; products: number | null; invoicesPerMonth: number | null };
  features: string[];
}

export const PLANS: PlanInfo[] = [
  {
    code: "gratuit",
    name: "Gratuit",
    tagline: "Pour démarrer avec une boutique.",
    priceMonthly: 0,
    priceYearly: 0,
    limits: { stores: 1, users: 1, products: 50, invoicesPerMonth: 20 },
    features: [
      "1 boutique, 1 utilisateur",
      "Caisse : espèces, Wave, Orange Money",
      "50 produits en stock",
      "20 factures et devis par mois",
    ],
  },
  {
    code: "pro",
    name: "Pro",
    tagline: "Pour une boutique qui grandit.",
    priceMonthly: 5000,
    priceYearly: 50000,
    limits: { stores: 2, users: 3, products: null, invoicesPerMonth: null },
    features: [
      "2 boutiques, 3 utilisateurs",
      "Produits et factures illimités",
      "Achats fournisseurs et bons de commande",
      "Dépôts-ventes et rapports",
    ],
  },
  {
    code: "entreprise",
    name: "Entreprise",
    tagline: "Toutes vos boutiques, un seul tableau de bord.",
    priceMonthly: null,
    priceYearly: 150000,
    limits: { stores: null, users: null, products: null, invoicesPerMonth: null },
    features: [
      "Boutiques illimitées",
      "Utilisateurs illimités, avec rôles (caissier, comptable…)",
      "Logistique, fabrication et comptabilité",
      "Accompagnement à la mise en place",
    ],
  },
];

export const TRIAL_DAYS = 14;

export function planByCode(code: string | null | undefined): PlanInfo {
  return PLANS.find((p) => p.code === code) ?? PLANS[0];
}

/** Plus petit forfait qui débloque un module (pour les messages « Disponible avec … »). */
export const MODULE_MIN_PLAN: Record<ModuleKey, PlanCode> = {
  dashboard: "gratuit",
  invoices: "gratuit",
  quotes: "gratuit",
  contacts: "gratuit",
  pos: "gratuit",
  inventory: "gratuit",
  settings: "gratuit",
  orders: "pro",
  purchases: "pro",
  cessions: "pro",
  reporting: "pro",
  team: "pro",
  logistics: "entreprise",
  manufacturing: "entreprise",
  accounting: "entreprise",
};

/** Module correspondant à une URL de l'application. */
export function moduleForPath(pathname: string): ModuleKey | null {
  const map: [string, ModuleKey][] = [
    ["/dashboard", "dashboard"],
    ["/invoices", "invoices"],
    ["/quotes", "quotes"],
    ["/orders", "orders"],
    ["/contacts", "contacts"],
    ["/pos", "pos"],
    ["/inventory", "inventory"],
    ["/purchases", "purchases"],
    ["/cessions", "cessions"],
    ["/reporting", "reporting"],
    ["/hr", "team"],
    ["/settings", "settings"],
    ["/logistics", "logistics"],
    ["/manufacturing", "manufacturing"],
    ["/accounting", "accounting"],
  ];
  const hit = map.find(([prefix]) => pathname === prefix || pathname.startsWith(prefix + "/"));
  return hit ? hit[1] : null;
}

export const ROLE_LABELS: Record<string, string> = {
  owner: "Propriétaire",
  admin: "Administrateur",
  comptable: "Comptable",
  commercial: "Commercial",
  caissier: "Caissier",
  lecture: "Lecture seule",
};

/** Modules visibles selon le rôle (le forfait s'applique en plus). */
export const ROLE_MODULES: Record<string, ModuleKey[] | "all"> = {
  owner: "all",
  admin: "all",
  comptable: ["dashboard", "invoices", "quotes", "orders", "contacts", "purchases", "cessions", "reporting", "accounting"],
  commercial: ["dashboard", "invoices", "quotes", "orders", "contacts", "pos", "inventory", "cessions", "logistics"],
  caissier: ["pos", "inventory", "contacts"],
  lecture: "all",
};

export const SUPPORT_WHATSAPP = "221781357607";

export function whatsappLink(message: string) {
  return `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(message)}`;
}

export function formatFcfa(n: number) {
  return `${n.toLocaleString("fr-FR").replace(/ /g, " ")} FCFA`;
}
