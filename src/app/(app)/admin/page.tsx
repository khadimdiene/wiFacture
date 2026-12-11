"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Search, Building2, Store, Users, Wallet, MessageCircle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { friendlyError } from "@/lib/org-context";
import { PLANS, planByCode, formatFcfa } from "@/lib/plans";
import { formatCurrency } from "@/lib/utils";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";

interface OrgRow {
  id: string;
  name: string;
  owner_email: string | null;
  phone: string | null;
  plan: string;
  effective_plan: string;
  billing_cycle: "mensuel" | "annuel";
  plan_expires_at: string | null;
  is_trial: boolean;
  status: "actif" | "suspendu";
  stores_count: number;
  users_count: number;
  products_count: number;
  sales_30d: number;
  invoices_count: number;
  created_at: string;
}

type Filter = "all" | "trial" | "paid" | "free" | "expiring" | "suspended";

export default function AdminPage() {
  const [rows, setRows] = useState<OrgRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<OrgRow | null>(null);

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.rpc("admin_list_organizations");
    if (err) setError(friendlyError(err.message));
    setRows((data ?? []) as OrgRow[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const isPaid = (r: OrgRow) => !r.is_trial && r.effective_plan !== "gratuit";
  const daysLeft = (r: OrgRow) => (r.plan_expires_at ? Math.ceil((new Date(r.plan_expires_at).getTime() - Date.now()) / 86_400_000) : null);

  // Revenu annuel récurrent estimé des abonnements payants en cours.
  const arr = rows.filter(isPaid).reduce((sum, r) => {
    const p = planByCode(r.effective_plan);
    return sum + (r.billing_cycle === "annuel" ? p.priceYearly ?? 0 : (p.priceMonthly ?? 0) * 12);
  }, 0);

  const counts = {
    all: rows.length,
    trial: rows.filter((r) => r.is_trial && r.effective_plan !== "gratuit").length,
    paid: rows.filter(isPaid).length,
    free: rows.filter((r) => r.effective_plan === "gratuit").length,
    expiring: rows.filter((r) => isPaid(r) && (daysLeft(r) ?? 99) <= 15).length,
    suspended: rows.filter((r) => r.status === "suspendu").length,
  };

  const visible = useMemo(
    () =>
      rows.filter((r) => {
        const q = search.toLowerCase();
        if (q && !r.name.toLowerCase().includes(q) && !(r.owner_email ?? "").toLowerCase().includes(q) && !(r.phone ?? "").includes(q)) return false;
        switch (filter) {
          case "trial": return r.is_trial && r.effective_plan !== "gratuit";
          case "paid": return isPaid(r);
          case "free": return r.effective_plan === "gratuit";
          case "expiring": return isPaid(r) && (daysLeft(r) ?? 99) <= 15;
          case "suspended": return r.status === "suspendu";
          default: return true;
        }
      }),
    [rows, search, filter],
  );

  if (loading) return <p className="py-16 text-center text-sm text-gray-500">Chargement…</p>;
  if (error) return <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={Building2} label="Entreprises" value={String(rows.length)} />
        <Stat icon={Wallet} label="Revenu annuel estimé" value={formatFcfa(arr)} />
        <Stat icon={Store} label="Boutiques" value={String(rows.reduce((s, r) => s + Number(r.stores_count), 0))} />
        <Stat icon={Users} label="Utilisateurs" value={String(rows.reduce((s, r) => s + Number(r.users_count), 0))} />
      </div>

      <div className="space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nom, email ou téléphone"
            className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 focus:border-sky-500 focus:outline-none"
          />
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 hide-scrollbar sm:mx-0 sm:px-0">
          {(
            [
              ["all", "Toutes"],
              ["trial", "En essai"],
              ["paid", "Payantes"],
              ["expiring", "Expirent sous 15 j"],
              ["free", "Gratuites"],
              ["suspended", "Suspendues"],
            ] as [Filter, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setFilter(id)}
              className={`h-9 shrink-0 rounded-full px-3.5 text-sm font-medium ${filter === id ? "bg-sky-800 text-white" : "border border-gray-200 bg-white text-ink"}`}
            >
              {label} <span className="opacity-70">{counts[id]}</span>
            </button>
          ))}
        </div>
      </div>

      <ul className="grid gap-3 md:grid-cols-2">
        {visible.map((r) => {
          const left = daysLeft(r);
          return (
            <li key={r.id} className="rounded-2xl border border-gray-200 bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-display text-base font-bold text-ink">{r.name}</p>
                  <p className="truncate text-xs text-gray-500">{r.owner_email ?? "—"}{r.phone ? ` · ${r.phone}` : ""}</p>
                </div>
                <PlanPill row={r} />
              </div>
              <dl className="mt-3 grid grid-cols-4 gap-2 text-center">
                <Mini label="Boutiques" value={r.stores_count} />
                <Mini label="Utilisateurs" value={r.users_count} />
                <Mini label="Produits" value={r.products_count} />
                <Mini label="Factures" value={r.invoices_count} />
              </dl>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
                <span>Ventes 30 j : <b className="text-ink">{formatCurrency(Number(r.sales_30d))}</b></span>
                <span>
                  {r.plan_expires_at
                    ? left! < 0
                      ? `Expiré le ${new Date(r.plan_expires_at).toLocaleDateString("fr-FR")}`
                      : `Jusqu'au ${new Date(r.plan_expires_at).toLocaleDateString("fr-FR")} (${left} j)`
                    : `Inscrite le ${new Date(r.created_at).toLocaleDateString("fr-FR")}`}
                </span>
              </div>
              <div className="mt-3 flex gap-2">
                <Button onClick={() => setEditing(r)} className="h-10 flex-1 rounded-xl bg-sky-700 hover:bg-sky-800">
                  Gérer l'abonnement
                </Button>
                {r.phone && (
                  <a
                    href={`https://wa.me/${r.phone.replace(/\D/g, "")}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-gray-200 text-emerald-600"
                    aria-label={`Écrire à ${r.name} sur WhatsApp`}
                  >
                    <MessageCircle className="h-4 w-4" />
                  </a>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {visible.length === 0 && <p className="py-10 text-center text-sm text-gray-500">Aucune entreprise ne correspond.</p>}

      {editing && <EditSubscription row={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </div>
  );
}

function EditSubscription({ row, onClose, onSaved }: { row: OrgRow; onClose: () => void; onSaved: () => void }) {
  const [plan, setPlan] = useState(row.is_trial ? "entreprise" : row.plan);
  const [cycle, setCycle] = useState<"mensuel" | "annuel">(row.billing_cycle);
  const [expires, setExpires] = useState(row.plan_expires_at ? row.plan_expires_at.slice(0, 10) : "");
  const [status, setStatus] = useState(row.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Raccourci : activer une période à partir d'aujourd'hui (ou de l'échéance en cours si elle est future).
  const extend = (months: number) => {
    const base = row.plan_expires_at && new Date(row.plan_expires_at) > new Date() && !row.is_trial ? new Date(row.plan_expires_at) : new Date();
    base.setMonth(base.getMonth() + months);
    setExpires(base.toISOString().slice(0, 10));
    setCycle(months >= 12 ? "annuel" : "mensuel");
  };

  const save = async () => {
    setBusy(true);
    const { error: err } = await supabase.rpc("admin_update_organization", {
      p_org: row.id,
      p_plan: plan,
      p_billing_cycle: plan === "entreprise" ? "annuel" : cycle,
      p_expires_at: plan === "gratuit" || !expires ? null : new Date(expires + "T23:59:59").toISOString(),
      p_status: status,
    });
    setBusy(false);
    if (err) return setError(friendlyError(err.message));
    onSaved();
  };

  return (
    <Modal isOpen onClose={onClose} title={row.name}>
      <div className="space-y-5">
        <div>
          <p className="mb-2 text-sm font-medium text-gray-700">Forfait</p>
          <div className="grid grid-cols-3 gap-2">
            {PLANS.map((p) => (
              <button
                key={p.code}
                onClick={() => setPlan(p.code)}
                className={`rounded-xl border px-2 py-3 text-sm font-semibold ${plan === p.code ? "border-sky-600 bg-sky-50 text-sky-800" : "border-gray-200 text-ink"}`}
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        {plan !== "gratuit" && (
          <>
            <div>
              <p className="mb-2 text-sm font-medium text-gray-700">Paiement reçu : activer</p>
              <div className="flex flex-wrap gap-2">
                {plan === "pro" && (
                  <button onClick={() => extend(1)} className="rounded-full border border-gray-200 px-3 py-1.5 text-sm">
                    1 mois ({formatFcfa(planByCode("pro").priceMonthly ?? 0)})
                  </button>
                )}
                <button onClick={() => extend(12)} className="rounded-full border border-gray-200 px-3 py-1.5 text-sm">
                  1 an ({formatFcfa(planByCode(plan).priceYearly ?? 0)})
                </button>
              </div>
            </div>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-gray-700">Valable jusqu'au</span>
              <input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} className="h-11 w-full rounded-xl border border-gray-300 px-3" />
            </label>
          </>
        )}

        <label className="flex items-center justify-between rounded-xl border border-gray-200 px-4 py-3">
          <span className="text-sm font-medium text-ink">Espace suspendu</span>
          <input type="checkbox" checked={status === "suspendu"} onChange={(e) => setStatus(e.target.checked ? "suspendu" : "actif")} className="h-5 w-5" />
        </label>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <Button onClick={save} disabled={busy || (plan !== "gratuit" && !expires)} className="h-12 w-full rounded-xl bg-sky-700 text-base hover:bg-sky-800">
          {busy ? "Enregistrement…" : "Enregistrer"}
        </Button>
      </div>
    </Modal>
  );
}

function PlanPill({ row }: { row: OrgRow }) {
  if (row.status === "suspendu") return <span className="shrink-0 rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">Suspendue</span>;
  const p = planByCode(row.effective_plan);
  const trial = row.is_trial && row.effective_plan !== "gratuit";
  return (
    <span
      className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
        trial ? "bg-sky-50 text-sky-800" : p.code === "entreprise" ? "bg-wax text-ink" : p.code === "pro" ? "bg-sky-100 text-sky-800" : "bg-gray-100 text-gray-700"
      }`}
    >
      {trial ? `Essai ${p.name}` : p.name}
    </span>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Store; label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4">
      <Icon className="h-5 w-5 text-sky-600" />
      <p className="mt-2 text-xs text-gray-500">{label}</p>
      <p className="truncate font-display text-lg font-bold text-ink sm:text-xl">{value}</p>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-gray-50 py-1.5">
      <dd className="font-display text-base font-bold text-ink">{value}</dd>
      <dt className="text-[10px] text-gray-500">{label}</dt>
    </div>
  );
}
