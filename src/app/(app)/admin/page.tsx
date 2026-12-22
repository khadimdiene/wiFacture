"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Search, Building2, Wallet, BadgeCheck, CalendarClock, MessageCircle, ChevronDown, Megaphone, Inbox } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { friendlyError } from "@/lib/org-context";
import { PLANS, planByCode, formatFcfa } from "@/lib/plans";
import { formatCurrency } from "@/lib/utils";
import { Modal } from "@/components/ui/Modal";
import { SupportInbox, type AdminTicket } from "@/components/admin/SupportInbox";
import { RevenueDashboard } from "@/components/admin/RevenueDashboard";
import { CrmBoard } from "@/components/admin/CrmBoard";
import { Announcements } from "@/components/admin/Announcements";
import { TrafficDashboard } from "@/components/admin/TrafficDashboard";
import { useToast } from "@/components/ui/Toast";
import { ConfirmModal } from "@/components/ui/ConfirmModal";

interface OrgRow {
  id: string;
  name: string;
  owner_email: string | null;
  owner_name: string | null;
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
  paid_total: number;
  last_paid_at: string | null;
  created_at: string;
  last_activity_at?: string | null;
}

interface PaymentRow {
  id: string;
  organization_id: string;
  organization_name: string;
  plan: string;
  billing_cycle: string;
  months: number;
  amount: number;
  provider: string;
  status: string;
  note: string | null;
  created_at: string;
  paid_at: string | null;
}

type Filter = "all" | "trial" | "paid" | "expiring" | "expired" | "free" | "suspended";

const DAY = 86_400_000;
const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://www.wure.app";
const METHOD_LABEL: Record<string, string> = { manuel: "Espèces / virement", wave: "Wave", orange_money: "Orange Money", saspay: "SasPay (Mobile Money)", fedapay: "FedaPay" };
type View = "orgs" | "crm" | "support" | "money" | "payments" | "news" | "traffic";
const VIEWS: View[] = ["orgs", "crm", "support", "money", "payments", "news", "traffic"];

/** Suit le paramètre ?vue= (pastille du menu, lien des notifications) même quand la page est déjà ouverte. */
function ViewFromUrl({ onView }: { onView: (v: View) => void }) {
  const vue = useSearchParams().get("vue");
  useEffect(() => {
    if (vue && (VIEWS as string[]).includes(vue)) onView(vue as View);
  }, [vue, onView]);
  return null;
}
const fmtDate = (d: string) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });

function waNumber(phone: string | null) {
  const d = (phone ?? "").replace(/\D/g, "");
  if (d.length < 9) return null;
  return d.length === 9 ? `221${d}` : d.replace(/^00/, "");
}

export default function AdminPage() {
  const [now] = useState(() => Date.now());
  const [rows, setRows] = useState<OrgRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>("orgs");
  const toast = useToast();
  const [lastCampaign, setLastCampaign] = useState<Record<string, string>>({});
  const [campaignBusy, setCampaignBusy] = useState(false);
  const [confirmCampaign, setConfirmCampaign] = useState(false);
  const [tickets, setTickets] = useState<AdminTicket[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<OrgRow | null>(null);

  const load = useCallback(async () => {
    const [orgs, pays, tix] = await Promise.all([
      supabase.rpc("admin_list_organizations"),
      supabase.rpc("admin_list_payments", { p_limit: 2000 }),
      supabase.rpc("admin_list_tickets"),
    ]);
    // Dernières relances « passer au Pro » (absent tant que le script SQL n'est pas relancé).
    const camp = await supabase.rpc("admin_campaign_last");
    if (!camp.error) {
      setLastCampaign(Object.fromEntries(((camp.data ?? []) as { organization_id: string; sent_at: string }[]).map((c) => [c.organization_id, c.sent_at])));
    }
    if (orgs.error) setError(friendlyError(orgs.error.message));
    setRows((orgs.data ?? []) as OrgRow[]);
    setPayments((pays.data ?? []) as PaymentRow[]);
    setTickets((tix.data ?? []) as AdminTicket[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const daysLeft = useCallback((r: OrgRow) => (r.plan_expires_at ? Math.ceil((new Date(r.plan_expires_at).getTime() - now) / DAY) : null), [now]);
  const isPaid = (r: OrgRow) => !r.is_trial && r.effective_plan !== "gratuit";
  const isExpired = (r: OrgRow) => r.plan !== "gratuit" && r.effective_plan === "gratuit";

  const match = useCallback(
    (r: OrgRow, f: Filter) => {
      switch (f) {
        case "trial": return r.is_trial && r.effective_plan !== "gratuit";
        case "paid": return isPaid(r);
        case "expiring": return r.effective_plan !== "gratuit" && (daysLeft(r) ?? 99) <= 15;
        case "expired": return isExpired(r);
        case "free": return r.effective_plan === "gratuit";
        case "suspended": return r.status === "suspendu";
        default: return true;
      }
    },
    [daysLeft],
  );

  const monthStart = new Date(now);
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const paidThisMonth = payments.filter((p) => p.status === "payé" && p.paid_at && new Date(p.paid_at) >= monthStart).reduce((s, p) => s + p.amount, 0);
  const arr = rows.filter(isPaid).reduce((sum, r) => {
    const p = planByCode(r.effective_plan);
    return sum + (r.billing_cycle === "annuel" ? p.priceYearly ?? 0 : (p.priceMonthly ?? 0) * 12);
  }, 0);

  const q = search.trim().toLowerCase();
  const visible = rows.filter(
    (r) =>
      match(r, filter) &&
      (!q || r.name.toLowerCase().includes(q) || (r.owner_email ?? "").toLowerCase().includes(q) || (r.phone ?? "").includes(q)),
  );
  const filters: [Filter, string][] = [
    ["all", "Toutes"],
    ["expiring", "À relancer"],
    ["expired", "Expirées"],
    ["trial", "En essai"],
    ["paid", "Payantes"],
    ["free", "Gratuites"],
    ["suspended", "Suspendues"],
  ];

  const freeTargets = rows.filter((r) => r.effective_plan === "gratuit" && r.status === "actif" && r.owner_email);
  const runCampaign = async () => {
    setCampaignBusy(true);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const res = await fetch("/api/admin/campaign", {
        method: "POST",
        headers: { Authorization: `Bearer ${sess.session?.access_token ?? ""}`, "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) toast(out.error ?? "Relance impossible. Réessayez.", "error");
      else {
        toast(`${out.sent} email(s) envoyé(s)${out.skipped ? `, ${out.skipped} déjà relancée(s) cette semaine` : ""}${out.failed?.length ? `, ${out.failed.length} échec(s)` : ""}`, out.failed?.length ? "error" : undefined);
        load();
      }
    } catch {
      toast("Pas de connexion : relance non envoyée.", "error");
    }
    setCampaignBusy(false);
  };

  const openTickets = tickets.filter((t) => t.status === "ouvert").length;
  const totals = {
    orgs: rows.length,
    trial: rows.filter((r) => match(r, "trial")).length,
    paid: rows.filter(isPaid).length,
    free: rows.filter((r) => match(r, "free")).length,
    stores: rows.reduce((n, r) => n + Number(r.stores_count || 0), 0),
    users: rows.reduce((n, r) => n + Number(r.users_count || 0), 0),
  };

  if (loading) return <p className="py-16 text-center text-sm text-gray-500">Chargement…</p>;
  if (error) return <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>;

  return (
    <div className="space-y-5">
      <Suspense fallback={null}>
        <ViewFromUrl onView={setView} />
      </Suspense>

      {openTickets > 0 && view !== "support" && (
        <button onClick={() => setView("support")} className="flex w-full items-center gap-3 rounded-2xl border border-wax bg-wax-light p-4 text-left">
          <Inbox className="h-6 w-6 shrink-0 text-amber-800" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold text-amber-950">{openTickets} demande(s) de clients à traiter</span>
            <span className="block text-xs text-amber-900">Répondez dans la conversation : le client reçoit une notification et un email.</span>
          </span>
          <span className="shrink-0 rounded-xl bg-ink px-3 py-2 text-sm font-semibold text-white">Ouvrir</span>
        </button>
      )}

      <dl className="grid grid-cols-3 gap-2 rounded-2xl border border-gray-200 bg-white p-3 text-center sm:grid-cols-6">
        {(
          [
            ["Entreprises", totals.orgs],
            ["En essai", totals.trial],
            ["Abonnées", totals.paid],
            ["Gratuites", totals.free],
            ["Boutiques", totals.stores],
            ["Utilisateurs", totals.users],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="rounded-xl px-1 py-1.5">
            <dt className="text-[11px] text-gray-500">{label}</dt>
            <dd className="font-display text-xl font-extrabold text-ink">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={Wallet} label="Encaissé ce mois" value={formatFcfa(paidThisMonth)} strong />
        <Stat icon={BadgeCheck} label="Abonnements payants" value={String(rows.filter(isPaid).length)} />
        <Stat icon={CalendarClock} label="À relancer (15 j)" value={String(rows.filter((r) => match(r, "expiring")).length)} />
        <Stat icon={Building2} label="Revenu annuel estimé" value={formatFcfa(arr)} />
      </div>

      <div className="hide-scrollbar flex max-w-full overflow-x-auto rounded-full border border-gray-200 bg-white p-1 text-sm sm:inline-flex">
        {(
          [
            ["orgs", `Entreprises (${rows.length})`],
            ["crm", "Relances"],
            ["support", `Support${openTickets ? ` (${openTickets})` : ""}`],
            ["money", "Revenus"],
            ["traffic", "Trafic"],
            ["payments", `Paiements (${payments.length})`],
            ["news", "Annonces"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} onClick={() => setView(id)} className={`shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 font-semibold ${view === id ? "bg-sky-600 text-white" : "text-gray-600"}`}>
            {label}
          </button>
        ))}
      </div>

      {view === "crm" ? (
        <CrmBoard
          rows={rows}
          now={now}
          lastCampaign={lastCampaign}
          reminder={(r) => whatsappReminder(r, r.plan !== "gratuit" && r.effective_plan === "gratuit")}
          onManage={(id) => setEditing(rows.find((x) => x.id === id) ?? null)}
        />
      ) : view === "traffic" ? (
        <TrafficDashboard />
      ) : view === "news" ? (
        <Announcements />
      ) : view === "support" ? (
        <SupportInbox tickets={tickets} onChange={(t) => setTickets((list) => list.map((x) => (x.id === t.id ? t : x)))} />
      ) : view === "money" ? (
        <RevenueDashboard payments={payments} merchantSales30d={rows.reduce((s, r) => s + Number(r.sales_30d || 0), 0)} allTime={rows.reduce((s, r) => s + Number(r.paid_total || 0), 0)} now={now} />
      ) : view === "payments" ? (
        <PaymentsList payments={payments} />
      ) : (
        <>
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
              {filters.map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setFilter(id)}
                  className={`h-9 shrink-0 rounded-full px-3.5 text-sm font-medium ${filter === id ? "bg-sky-600 text-white" : "border border-gray-200 bg-white text-ink"}`}
                >
                  {label} <span className="opacity-70">{rows.filter((r) => match(r, id)).length}</span>
                </button>
              ))}
            </div>
          </div>

          {filter === "free" && (
            <div className="flex flex-col gap-3 rounded-2xl border border-wax bg-wax-light p-4 sm:flex-row sm:items-center">
              <Megaphone className="h-6 w-6 shrink-0 text-amber-800" />
              <div className="min-w-0 flex-1 text-sm text-amber-950">
                <p className="font-semibold">Inviter les comptes gratuits à passer au Pro</p>
                <p className="text-xs text-amber-900">
                  Un email aux {freeTargets.length} propriétaire(s), au plus une fois par semaine chacun. Pour un message personnel, utilisez « Relancer » sur WhatsApp.
                </p>
              </div>
              <button
                onClick={() => setConfirmCampaign(true)}
                disabled={campaignBusy || freeTargets.length === 0}
                className="h-11 shrink-0 rounded-xl bg-ink px-4 text-sm font-semibold text-white hover:bg-ink/90 disabled:opacity-50"
              >
                {campaignBusy ? "Envoi en cours…" : "Envoyer la relance par email"}
              </button>
            </div>
          )}

          <ul className="grid gap-3 md:grid-cols-2">
            {visible.map((r) => {
              const left = daysLeft(r);
              const wa = waNumber(r.phone);
              const expired = isExpired(r);
              const relance = whatsappReminder(r, expired);
              return (
                <li key={r.id} className="rounded-2xl border border-gray-200 bg-white p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-display text-base font-bold text-ink">{r.name}</p>
                      <p className="truncate text-xs text-gray-500">{[r.owner_email, r.phone].filter(Boolean).join(" · ") || "—"}</p>
                    </div>
                    <button onClick={() => setEditing(r)} title="Changer le forfait">
                      <PlanPill row={r} />
                    </button>
                  </div>
                  <p className={`mt-2 text-xs ${expired || (left !== null && left <= 7) ? "font-semibold text-amber-800" : "text-gray-500"}`}>
                    {r.plan_expires_at
                      ? expired
                        ? `${planByCode(r.plan).name} expiré le ${fmtDate(r.plan_expires_at)}`
                        : `Jusqu'au ${fmtDate(r.plan_expires_at)} · ${left} j`
                      : r.effective_plan === "gratuit"
                        ? `Inscrite le ${fmtDate(r.created_at)}`
                        : "Sans échéance"}
                    {lastCampaign[r.id] && <span className="text-gray-400"> · relancée le {fmtDate(lastCampaign[r.id])}</span>}
                  </p>
                  <dl className="mt-3 grid grid-cols-4 gap-2 text-center">
                    <Mini label="Boutiques" value={r.stores_count} />
                    <Mini label="Utilisateurs" value={r.users_count} />
                    <Mini label="Produits" value={r.products_count} />
                    <Mini label="Factures" value={r.invoices_count} />
                  </dl>
                  <p className="mt-3 flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-gray-500">
                    <span>Ventes 30 j : <b className="text-ink">{formatCurrency(Number(r.sales_30d))}</b></span>
                    <span>Payé au total : <b className="text-ink">{formatFcfa(Number(r.paid_total ?? 0) || 0)}</b></span>
                  </p>
                  <div className="mt-3 flex gap-2">
                    <button onClick={() => setEditing(r)} className="h-10 flex-1 rounded-xl bg-sky-600 text-sm font-semibold text-white hover:bg-sky-700">
                      Gérer l&apos;abonnement
                    </button>
                    {wa && (
                      <a
                        href={`https://wa.me/${wa}?text=${encodeURIComponent(relance)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="flex h-10 items-center gap-1.5 rounded-xl border border-gray-200 px-3 text-sm font-semibold text-ink hover:bg-gray-50"
                        title="Envoyer une relance WhatsApp"
                      >
                        <MessageCircle className="h-4 w-4 text-sky-600" /> Relancer
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {visible.length === 0 && <p className="py-10 text-center text-sm text-gray-500">Aucune entreprise ne correspond.</p>}
        </>
      )}

      {editing && (
        <SubscriptionModal
          row={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
      <ConfirmModal
        isOpen={confirmCampaign}
        variant="warning"
        title="Envoyer la relance par email ?"
        message={`Un email « Passez au forfait Pro » part vers ${freeTargets.length} entreprise(s) gratuite(s). Celles déjà relancées cette semaine sont ignorées.`}
        confirmLabel="Envoyer"
        onConfirm={() => {
          setConfirmCampaign(false);
          runCampaign();
        }}
        onCancel={() => setConfirmCampaign(false)}
      />
    </div>
  );
}

function whatsappReminder(r: Pick<OrgRow, "name" | "owner_name" | "plan" | "plan_expires_at" | "is_trial">, expired: boolean) {
  const hello = `Bonjour${r.owner_name ? ` ${r.owner_name}` : ""},`;
  const link = `${SITE}/settings?tab=billing`;
  if (r.plan_expires_at && r.plan !== "gratuit") {
    const what = r.is_trial ? `votre essai WURE` : `votre forfait WURE ${planByCode(r.plan).name}`;
    return `${hello} ${what} pour « ${r.name} » ${expired ? "s'est terminé le" : "se termine le"} ${fmtDate(r.plan_expires_at)}. Vous pouvez vous abonner en 1 minute (Mobile Money ou carte) ici : ${link} — ou répondez à ce message pour payer par Wave, Orange Money ou en espèces.`;
  }
  return `${hello} c'est l'équipe WURE. Comment se passe l'utilisation pour « ${r.name} » ? Vous êtes au forfait Gratuit (1 boutique, 1 utilisateur, 50 produits). Passez au forfait Pro pour 5 000 F/mois ou 50 000 F/an : vendeurs, produits et factures en plus. Plusieurs boutiques ? Le forfait Entreprise est illimité pour 150 000 F/an. Paiement en 1 minute ici : ${link}`;
}

/* ─────────────── Abonnement d'une entreprise ─────────────── */

const QUICK: { plan: string; cycle: "mensuel" | "annuel"; months: number }[] = [
  { plan: "pro", cycle: "mensuel", months: 1 },
  { plan: "pro", cycle: "annuel", months: 12 },
  { plan: "entreprise", cycle: "annuel", months: 12 },
];

function SubscriptionModal({ row, onClose, onSaved }: { row: OrgRow; onClose: () => void; onSaved: () => void }) {
  const [choice, setChoice] = useState(() => {
    const i = QUICK.findIndex((q) => q.plan === (row.is_trial ? "entreprise" : row.plan) && q.cycle === row.billing_cycle);
    return i >= 0 ? i : 2;
  });
  const quick = QUICK[choice];
  const listPrice = (quick.cycle === "annuel" ? planByCode(quick.plan).priceYearly : planByCode(quick.plan).priceMonthly) ?? 0;
  const [amount, setAmount] = useState(String(listPrice));
  const [method, setMethod] = useState("wave");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Réglages avancés
  const [plan, setPlan] = useState(row.plan);
  const [expires, setExpires] = useState(row.plan_expires_at ? row.plan_expires_at.slice(0, 10) : "");
  const [status, setStatus] = useState(row.status);

  const pick = (i: number) => {
    setChoice(i);
    const q = QUICK[i];
    const p = planByCode(q.plan);
    setAmount(String((q.cycle === "annuel" ? p.priceYearly : p.priceMonthly) ?? 0));
  };

  const activate = async () => {
    setBusy(true);
    setError("");
    const { error: err } = await supabase.rpc("admin_record_payment", {
      p_org: row.id,
      p_plan: quick.plan,
      p_cycle: quick.cycle,
      p_months: quick.months,
      p_amount: Math.max(0, Math.round(Number(amount) || 0)),
      p_method: method,
      p_note: note.trim() || null,
    });
    setBusy(false);
    if (err) return setError(friendlyError(err.message));
    onSaved();
  };

  const saveAdvanced = async () => {
    setBusy(true);
    setError("");
    const { error: err } = await supabase.rpc("admin_update_organization", {
      p_org: row.id,
      p_plan: plan,
      p_billing_cycle: plan === "entreprise" ? "annuel" : row.billing_cycle,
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
        <section className="space-y-3">
          <p className="text-sm font-semibold text-ink">Activer ou renouveler</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {QUICK.map((q, i) => {
              const p = planByCode(q.plan);
              const price = q.cycle === "annuel" ? p.priceYearly : p.priceMonthly;
              return (
                <button
                  key={i}
                  onClick={() => pick(i)}
                  className={`rounded-xl border px-3 py-3 text-left ${choice === i ? "border-sky-600 bg-sky-50 ring-1 ring-sky-600" : "border-gray-200"}`}
                >
                  <span className="block text-sm font-bold text-ink">{p.name} · {q.months === 1 ? "1 mois" : "1 an"}</span>
                  <span className="text-xs text-gray-500">{formatFcfa(price ?? 0)}</span>
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">
              <span className="text-xs font-medium text-gray-600">Montant reçu (FCFA)</span>
              <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} className="h-11 w-full rounded-xl border border-gray-300 px-3" />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-gray-600">Payé par</span>
              <select value={method} onChange={(e) => setMethod(e.target.value)} className="h-11 w-full rounded-xl border border-gray-300 bg-white px-3">
                {Object.entries(METHOD_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </label>
          </div>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (facultatif) : n° de transaction, remise…" className="h-11 w-full rounded-xl border border-gray-300 px-3 text-sm" />
          <p className="text-xs text-gray-500">
            La période s&apos;ajoute à la fin de l&apos;abonnement en cours. En cas de changement de forfait, les jours restants sont convertis au prorata.
          </p>
          <button onClick={activate} disabled={busy} className="h-12 w-full rounded-xl bg-wax text-base font-bold text-ink hover:bg-wax-dark disabled:opacity-60">
            {busy ? "Activation…" : `Encaisser ${formatFcfa(Number(amount) || 0)} et activer`}
          </button>
        </section>

        <details className="group rounded-xl border border-gray-200">
          <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-semibold text-ink">
            Réglages avancés <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
          </summary>
          <div className="space-y-3 border-t border-gray-100 p-4">
            <div className="grid grid-cols-3 gap-2">
              {PLANS.map((p) => (
                <button
                  key={p.code}
                  onClick={() => setPlan(p.code)}
                  className={`rounded-xl border px-2 py-2.5 text-sm font-semibold ${plan === p.code ? "border-sky-600 bg-sky-50 text-sky-800" : "border-gray-200 text-ink"}`}
                >
                  {p.name}
                </button>
              ))}
            </div>
            {plan !== "gratuit" && (
              <label className="block space-y-1">
                <span className="text-xs font-medium text-gray-600">Valable jusqu&apos;au (vide = sans échéance)</span>
                <input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} className="h-11 w-full rounded-xl border border-gray-300 px-3" />
              </label>
            )}
            <label className="flex items-center justify-between rounded-xl border border-gray-200 px-4 py-3">
              <span className="text-sm text-ink">Suspendre l&apos;espace (lecture seule)</span>
              <input type="checkbox" checked={status === "suspendu"} onChange={(e) => setStatus(e.target.checked ? "suspendu" : "actif")} className="h-5 w-5" />
            </label>
            <button onClick={saveAdvanced} disabled={busy} className="h-11 w-full rounded-xl border border-gray-300 text-sm font-semibold text-ink hover:bg-gray-50 disabled:opacity-60">
              Enregistrer sans paiement
            </button>
          </div>
        </details>

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      </div>
    </Modal>
  );
}

/* ─────────────── Paiements ─────────────── */

function PaymentsList({ payments }: { payments: PaymentRow[] }) {
  const [onlyPaid, setOnlyPaid] = useState(true);
  const list = useMemo(() => payments.filter((p) => !onlyPaid || p.status === "payé"), [payments, onlyPaid]);
  return (
    <div className="space-y-3">
      <label className="flex items-center gap-2 text-sm text-gray-600">
        <input type="checkbox" checked={onlyPaid} onChange={(e) => setOnlyPaid(e.target.checked)} className="h-4 w-4" />
        Paiements reçus uniquement
      </label>
      <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white">
        {list.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{p.organization_name}</p>
              <p className="truncate text-xs text-gray-500">
                {planByCode(p.plan).name} · {p.months >= 12 ? `${p.months / 12} an` : `${p.months} mois`} · {METHOD_LABEL[p.provider] ?? p.provider} · {fmtDate(p.paid_at ?? p.created_at)}
                {p.note ? ` · ${p.note}` : ""}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-sm font-bold text-ink">{formatFcfa(p.amount)}</p>
              <p className={`text-[11px] font-semibold ${p.status === "payé" ? "text-sky-700" : "text-gray-400"}`}>
                {p.status === "payé" ? "Reçu" : p.status === "en_attente" ? "En attente" : "Non abouti"}
              </p>
            </div>
          </li>
        ))}
        {list.length === 0 && <li className="px-4 py-10 text-center text-sm text-gray-500">Aucun paiement pour l&apos;instant.</li>}
      </ul>
    </div>
  );
}

function PlanPill({ row }: { row: OrgRow }) {
  if (row.status === "suspendu") return <span className="shrink-0 rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700">Suspendue</span>;
  const p = planByCode(row.effective_plan);
  const trial = row.is_trial && row.effective_plan !== "gratuit";
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
        trial ? "bg-sky-50 text-sky-800 ring-1 ring-sky-200" : p.code === "entreprise" ? "bg-wax text-ink" : p.code === "pro" ? "bg-sky-600 text-white" : "bg-gray-100 text-gray-700"
      }`}
    >
      {trial ? `Essai ${p.name}` : p.name}
      <ChevronDown className="h-3 w-3 opacity-70" />
    </span>
  );
}

function Stat({ icon: Icon, label, value, strong }: { icon: typeof Wallet; label: string; value: string; strong?: boolean }) {
  return (
    <div className={`rounded-2xl border p-4 ${strong ? "border-sky-600 bg-sky-600 text-white" : "border-gray-200 bg-white"}`}>
      <Icon className={`h-5 w-5 ${strong ? "text-sky-100" : "text-sky-600"}`} />
      <p className={`mt-2 text-xs ${strong ? "text-sky-100" : "text-gray-500"}`}>{label}</p>
      <p className={`truncate font-display text-lg font-extrabold sm:text-xl ${strong ? "text-white" : "text-ink"}`}>{value}</p>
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
