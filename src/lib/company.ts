"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { DEFAULT_BRAND, extractLogoColor, isHexColor } from "@/lib/brand-color";

export interface CompanySettings {
  id?: string;
  legal_name?: string | null;
  logo_url?: string | null;
  social_address?: string | null;
  email?: string | null;
  pro_phone?: string | null;
  ninea?: string | null;
  rccm?: string | null;
  brand_color?: string | null;
  /** L'entreprise facture la TVA (désactivé par défaut : toutes ne la facturent pas). */
  vat_enabled?: boolean | null;
  /** Taux de TVA en %, 18 par défaut (UEMOA). */
  vat_rate?: number | string | null;
}

export const DEFAULT_VAT_RATE = 18;

/** Taux de TVA choisi dans les paramètres (même s'il est désactivé). */
export function companyVatRate(company: CompanySettings | null | undefined) {
  const r = Number(company?.vat_rate);
  return Number.isFinite(r) && r > 0 && r <= 100 ? r : DEFAULT_VAT_RATE;
}

/** Libellé d'un taux : 18 → « 18 % », 5.5 → « 5,5 % ». */
export function formatRate(rate: number) {
  return `${rate.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`;
}

const EVENT = "company:changed";
const cache = new Map<string, Promise<CompanySettings | null>>();

function load(orgId: string) {
  let p = cache.get(orgId);
  if (!p) {
    p = Promise.resolve(
      supabase.from("company_settings").select("*").eq("organization_id", orgId).limit(1).maybeSingle(),
    ).then(({ data }) => (data as CompanySettings | null) ?? null);
    cache.set(orgId, p);
  }
  return p;
}

/** Paramètres de l'entreprise (logo, coordonnées, couleur), chargés une fois et partagés. */
export function useCompanySettings(orgId: string | undefined) {
  const [company, setCompany] = useState<CompanySettings | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!orgId) return;
    let alive = true;
    const run = () =>
      load(orgId).then((c) => {
        if (!alive) return;
        setCompany(c);
        setReady(true);
      });
    run();
    window.addEventListener(EVENT, run);
    return () => {
      alive = false;
      window.removeEventListener(EVENT, run);
    };
  }, [orgId]);
  return { company, ready };
}

/** À appeler après l'enregistrement des paramètres : les factures ouvertes se mettent à jour. */
export function companyChanged() {
  cache.clear();
  window.dispatchEvent(new Event(EVENT));
}

/** Couleur des factures : celle choisie, sinon celle du logo, sinon le violet WURE. */
export function useInvoiceColor(company: CompanySettings | null) {
  const chosen = isHexColor(company?.brand_color) ? company!.brand_color! : null;
  const logo = company?.logo_url ?? "";
  const [fromLogo, setFromLogo] = useState<{ url: string; hex: string | null } | null>(null);
  useEffect(() => {
    if (chosen || !logo) return;
    let alive = true;
    extractLogoColor(logo).then((hex) => alive && setFromLogo({ url: logo, hex }));
    return () => {
      alive = false;
    };
  }, [chosen, logo]);
  if (chosen) return chosen;
  if (logo && fromLogo?.url === logo && fromLogo.hex) return fromLogo.hex;
  return DEFAULT_BRAND;
}
