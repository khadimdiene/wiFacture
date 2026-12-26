"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { MODULE_MIN_PLAN, ROLE_MODULES, type ModuleKey, type PlanCode } from "@/lib/plans";
import { getActiveCurrency, setActiveCurrency, setActiveLocale } from "@/lib/currency";
import { readLang } from "@/lib/i18n";

export interface Store {
  id: string;
  name: string;
  location: string | null;
}

interface PlanRow {
  code: PlanCode;
  name: string;
  max_stores: number | null;
  max_users: number | null;
  max_products: number | null;
  max_invoices_month: number | null;
  modules: ModuleKey[];
}

export interface OrgContextValue {
  loading: boolean;
  error: string | null;
  userId: string;
  email: string;
  fullName: string;
  isSuperAdmin: boolean;
  org: {
    id: string;
    name: string;
    plan: PlanCode;
    effective_plan: PlanCode;
    billing_cycle: "mensuel" | "annuel";
    plan_expires_at: string | null;
    is_trial: boolean;
    status: "actif" | "suspendu";
    phone: string | null;
  } | null;
  organizations: { id: string; name: string; role: string }[];
  role: string;
  plan: PlanRow | null;
  /** Devise de l'entreprise (code ISO : XOF, GNF, GMD…) */
  currency: string;
  usage: { stores: number; users: number; products: number; invoices_month: number };
  stores: Store[];
  /** Boutique choisie ; null en vue « Toutes les boutiques ». */
  currentStore: Store | null;
  /** Vue globale de toutes les boutiques (propriétaire / administrateurs non rattachés). */
  allStores: boolean;
  /** Le membre peut choisir la vue « Toutes les boutiques ». */
  canViewAllStores: boolean;
  /** Boutique à utiliser pour filtrer les listes : null = toutes. */
  storeFilter: string | null;
  /** Choisit une boutique, ou ALL_STORES pour la vue globale. */
  setCurrentStoreId: (id: string) => void;
  hasModule: (m: ModuleKey) => boolean;
  /** Le module est dans le forfait mais pas autorisé pour ce rôle. */
  roleAllows: (m: ModuleKey) => boolean;
  canWrite: boolean;
  isAdmin: boolean;
  refresh: () => Promise<void>;
  switchOrganization: (id: string) => Promise<void>;
}

const OrgContext = createContext<OrgContextValue | null>(null);

const STORE_KEY = "wifacture.store";
/** Valeur du sélecteur pour la vue globale. */
export const ALL_STORES = "all";

export function OrgProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ctx, setCtx] = useState<any>(null);
  const [stores, setStores] = useState<Store[]>([]);
  const [storeId, setStoreId] = useState<string | null>(null);
  const [currency, setCurrency] = useState("XOF");

  const load = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      router.replace("/login");
      return;
    }

    // Crée l'espace si besoin et accepte les invitations en attente.
    const ensured = await supabase.rpc("ensure_workspace");
    if (ensured.error) {
      setError(
        ensured.error.message.includes("Could not find the function")
          ? "La base de données n'est pas encore à jour. Exécutez le fichier supabase_schema.sql dans Supabase."
          : ensured.error.message,
      );
      setLoading(false);
      return;
    }

    const [{ data: context, error: ctxError }, { data: storeRows }] = await Promise.all([
      supabase.rpc("my_context"),
      supabase.from("stores").select("id, name, location").order("created_at"),
    ]);
    if (ctxError) {
      setError(ctxError.message);
      setLoading(false);
      return;
    }
    // Devise de l'entreprise et langue de l'appareil : appliquées avant l'affichage des montants.
    setActiveLocale(readLang());
    const orgId = context?.organization?.id as string | undefined;
    if (orgId) {
      const { data: cs } = await supabase.from("company_settings").select("currency").eq("organization_id", orgId).limit(1).maybeSingle();
      setActiveCurrency((cs as { currency?: string } | null)?.currency);
    }
    setCurrency(getActiveCurrency());
    setCtx(context);
    // Un caissier rattaché à une boutique ne voit que celle-ci.
    const forced = context?.store_id as string | null;
    const all = (storeRows ?? []) as Store[];
    const list = forced && all.some((s) => s.id === forced) ? all.filter((s) => s.id === forced) : all;
    setStores(list);

    // Boutique courante : celle imposée au membre rattaché, sinon la dernière choisie.
    // Propriétaire / administrateur avec plusieurs boutiques : vue globale par défaut.
    const saved = typeof window !== "undefined" ? localStorage.getItem(STORE_KEY) : null;
    const role = (context?.role as string) ?? "lecture";
    const canAll = !forced && list.length > 1;
    if (canAll && (saved === ALL_STORES || (!saved && (role === "owner" || role === "admin")))) {
      setStoreId(ALL_STORES);
    } else {
      const pick = list.find((s) => s.id === forced) ?? list.find((s) => s.id === saved) ?? list[0] ?? null;
      setStoreId(pick?.id ?? null);
    }
    setError(null);
    setLoading(false);
  }, [router]);

  useEffect(() => {
    load();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_OUT") return;
      // Déconnexion demandée (bouton) ou session terminée d'elle-même : la page de connexion le dit.
      const asked = sessionStorage.getItem(SIGNOUT_KEY) === "1";
      sessionStorage.removeItem(SIGNOUT_KEY);
      router.replace(asked ? "/login?fin=deconnexion" : "/login?fin=expiree");
    });
    return () => sub.subscription.unsubscribe();
  }, [load, router]);

  const value = useMemo<OrgContextValue>(() => {
    const plan: PlanRow | null = ctx?.plan ?? null;
    const role: string = ctx?.role ?? "lecture";
    const roleModules = ROLE_MODULES[role] ?? [];
    const roleAllows = (m: ModuleKey) => roleModules === "all" || roleModules.includes(m) || m === "settings";
    const inPlan = (m: ModuleKey) => (plan?.modules ?? []).includes(m) || MODULE_MIN_PLAN[m] === "gratuit";
    const canViewAllStores = !ctx?.store_id && stores.length > 1;
    const allStores = canViewAllStores && storeId === ALL_STORES;
    const currentStore = allStores ? null : stores.find((s) => s.id === storeId) ?? stores[0] ?? null;
    return {
      loading,
      error,
      userId: ctx?.user_id ?? "",
      email: ctx?.email ?? "",
      fullName: ctx?.full_name ?? "",
      isSuperAdmin: !!ctx?.is_super_admin,
      org: ctx?.organization ?? null,
      organizations: ctx?.organizations ?? [],
      role,
      plan,
      currency,
      usage: ctx?.usage ?? { stores: 0, users: 0, products: 0, invoices_month: 0 },
      stores,
      currentStore,
      allStores,
      canViewAllStores,
      storeFilter: allStores ? null : currentStore?.id ?? null,
      setCurrentStoreId: (id: string) => {
        if (ctx?.store_id && ctx.store_id !== id) return; // membre rattaché à une boutique
        if (id === ALL_STORES && !canViewAllStores) return;
        setStoreId(id);
        localStorage.setItem(STORE_KEY, id);
      },
      hasModule: inPlan,
      roleAllows,
      canWrite: role !== "lecture" && ctx?.organization?.status === "actif",
      isAdmin: role === "owner" || role === "admin",
      refresh: load,
      switchOrganization: async (id: string) => {
        await supabase.rpc("switch_organization", { p_org: id });
        localStorage.removeItem(STORE_KEY);
        await load();
        router.push("/menu");
      },
    };
  }, [ctx, stores, storeId, currency, loading, error, load, router]);

  return <OrgContext.Provider value={value}>{children}</OrgContext.Provider>;
}

export function useOrg() {
  const value = useContext(OrgContext);
  if (!value) throw new Error("useOrg doit être utilisé dans <OrgProvider>");
  return value;
}

/** Message lisible pour les erreurs renvoyées par la base. */
const SIGNOUT_KEY = "wure.signout";

/** Déconnexion depuis le menu : la page de connexion confirme « Vous êtes déconnecté ». */
export async function signOutWithNotice() {
  sessionStorage.setItem(SIGNOUT_KEY, "1");
  const { error } = await supabase.auth.signOut();
  if (error) {
    // Hors ligne ou serveur injoignable : la session locale est quand même effacée.
    await supabase.auth.signOut({ scope: "local" });
  }
}

export function friendlyError(message: string | undefined | null): string {
  if (!message) return "Une erreur est survenue. Réessayez.";
  if (message.includes("LIMITE_FORFAIT:")) return message.split("LIMITE_FORFAIT:")[1].trim();
  if (message.includes("row-level security"))
    return "Action non autorisée : votre rôle ou votre forfait ne le permet pas, ou l'espace est suspendu.";
  if (message.includes("duplicate key")) return "Cette référence existe déjà dans votre entreprise.";
  return message;
}
