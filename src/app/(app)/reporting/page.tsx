"use client";

import { useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useOrg } from "@/lib/org-context";
import { inStore } from "@/lib/store-scope";
import { formatCurrency, currencySymbol } from "@/lib/utils";
import { PERIOD_OPTIONS, periodStart, downloadCsv, type Period } from "@/lib/period";

interface SaleRow {
  id: string;
  reference: string;
  total: number;
  payment_method: string;
  store_id: string | null;
  created_at: string;
  sale_items: { name: string; quantity: number; total: number }[];
}
interface InvoiceRow { amount: number; status: string; customer: string; date: string }

export default function ReportingPage() {
  const { stores, storeFilter } = useOrg();
  const [period, setPeriod] = useState<Period>("30j");
  const [sales, setSales] = useState<SaleRow[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const from = periodStart(period).toISOString();
    setLoading(true);
    Promise.all([
      inStore(storeFilter, (sid) => {
        let q = supabase
          .from("sales")
          .select("id, reference, total, payment_method, store_id, created_at, sale_items(name, quantity, total)")
          .eq("status", "validée")
          .gte("created_at", from);
        if (sid) q = q.eq("store_id", sid);
        return q.order("created_at", { ascending: false }).limit(5000);
      }),
      inStore(storeFilter, (sid) => {
        let q = supabase.from("invoices").select("amount, status, customer, date").gte("date", from.slice(0, 10));
        if (sid) q = q.eq("store_id", sid);
        return q.limit(5000);
      }),
    ]).then(([s, i]) => {
      setSales(((s.data ?? []) as SaleRow[]).map((r) => ({ ...r, total: Number(r.total) })));
      setInvoices(((i.data ?? []) as InvoiceRow[]).map((r) => ({ ...r, amount: Number(r.amount) })));
      setLoading(false);
    });
  }, [period, storeFilter]);

  const posTotal = sales.reduce((s, r) => s + r.total, 0);
  const paidInvoices = invoices.filter((i) => i.status === "payée");
  const invoicedPaid = paidInvoices.reduce((s, i) => s + i.amount, 0);
  const basket = sales.length ? posTotal / sales.length : 0;

  const topProducts = useMemo(() => {
    const m = new Map<string, { qty: number; total: number }>();
    sales.forEach((s) =>
      s.sale_items.forEach((it) => {
        const cur = m.get(it.name) ?? { qty: 0, total: 0 };
        m.set(it.name, { qty: cur.qty + it.quantity, total: cur.total + Number(it.total) });
      }),
    );
    return Array.from(m.entries()).sort((a, b) => b[1].total - a[1].total).slice(0, 8);
  }, [sales]);

  const topClients = useMemo(() => {
    const m = new Map<string, number>();
    paidInvoices.forEach((i) => m.set(i.customer, (m.get(i.customer) ?? 0) + i.amount));
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [paidInvoices]);

  const byStore = stores
    .map((st) => ({ name: st.name, total: sales.filter((s) => s.store_id === st.id).reduce((n, s) => n + s.total, 0) }))
    .sort((a, b) => b.total - a.total);
  const storeName = (id: string | null) => stores.find((s) => s.id === id)?.name ?? "";

  const exportSales = () =>
    downloadCsv(`ventes-${period}.csv`, [
      ["Date", "Ticket", "Boutique", "Paiement", "Articles", `Total (${currencySymbol()})`],
      ...sales.map((s) => [
        new Date(s.created_at).toLocaleString("fr-FR"),
        s.reference,
        storeName(s.store_id),
        s.payment_method,
        s.sale_items.map((i) => `${i.quantity} x ${i.name}`).join(", "),
        s.total,
      ]),
    ]);

  const maxProduct = topProducts[0]?.[1].total ?? 1;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="-mx-4 flex gap-1 overflow-x-auto px-4 hide-scrollbar sm:mx-0 sm:px-0">
          {PERIOD_OPTIONS.map((p) => (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id)}
              className={`h-9 shrink-0 rounded-full px-3.5 text-sm font-medium ${period === p.id ? "bg-sky-600 text-white" : "border border-gray-200 bg-white text-ink"}`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <button onClick={exportSales} disabled={!sales.length} className="inline-flex h-10 items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-semibold text-ink disabled:opacity-40">
          <Download className="h-4 w-4" /> Exporter les ventes (CSV)
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Chiffre d'affaires encaissé" value={formatCurrency(posTotal + invoicedPaid)} strong />
        <Kpi label="Ventes en caisse" value={`${sales.length}`} sub={formatCurrency(posTotal)} />
        <Kpi label="Panier moyen" value={formatCurrency(basket)} />
        <Kpi label="Factures payées" value={`${paidInvoices.length}`} sub={formatCurrency(invoicedPaid)} />
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-gray-500">Calcul en cours…</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Produits les plus vendus">
            {topProducts.length === 0 ? (
              <Empty />
            ) : (
              <ul className="space-y-3">
                {topProducts.map(([name, v]) => (
                  <li key={name}>
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="truncate text-ink">{name} <span className="text-gray-400">× {v.qty}</span></span>
                      <span className="shrink-0 font-semibold text-ink">{formatCurrency(v.total)}</span>
                    </div>
                    <div className="mt-1 h-2 rounded-full bg-gray-100">
                      <div className="h-full rounded-full bg-sky-600" style={{ width: `${(v.total / maxProduct) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <div className="space-y-4">
            {stores.length > 1 && (
              <Card title="Ventes par boutique">
                <ul className="space-y-2">
                  {byStore.map((s) => (
                    <li key={s.name} className="flex justify-between text-sm">
                      <span className="text-gray-600">{s.name}</span>
                      <span className="font-semibold text-ink">{formatCurrency(s.total)}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
            <Card title="Meilleurs clients (factures payées)">
              {topClients.length === 0 ? (
                <Empty />
              ) : (
                <ul className="space-y-2">
                  {topClients.map(([name, v]) => (
                    <li key={name} className="flex justify-between gap-3 text-sm">
                      <span className="truncate text-gray-600">{name}</span>
                      <span className="shrink-0 font-semibold text-ink">{formatCurrency(v)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

function Kpi({ label, value, sub, strong }: { label: string; value: string; sub?: string; strong?: boolean }) {
  return (
    <div className={`rounded-2xl p-4 ${strong ? "bg-sky-900 text-white" : "border border-gray-200 bg-white"}`}>
      <p className={`text-xs ${strong ? "text-sky-300" : "text-gray-500"}`}>{label}</p>
      <p className={`mt-1 truncate font-display text-lg font-bold sm:text-xl ${strong ? "" : "text-ink"}`}>{value}</p>
      {sub && <p className="text-xs text-gray-500">{sub}</p>}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5">
      <h3 className="mb-3 font-display text-lg font-bold text-ink">{title}</h3>
      {children}
    </section>
  );
}

function Empty() {
  return <p className="text-sm text-gray-500">Rien sur cette période.</p>;
}
