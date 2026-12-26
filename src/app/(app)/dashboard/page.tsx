"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { MonitorSmartphone, FilePlus2, PackagePlus, AlertTriangle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useOrg } from "@/lib/org-context";
import { inStore } from "@/lib/store-scope";
import { formatCurrency } from "@/lib/utils";

type Period = "7j" | "30j" | "annee" | "tout";
const PERIODS: { id: Period; label: string }[] = [
  { id: "7j", label: "7 jours" },
  { id: "30j", label: "30 jours" },
  { id: "annee", label: "12 mois" },
  { id: "tout", label: "Tout" },
];

interface SaleRow { total: number; created_at: string; store_id: string | null; payment_method: string }
interface InvoiceRow { id: string; reference: string; customer: string; amount: number; status: string; date: string; due_date: string | null; created_at: string; document_type?: string | null }
interface LowStock { id: string; name: string; stock: number; min_stock: number; store_id: string }

function since(period: Period): Date | null {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (period === "7j") d.setDate(d.getDate() - 6);
  else if (period === "30j") d.setDate(d.getDate() - 29);
  else if (period === "annee") d.setMonth(d.getMonth() - 11, 1);
  else return null;
  return d;
}

export default function DashboardPage() {
  const { org, fullName, stores, hasModule, storeFilter } = useOrg();
  const [period, setPeriod] = useState<Period>("30j");
  const [sales, setSales] = useState<SaleRow[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [lowStock, setLowStock] = useState<LowStock[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const from = since(period);
    let salesQ = supabase.from("sales").select("total, created_at, store_id, payment_method").eq("status", "validée");
    if (from) salesQ = salesQ.gte("created_at", from.toISOString());
    // Requête reconstruite à chaque essai : si le filtre boutique échoue (base pas encore à jour), on relance sans lui.
    const invoicesQuery = (sid: string | null) => {
      let q = supabase
        .from("invoices")
        .select("id, reference, customer, amount, status, date, due_date, created_at, document_type")
        .order("created_at", { ascending: false });
      if (from) q = q.gte("created_at", from.toISOString());
      if (sid) q = q.eq("store_id", sid);
      return q.limit(2000);
    };
    // Boutique choisie : ses chiffres seulement ; vue « Toutes les boutiques » : tout.
    let prodQ = supabase.from("products").select("id, name, stock, min_stock, store_id").eq("track_stock", true);
    if (storeFilter) {
      salesQ = salesQ.eq("store_id", storeFilter);
      prodQ = prodQ.eq("store_id", storeFilter);
    }
    setLoading(true);
    Promise.all([
      salesQ.limit(5000),
      inStore(storeFilter, invoicesQuery),
      prodQ.order("stock").limit(200),
    ]).then(([s, i, p]) => {
      setSales(((s.data ?? []) as SaleRow[]).map((r) => ({ ...r, total: Number(r.total) })));
      // Seules les factures comptent (pas les devis ni bons de commande), et pas les factures annulées.
      setInvoices(
        ((i.data ?? []) as InvoiceRow[])
          .filter((r) => (r.document_type ?? "Facture") === "Facture" && r.status !== "annulée")
          .map((r) => ({ ...r, amount: Number(r.amount) })),
      );
      setLowStock(((p.data ?? []) as LowStock[]).filter((x) => x.stock <= x.min_stock).slice(0, 6));
      setLoading(false);
    });
  }, [period, storeFilter]);

  const today = new Date().toDateString();
  const posTotal = sales.reduce((s, r) => s + r.total, 0);
  const todayTotal = sales.filter((r) => new Date(r.created_at).toDateString() === today).reduce((s, r) => s + r.total, 0);
  const paid = invoices.filter((i) => i.status === "payée");
  const pending = invoices.filter((i) => i.status === "envoyée");
  const overdue = invoices.filter((i) => i.status === "en retard" || (i.status === "envoyée" && i.due_date && new Date(i.due_date) < new Date()));
  const sum = (list: InvoiceRow[]) => list.reduce((s, i) => s + i.amount, 0);
  const cashedIn = posTotal + sum(paid);

  const chart = useMemo(() => buildChart(period, sales, paid), [period, sales, paid]);
  const byStore = useMemo(() => {
    const m = new Map<string, number>();
    sales.forEach((s) => s.store_id && m.set(s.store_id, (m.get(s.store_id) ?? 0) + s.total));
    return stores.map((st) => ({ ...st, total: m.get(st.id) ?? 0 })).sort((a, b) => b.total - a.total);
  }, [sales, stores]);
  const byMethod = useMemo(() => {
    const m = new Map<string, number>();
    sales.forEach((s) => m.set(s.payment_method, (m.get(s.payment_method) ?? 0) + s.total));
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [sales]);
  const storeName = (id: string) => stores.find((s) => s.id === id)?.name ?? "";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-gray-500">Bonjour{fullName ? ` ${fullName.split(" ")[0]}` : ""}</p>
          <h2 className="font-display text-2xl font-bold text-ink">{org?.name}</h2>
        </div>
        <div className="-mx-4 flex w-[calc(100%+2rem)] gap-1 overflow-x-auto px-4 hide-scrollbar sm:mx-0 sm:w-auto sm:px-0">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id)}
              className={`h-9 shrink-0 rounded-full px-3.5 text-sm font-medium ${period === p.id ? "bg-sky-600 text-white" : "border border-gray-200 bg-white text-ink"}`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Encaissé */}
      <section className="rounded-3xl bg-sky-900 p-5 text-white sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm text-sky-300">Argent encaissé · {PERIODS.find((p) => p.id === period)?.label.toLowerCase()}</p>
            <p className="mt-1 font-display text-4xl font-bold tracking-tight sm:text-5xl">{loading ? "…" : formatCurrency(cashedIn)}</p>
            <p className="mt-2 text-sm text-sky-200">
              Caisse {formatCurrency(posTotal)} · Factures payées {formatCurrency(sum(paid))}
            </p>
            <p className="mt-0.5 text-sm text-sky-200">
              Facturé {formatCurrency(sum(invoices))} ({invoices.length} facture{invoices.length > 1 ? "s" : ""}){sum(invoices) - sum(paid) > 0 ? ` · reste à encaisser ${formatCurrency(sum(invoices) - sum(paid))}` : ""}
            </p>
          </div>
          <div className="rounded-2xl bg-sky-800/70 px-4 py-3">
            <p className="text-xs text-sky-300">Aujourd'hui en caisse</p>
            <p className="font-display text-xl font-bold text-wax">{formatCurrency(todayTotal)}</p>
          </div>
        </div>
        <BarChart data={chart} />
      </section>

      {/* Raccourcis */}
      <div className="grid grid-cols-3 gap-2.5">
        <Quick href="/pos" icon={MonitorSmartphone} label="Encaisser" tone="bg-wax text-ink" />
        <Quick href="/invoices/new" icon={FilePlus2} label="Facturer" tone="bg-white text-ink border border-gray-200" />
        <Quick href="/inventory" icon={PackagePlus} label="Stock" tone="bg-white text-ink border border-gray-200" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Factures */}
        <section className="rounded-2xl border border-gray-200 bg-white p-5 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold text-ink">Factures</h3>
            <Link href="/invoices" className="text-sm font-medium text-sky-700">Tout voir</Link>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <InvoiceStat label="Facturé" count={invoices.length} amount={sum(invoices)} dot="bg-sky-600" />
            <InvoiceStat label="Payées" count={paid.length} amount={sum(paid)} dot="bg-cash" />
            <InvoiceStat label="En attente" count={pending.length} amount={sum(pending)} dot="bg-wax" />
            <InvoiceStat label="En retard" count={overdue.length} amount={sum(overdue)} dot="bg-red-500" />
          </div>
          {invoices.length === 0 ? (
            <p className="mt-6 text-center text-sm text-gray-500">
              Aucune facture sur la période.{" "}
              <Link href="/invoices/new" className="font-semibold text-sky-700 underline">Créer une facture</Link>
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-gray-100">
              {invoices.slice(0, 5).map((inv) => (
                <li key={inv.id}>
                  <Link href={`/invoices/${inv.id}`} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">{inv.customer}</p>
                      <p className="text-xs text-gray-500">{inv.reference} · {new Date(inv.date).toLocaleDateString("fr-FR")}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-ink">{formatCurrency(inv.amount)}</p>
                      <p className={`text-xs font-medium ${inv.status === "payée" ? "text-cash" : inv.status === "en retard" ? "text-red-600" : "text-gray-500"}`}>{inv.status}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="space-y-4">
          {/* Boutiques */}
          {stores.length > 1 && (
            <section className="rounded-2xl border border-gray-200 bg-white p-5">
              <h3 className="font-display text-lg font-bold text-ink">Par boutique</h3>
              <ul className="mt-3 space-y-3">
                {byStore.map((s) => (
                  <li key={s.id}>
                    <div className="flex justify-between text-sm">
                      <span className="truncate font-medium text-ink">{s.name}</span>
                      <span className="font-semibold text-ink">{formatCurrency(s.total)}</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-gray-100">
                      <div className="h-full rounded-full bg-sky-600" style={{ width: `${posTotal ? (s.total / posTotal) * 100 : 0}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Moyens de paiement */}
          {byMethod.length > 0 && (
            <section className="rounded-2xl border border-gray-200 bg-white p-5">
              <h3 className="font-display text-lg font-bold text-ink">Encaissements caisse</h3>
              <ul className="mt-3 space-y-2">
                {byMethod.map(([m, v]) => (
                  <li key={m} className="flex justify-between text-sm">
                    <span className="text-gray-600">{m}</span>
                    <span className="font-semibold text-ink">{formatCurrency(v)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Stock bas */}
          {hasModule("inventory") && (
            <section className="rounded-2xl border border-gray-200 bg-white p-5">
              <h3 className="flex items-center gap-2 font-display text-lg font-bold text-ink">
                <AlertTriangle className="h-5 w-5 text-amber-600" /> Stock bas
              </h3>
              {lowStock.length === 0 ? (
                <p className="mt-2 text-sm text-gray-500">Aucun produit sous son seuil d'alerte.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {lowStock.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="min-w-0 truncate text-ink">
                        {p.name}
                        {stores.length > 1 && <span className="text-gray-400"> · {storeName(p.store_id)}</span>}
                      </span>
                      <span className={`shrink-0 font-semibold ${p.stock === 0 ? "text-red-600" : "text-amber-700"}`}>{p.stock === 0 ? "Rupture" : `${p.stock} restants`}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

interface Bar { label: string; value: number }

function buildChart(period: Period, sales: SaleRow[], paid: InvoiceRow[]): Bar[] {
  const points: { date: Date; value: number }[] = [
    ...sales.map((s) => ({ date: new Date(s.created_at), value: s.total })),
    ...paid.map((i) => ({ date: new Date(i.date), value: i.amount })),
  ];
  if (period === "annee" || period === "tout") {
    const bars: Bar[] = [];
    const now = new Date();
    for (let k = 11; k >= 0; k--) {
      const d = new Date(now.getFullYear(), now.getMonth() - k, 1);
      const value = points.filter((p) => p.date.getFullYear() === d.getFullYear() && p.date.getMonth() === d.getMonth()).reduce((s, p) => s + p.value, 0);
      bars.push({ label: d.toLocaleDateString("fr-FR", { month: "short" }).replace(".", ""), value });
    }
    return bars;
  }
  const days = period === "7j" ? 7 : 30;
  const bars: Bar[] = [];
  for (let k = days - 1; k >= 0; k--) {
    const d = new Date();
    d.setDate(d.getDate() - k);
    const key = d.toDateString();
    const value = points.filter((p) => p.date.toDateString() === key).reduce((s, p) => s + p.value, 0);
    bars.push({ label: days === 7 ? d.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "") : String(d.getDate()), value });
  }
  return bars;
}

function BarChart({ data }: { data: Bar[] }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  const step = data.length > 12 ? 5 : 1;
  return (
    <div className="mt-6" role="img" aria-label="Encaissements sur la période">
      <div className="flex h-28 items-end gap-[3px] sm:gap-1.5">
        {data.map((d, i) => (
          <div key={i} className="flex h-full flex-1 items-end" title={`${d.label} : ${formatCurrency(d.value)}`}>
            <div
              className={`w-full rounded-t-[3px] ${i === data.length - 1 ? "bg-wax" : "bg-sky-500"}`}
              style={{ height: `${Math.max((d.value / max) * 100, d.value ? 4 : 1.5)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-[3px] sm:gap-1.5">
        {data.map((d, i) => (
          <span key={i} className="flex-1 text-center text-[10px] text-sky-300">
            {i % step === 0 || i === data.length - 1 ? d.label : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

function Quick({ href, icon: Icon, label, tone }: { href: string; icon: typeof MonitorSmartphone; label: string; tone: string }) {
  return (
    <Link href={href} className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl py-4 text-sm font-semibold active:scale-[0.97] transition-transform ${tone}`}>
      <Icon className="h-5 w-5" />
      {label}
    </Link>
  );
}

function InvoiceStat({ label, count, amount, dot }: { label: string; count: number; amount: number; dot: string }) {
  return (
    <div className="rounded-xl bg-gray-50 p-3">
      <p className="flex items-center gap-1.5 text-xs text-gray-500">
        <span className={`h-2 w-2 rounded-full ${dot}`} /> {label} ({count})
      </p>
      <p className="mt-1 truncate text-sm font-bold text-ink sm:text-base">{formatCurrency(amount)}</p>
    </div>
  );
}

