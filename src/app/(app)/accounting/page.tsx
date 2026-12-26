"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, Search } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useOrg } from "@/lib/org-context";
import { inStore } from "@/lib/store-scope";
import { formatCurrency } from "@/lib/utils";
import { PERIOD_OPTIONS, periodStart, downloadCsv, type Period } from "@/lib/period";

/**
 * Journal comptable généré automatiquement (plan SYSCOHADA) à partir des
 * ventes de caisse, des factures payées et des achats reçus.
 */
interface Entry {
  date: string;
  piece: string;
  label: string;
  account: string;
  debit: number;
  credit: number;
}

const ACCOUNTS = {
  caisse: "571 · Caisse",
  banque: "521 · Banque / mobile money",
  clients: "411 · Clients",
  fournisseurs: "401 · Fournisseurs",
  ventes: "701 · Ventes de marchandises",
  achats: "601 · Achats de marchandises",
};

export default function AccountingPage() {
  const { storeFilter } = useOrg();
  const [period, setPeriod] = useState<Period>("mois");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const from = periodStart(period);
    const fromDate = from.toISOString().slice(0, 10);
    setLoading(true);
    Promise.all([
      inStore(storeFilter, (sid) => {
        let q = supabase.from("sales").select("reference, total, payment_method, created_at").eq("status", "validée").gte("created_at", from.toISOString());
        if (sid) q = q.eq("store_id", sid);
        return q.limit(5000);
      }),
      inStore(storeFilter, (sid) => {
        let q = supabase.from("invoices").select("reference, customer, amount, date").eq("status", "payée").gte("date", fromDate);
        if (sid) q = q.eq("store_id", sid);
        return q.limit(5000);
      }),
      inStore(storeFilter, (sid) => {
        let q = supabase.from("purchases").select("reference, supplier, amount, date").eq("status", "reçue").gte("date", fromDate);
        if (sid) q = q.eq("store_id", sid);
        return q.limit(5000);
      }),
    ]).then(([s, i, p]) => {
      const list: Entry[] = [];
      (s.data ?? []).forEach((r: any) => {
        const date = r.created_at.slice(0, 10);
        const cash = r.payment_method === "Espèces" ? ACCOUNTS.caisse : ACCOUNTS.banque;
        const label = `Vente caisse (${r.payment_method})`;
        list.push({ date, piece: r.reference, label, account: cash, debit: Number(r.total), credit: 0 });
        list.push({ date, piece: r.reference, label, account: ACCOUNTS.ventes, debit: 0, credit: Number(r.total) });
      });
      (i.data ?? []).forEach((r: any) => {
        const label = `Facture ${r.customer}`;
        list.push({ date: r.date, piece: r.reference, label, account: ACCOUNTS.clients, debit: Number(r.amount), credit: 0 });
        list.push({ date: r.date, piece: r.reference, label, account: ACCOUNTS.ventes, debit: 0, credit: Number(r.amount) });
      });
      (p.data ?? []).forEach((r: any) => {
        const label = `Achat ${r.supplier}`;
        list.push({ date: r.date, piece: r.reference, label, account: ACCOUNTS.achats, debit: Number(r.amount), credit: 0 });
        list.push({ date: r.date, piece: r.reference, label, account: ACCOUNTS.fournisseurs, debit: 0, credit: Number(r.amount) });
      });
      list.sort((a, b) => b.date.localeCompare(a.date) || a.piece.localeCompare(b.piece));
      setEntries(list);
      setLoading(false);
    });
  }, [period, storeFilter]);

  const visible = entries.filter((e) => !search || `${e.piece} ${e.label} ${e.account}`.toLowerCase().includes(search.toLowerCase()));

  const balances = useMemo(() => {
    const m = new Map<string, number>();
    entries.forEach((e) => m.set(e.account, (m.get(e.account) ?? 0) + e.debit - e.credit));
    return Array.from(m.entries());
  }, [entries]);
  const sales = -(balances.find(([a]) => a === ACCOUNTS.ventes)?.[1] ?? 0);
  const purchases = balances.find(([a]) => a === ACCOUNTS.achats)?.[1] ?? 0;

  const exportCsv = () =>
    downloadCsv(`journal-${period}.csv`, [
      ["Date", "Pièce", "Libellé", "Compte", "Débit", "Crédit"],
      ...entries.map((e) => [e.date, e.piece, e.label, e.account, e.debit || "", e.credit || ""]),
    ]);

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
        <button onClick={exportCsv} disabled={!entries.length} className="inline-flex h-10 items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 text-sm font-semibold text-ink disabled:opacity-40">
          <Download className="h-4 w-4" /> Exporter pour le comptable
        </button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Kpi label="Ventes" value={formatCurrency(sales)} />
        <Kpi label="Achats" value={formatCurrency(purchases)} />
        <Kpi label="Marge brute" value={formatCurrency(sales - purchases)} strong />
      </div>

      <p className="text-sm text-gray-500">
        Les écritures sont créées automatiquement à partir de vos ventes de caisse, de vos factures payées et de vos achats reçus.
      </p>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher une pièce, un compte" className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3" />
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white md:overflow-x-auto">
        <table className="table-cards w-full text-left text-sm">
          <thead className="bg-gray-50 text-xs font-semibold text-gray-500">
            <tr>
              <th className="px-4 py-3">Pièce</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Libellé</th>
              <th className="px-4 py-3">Compte</th>
              <th className="px-4 py-3 text-right">Débit</th>
              <th className="px-4 py-3 text-right">Crédit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-500">Chargement…</td></tr>
            ) : visible.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-500">Aucune écriture sur cette période.</td></tr>
            ) : (
              visible.map((e, k) => (
                <tr key={k}>
                  <td className="px-4 py-2.5 font-medium text-ink">{e.piece}</td>
                  <td className="px-4 py-2.5 text-gray-600">{new Date(e.date).toLocaleDateString("fr-FR")}</td>
                  <td className="px-4 py-2.5 text-gray-600">{e.label}</td>
                  <td className="px-4 py-2.5 text-gray-600">{e.account}</td>
                  <td className="px-4 py-2.5 text-right font-medium text-ink">{e.debit ? formatCurrency(e.debit) : ""}</td>
                  <td className="px-4 py-2.5 text-right font-medium text-ink">{e.credit ? formatCurrency(e.credit) : ""}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Kpi({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`rounded-2xl p-3 sm:p-4 ${strong ? "bg-sky-900 text-white" : "border border-gray-200 bg-white"}`}>
      <p className={`text-xs ${strong ? "text-sky-300" : "text-gray-500"}`}>{label}</p>
      <p className={`mt-1 truncate font-display text-base font-bold sm:text-xl ${strong ? "" : "text-ink"}`}>{value}</p>
    </div>
  );
}
