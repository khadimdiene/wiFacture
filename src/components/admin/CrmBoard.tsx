"use client";

import { useEffect, useMemo, useState } from "react";
import { Phone, MessageCircle, Copy, Download, Search, Mail } from "lucide-react";
import { planByCode } from "@/lib/plans";
import { useToast } from "@/components/ui/Toast";

export interface CrmRow {
  id: string;
  name: string;
  owner_email: string | null;
  owner_name: string | null;
  phone: string | null;
  plan: string;
  effective_plan: string;
  plan_expires_at: string | null;
  is_trial: boolean;
  status: string;
  stores_count: number;
  users_count: number;
  products_count: number;
  sales_30d: number;
  invoices_count: number;
  created_at: string;
  last_activity_at?: string | null;
}

type Segment = "trial" | "ended" | "free" | "renew" | "inactive" | "all";
const DAY = 86_400_000;
const CONTACT_KEY = "wf-crm-contacted";
const fmt = (d: string) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "2-digit" });

function waNumber(phone: string | null) {
  const d = (phone ?? "").replace(/\D/g, "");
  if (d.length < 9) return null;
  return d.length === 9 ? `221${d}` : d.replace(/^00/, "");
}

/**
 * Relances commerciales : qui appeler aujourd'hui pour passer au Pro.
 * Numéro cliquable (appel, WhatsApp), email, état de l'essai, dernière activité et export CSV.
 */
export function CrmBoard({
  rows, now, lastCampaign, reminder, onManage,
}: {
  rows: CrmRow[];
  now: number;
  lastCampaign: Record<string, string>;
  reminder: (r: CrmRow) => string;
  onManage: (id: string) => void;
}) {
  const toast = useToast();
  const [segment, setSegment] = useState<Segment>("trial");
  const [search, setSearch] = useState("");
  const [contacted, setContacted] = useState<Record<string, string>>({});

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        setContacted(JSON.parse(localStorage.getItem(CONTACT_KEY) ?? "{}"));
      } catch {
        /* rien */
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);
  const markContacted = (id: string) => {
    const next = { ...contacted, [id]: new Date().toISOString() };
    setContacted(next);
    localStorage.setItem(CONTACT_KEY, JSON.stringify(next));
  };

  const days = (iso: string | null | undefined) => (iso ? Math.ceil((new Date(iso).getTime() - now) / DAY) : null);
  const idle = (r: CrmRow) => {
    const last = r.last_activity_at ?? r.created_at;
    return Math.floor((now - new Date(last).getTime()) / DAY);
  };
  const inSegment = (r: CrmRow, s: Segment) => {
    const left = days(r.plan_expires_at);
    switch (s) {
      case "trial": return r.is_trial && r.effective_plan !== "gratuit";
      case "ended": return r.plan !== "gratuit" && r.effective_plan === "gratuit";
      case "free": return r.plan === "gratuit";
      case "renew": return !r.is_trial && r.effective_plan !== "gratuit" && left !== null && left <= 30;
      case "inactive": return idle(r) >= 14;
      default: return true;
    }
  };

  const segments: [Segment, string][] = [
    ["trial", "Essais en cours"],
    ["ended", "Essais / forfaits terminés"],
    ["free", "Gratuits"],
    ["renew", "À renouveler (30 j)"],
    ["inactive", "Inactifs 14 j+"],
    ["all", "Tous"],
  ];

  const q = search.trim().toLowerCase();
  const list = useMemo(() => {
    const out = rows.filter(
      (r) =>
        r.status === "actif" &&
        inSegment(r, segment) &&
        (!q || [r.name, r.owner_name, r.owner_email, r.phone].some((v) => (v ?? "").toLowerCase().includes(q))),
    );
    // Les plus urgents d'abord : fin d'essai la plus proche, sinon les plus récents inscrits.
    return out.sort((a, b) => {
      const da = days(a.plan_expires_at) ?? 9999;
      const db = days(b.plan_expires_at) ?? 9999;
      if (segment === "trial" || segment === "renew") return da - db;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, segment, q, now]);

  const stateLabel = (r: CrmRow) => {
    const left = days(r.plan_expires_at);
    if (r.is_trial && r.effective_plan !== "gratuit") return { text: `Essai · ${left} j restant${(left ?? 0) > 1 ? "s" : ""}`, cls: (left ?? 99) <= 3 ? "bg-red-50 text-red-700" : "bg-wax-light text-amber-900" };
    if (r.plan !== "gratuit" && r.effective_plan === "gratuit") return { text: r.is_trial ? "Essai terminé" : `${planByCode(r.plan).name} expiré`, cls: "bg-red-50 text-red-700" };
    if (r.plan === "gratuit") return { text: "Gratuit", cls: "bg-gray-100 text-gray-700" };
    return { text: `${planByCode(r.effective_plan).name}${left !== null ? ` · ${left} j` : ""}`, cls: "bg-sky-50 text-sky-800" };
  };

  const exportCsv = () => {
    const head = ["Entreprise", "Propriétaire", "Téléphone", "Email", "État", "Inscrite le", "Dernière activité", "Boutiques", "Utilisateurs", "Produits", "Ventes 30 j", "Contacté le"];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = list.map((r) =>
      [
        r.name, r.owner_name, r.phone, r.owner_email, stateLabel(r).text, fmt(r.created_at),
        r.last_activity_at ? fmt(r.last_activity_at) : "", r.stores_count, r.users_count, r.products_count, r.sales_30d,
        contacted[r.id] ? fmt(contacted[r.id]) : lastCampaign[r.id] ? fmt(lastCampaign[r.id]) : "",
      ].map(esc).join(";"),
    );
    const blob = new Blob(["﻿" + [head.map(esc).join(";"), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `wifacture-relances-${segment}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Numéro copié");
    } catch {
      /* presse-papiers indisponible */
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-500">
        Les comptes à appeler pour passer au Pro, les plus urgents en premier. « Contacté » est noté sur cet appareil quand vous appelez ou écrivez.
      </p>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nom, téléphone ou email"
            className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 focus:border-sky-500 focus:outline-none"
          />
        </div>
        <button onClick={exportCsv} disabled={!list.length} className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 text-sm font-semibold text-ink disabled:opacity-50">
          <Download className="h-4 w-4" /> <span className="hidden sm:inline">Exporter</span> CSV
        </button>
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 hide-scrollbar sm:mx-0 sm:px-0">
        {segments.map(([id, label]) => (
          <button
            key={id}
            onClick={() => setSegment(id)}
            className={`h-9 shrink-0 rounded-full px-3.5 text-sm font-medium ${segment === id ? "bg-sky-600 text-white" : "border border-gray-200 bg-white text-ink"}`}
          >
            {label} <span className="opacity-70">{rows.filter((r) => r.status === "actif" && inSegment(r, id)).length}</span>
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="py-10 text-center text-sm text-gray-500">Personne à relancer dans cette liste.</p>
      ) : (
        <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white">
          {list.map((r) => {
            const st = stateLabel(r);
            const wa = waNumber(r.phone);
            const tel = r.phone ? r.phone.replace(/[^\d+]/g, "") : null;
            const last = contacted[r.id] ?? lastCampaign[r.id];
            const inactiveDays = idle(r);
            return (
              <li key={r.id} className="px-4 py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <button onClick={() => onManage(r.id)} className="min-w-0 text-left" title="Gérer l'abonnement">
                    <p className="truncate font-semibold text-ink">{r.name}</p>
                    <p className="truncate text-xs text-gray-500">{r.owner_name || "Propriétaire"} · inscrite le {fmt(r.created_at)}</p>
                  </button>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${st.cls}`}>{st.text}</span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {tel ? (
                    <a href={`tel:${tel}`} onClick={() => markContacted(r.id)} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-ink px-3 text-sm font-semibold text-white">
                      <Phone className="h-4 w-4" /> {r.phone}
                    </a>
                  ) : (
                    <span className="text-xs text-gray-400">Pas de téléphone</span>
                  )}
                  {wa && (
                    <a
                      href={`https://wa.me/${wa}?text=${encodeURIComponent(reminder(r))}`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => markContacted(r.id)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-ink"
                    >
                      <MessageCircle className="h-4 w-4 text-[#25D366]" /> WhatsApp
                    </a>
                  )}
                  {r.phone && (
                    <button onClick={() => copy(r.phone!)} className="flex h-10 w-10 items-center justify-center rounded-xl border border-gray-200 text-gray-600" aria-label={`Copier le numéro de ${r.name}`}>
                      <Copy className="h-4 w-4" />
                    </button>
                  )}
                  {r.owner_email && (
                    <a href={`mailto:${r.owner_email}`} onClick={() => markContacted(r.id)} className="flex h-10 w-10 items-center justify-center rounded-xl border border-gray-200 text-gray-600" aria-label={`Écrire à ${r.owner_email}`} title={r.owner_email}>
                      <Mail className="h-4 w-4" />
                    </a>
                  )}
                </div>

                <p className="mt-2 text-xs text-gray-500">
                  {r.stores_count} boutique(s) · {r.users_count} utilisateur(s) · {r.products_count} produit(s) · {Number(r.sales_30d).toLocaleString("fr-FR")} F de ventes en 30 j
                  {" · "}
                  <span className={inactiveDays >= 14 ? "font-semibold text-amber-800" : ""}>
                    {inactiveDays === 0 ? "actif aujourd'hui" : `dernière activité il y a ${inactiveDays} j`}
                  </span>
                  {last && <span className="text-gray-400"> · contacté le {fmt(last)}</span>}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
