"use client";

import { useMemo, useState } from "react";
import { BarChart3, Table2 } from "lucide-react";
import { planByCode, formatFcfa } from "@/lib/plans";

export interface RevenuePayment {
  plan: string;
  amount: number;
  provider: string;
  status: string;
  paid_at: string | null;
  created_at: string;
}

const METHOD_LABEL: Record<string, string> = { manuel: "Espèces / virement", wave: "Wave", orange_money: "Orange Money" };

/** Montant compact pour les axes : 150 000 → « 150k », 1 200 000 → « 1,2 M ». */
function compact(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}

/** Graduation « ronde » au-dessus du maximum (1, 2, 2,5 ou 5 × 10^n). */
function niceMax(max: number) {
  if (max <= 0) return 10_000;
  const exp = Math.pow(10, Math.floor(Math.log10(max)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * exp >= max) return m * exp;
  return 10 * exp;
}

/**
 * Tableau de bord de l'argent encaissé par WiFacture (abonnements payés),
 * et du volume de ventes que les commerçants enregistrent dans leurs caisses.
 */
export function RevenueDashboard({
  payments, merchantSales30d, allTime, now,
}: { payments: RevenuePayment[]; merchantSales30d: number; allTime?: number; now: number }) {
  const [asTable, setAsTable] = useState(false);
  const [active, setActive] = useState<number | null>(null);

  const paid = useMemo(() => payments.filter((p) => p.status === "payé"), [payments]);

  const months = useMemo(() => {
    const d = new Date(now);
    const list: { key: string; label: string; long: string; amount: number; count: number }[] = [];
    for (let i = 11; i >= 0; i--) {
      const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
      list.push({
        key: `${m.getFullYear()}-${m.getMonth()}`,
        label: m.toLocaleDateString("fr-FR", { month: "short" }).replace(".", ""),
        long: m.toLocaleDateString("fr-FR", { month: "long", year: "numeric" }),
        amount: 0,
        count: 0,
      });
    }
    const index = new Map(list.map((m, i) => [m.key, i]));
    for (const p of paid) {
      const t = new Date(p.paid_at ?? p.created_at);
      const i = index.get(`${t.getFullYear()}-${t.getMonth()}`);
      if (i !== undefined) {
        list[i].amount += Number(p.amount);
        list[i].count += 1;
      }
    }
    return list;
  }, [paid, now]);

  const year = new Date(now).getFullYear();
  const listed = paid.reduce((s, p) => s + Number(p.amount), 0);
  // Total exact par entreprise (la liste des paiements est limitée aux 1 000 plus récents).
  const total = Math.max(allTime ?? 0, listed);
  const thisYear = paid.filter((p) => new Date(p.paid_at ?? p.created_at).getFullYear() === year).reduce((s, p) => s + Number(p.amount), 0);
  const last12 = months.reduce((s, m) => s + m.amount, 0);

  const group = (key: (p: RevenuePayment) => string) => {
    const map = new Map<string, { amount: number; count: number }>();
    for (const p of paid) {
      const k = key(p);
      const cur = map.get(k) ?? { amount: 0, count: 0 };
      map.set(k, { amount: cur.amount + Number(p.amount), count: cur.count + 1 });
    }
    return Array.from(map.entries()).sort((a, b) => b[1].amount - a[1].amount);
  };
  const byPlan = group((p) => planByCode(p.plan).name);
  const byMethod = group((p) => METHOD_LABEL[p.provider] ?? p.provider);

  const top = niceMax(Math.max(...months.map((m) => m.amount)));
  const ticks = [0, top / 2, top];
  const current = months.length - 1;
  const peak = months.reduce((best, m, i) => (m.amount > months[best].amount ? i : best), 0);
  const labelled = new Set([current, ...(months[peak].amount > 0 ? [peak] : [])]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure label="Encaissé depuis le début" value={formatFcfa(total)} sub={`${paid.length}${paid.length >= 1000 ? "+" : ""} paiement(s)`} />
        <Figure label={`Encaissé en ${year}`} value={formatFcfa(thisYear)} />
        <Figure label="12 derniers mois" value={formatFcfa(last12)} />
        <Figure label="Ventes de vos clients (30 j)" value={formatFcfa(merchantSales30d)} sub="Volume enregistré dans leurs caisses" />
      </div>

      <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-ink">Abonnements encaissés par mois</h3>
            <p className="text-xs text-gray-500">Paiements reçus, en FCFA</p>
          </div>
          <button
            onClick={() => setAsTable((v) => !v)}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-gray-200 px-3 text-xs font-semibold text-ink hover:bg-gray-50"
          >
            {asTable ? <BarChart3 className="h-4 w-4" /> : <Table2 className="h-4 w-4" />}
            {asTable ? "Graphique" : "Tableau"}
          </button>
        </div>

        {asTable ? (
          <table className="mt-4 w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 text-left text-xs text-gray-500">
                <th className="py-2 font-medium">Mois</th>
                <th className="py-2 text-right font-medium">Paiements</th>
                <th className="py-2 text-right font-medium">Montant</th>
              </tr>
            </thead>
            <tbody>
              {[...months].reverse().map((m) => (
                <tr key={m.key} className="border-b border-gray-100 last:border-0">
                  <td className="py-2 capitalize text-ink">{m.long}</td>
                  <td className="py-2 text-right tabular-nums text-gray-600">{m.count}</td>
                  <td className="py-2 text-right font-semibold tabular-nums text-ink">{formatFcfa(m.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="mt-6 flex gap-2">
            {/* Axe des montants */}
            <div className="relative h-48 w-9 shrink-0 text-right text-[10px] tabular-nums text-gray-400">
              {ticks.map((t) => (
                <span key={t} className="absolute right-0" style={{ bottom: `${(t / top) * 100}%`, transform: "translateY(50%)" }}>
                  {compact(t)}
                </span>
              ))}
            </div>
            <div className="min-w-0 flex-1">
              <div className="relative h-48" onMouseLeave={() => setActive(null)}>
                {ticks.map((t) => (
                  <div key={t} className="absolute inset-x-0 border-t border-gray-100" style={{ bottom: `${(t / top) * 100}%` }} />
                ))}
                <div className="absolute inset-0 flex items-end">
                  {months.map((m, i) => {
                    const h = (m.amount / top) * 100;
                    const on = active === i;
                    return (
                      <button
                        key={m.key}
                        type="button"
                        onMouseEnter={() => setActive(i)}
                        onFocus={() => setActive(i)}
                        onBlur={() => setActive(null)}
                        onClick={() => setActive(on ? null : i)}
                        className="relative flex h-full flex-1 items-end justify-center focus:outline-none"
                        aria-label={`${m.long} : ${formatFcfa(m.amount)}, ${m.count} paiement(s)`}
                      >
                        {labelled.has(i) && m.amount > 0 && !on && (
                          <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[10px] font-semibold text-ink" style={{ bottom: `calc(${h}% + 4px)` }}>
                            {compact(m.amount)}
                          </span>
                        )}
                        <span
                          className={`block w-[60%] max-w-6 rounded-t ${on ? "bg-sky-800" : "bg-sky-600"}`}
                          style={{ height: m.amount > 0 ? `max(${h}%, 3px)` : 0 }}
                        />
                        {on && (
                          <span
                            role="tooltip"
                            className={`pointer-events-none absolute z-10 w-max rounded-lg bg-ink px-2.5 py-1.5 text-left text-xs text-white shadow-lg ${
                              i < 2 ? "left-0" : i > 9 ? "right-0" : "left-1/2 -translate-x-1/2"
                            }`}
                            style={{ bottom: `calc(${Math.min(h, 80)}% + 8px)` }}
                          >
                            <span className="block capitalize text-gray-300">{m.long}</span>
                            <span className="block font-semibold">{formatFcfa(m.amount)}</span>
                            <span className="block text-gray-300">{m.count} paiement(s)</span>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="mt-1.5 flex border-t border-gray-300">
                {months.map((m, i) => (
                  <span key={m.key} className={`flex-1 pt-1 text-center text-[10px] ${i === current ? "font-semibold text-ink" : "text-gray-400"}`}>
                    {m.label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      <div className="grid gap-3 md:grid-cols-2">
        <Breakdown title="Par forfait" rows={byPlan} total={listed} />
        <Breakdown title="Par moyen de paiement" rows={byMethod} total={listed} />
      </div>
    </div>
  );
}

function Figure({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="mt-1 truncate font-display text-lg font-extrabold text-ink sm:text-xl">{value}</p>
      {sub && <p className="mt-0.5 truncate text-[11px] text-gray-400">{sub}</p>}
    </div>
  );
}

function Breakdown({ title, rows, total }: { title: string; rows: [string, { amount: number; count: number }][]; total: number }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4">
      <h3 className="mb-3 font-display text-sm font-bold text-ink">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-gray-500">Aucun paiement reçu pour l&apos;instant.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map(([name, v]) => (
            <li key={name}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-ink">{name} <span className="text-xs text-gray-400">· {v.count}</span></span>
                <span className="font-semibold tabular-nums text-ink">{formatFcfa(v.amount)}</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100">
                <div className="h-full rounded-full bg-sky-600" style={{ width: `${total ? (v.amount / total) * 100 : 0}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
