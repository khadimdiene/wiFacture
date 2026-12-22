"use client";

import { useEffect, useState } from "react";
import { BarChart3, Table2, Radio, Users, Eye, UserPlus, MonitorSmartphone } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { countryByCode } from "@/lib/currency";

interface Row {
  label: string;
  visitors: number;
  views?: number;
}
interface Traffic {
  days: { day: string; visitors: number; views: number }[];
  now: number;
  today: number;
  visits: number;
  views: number;
  app_users: number;
  signups: number;
  pages: Row[];
  sources: Row[];
  countries: Row[];
  devices: Row[];
}

const RANGES = [7, 30, 90] as const;
const nf = (n: number) => Number(n).toLocaleString("fr-FR").replace(/ /g, " ");

function niceMax(n: number) {
  if (n <= 5) return 5;
  const p = 10 ** Math.floor(Math.log10(n));
  return Math.ceil(n / p) * p;
}

const PAGE_NAMES: Record<string, string> = {
  "/": "Accueil du site",
  "/login": "Connexion / inscription",
  "/register": "Inscription",
  "/menu": "Menu de l'application",
};

/** Administration › Trafic : visiteurs du site, pages vues, provenance. */
export function TrafficDashboard() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const [data, setData] = useState<Traffic | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "missing" | "error">("loading");
  const [message, setMessage] = useState("");
  const [active, setActive] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);

  useEffect(() => {
    let alive = true;
    supabase.rpc("admin_traffic", { p_days: days }).then(({ data: out, error }) => {
      if (!alive) return;
      if (error) {
        setState(/Could not find the function|admin_traffic/i.test(error.message) ? "missing" : "error");
        setMessage(error.message);
        return;
      }
      setData(out as Traffic);
      setState("ok");
    });
    return () => {
      alive = false;
    };
  }, [days]);

  if (state === "loading") return <p className="py-10 text-center text-sm text-gray-500">Chargement du trafic…</p>;
  if (state === "missing") {
    return (
      <div className="rounded-2xl border border-wax bg-wax-light p-5 text-sm text-amber-950">
        <p className="font-semibold">Le compteur de visites n&apos;est pas encore activé dans la base.</p>
        <p className="mt-1">
          Ouvrez Supabase › SQL Editor, collez le fichier <code className="rounded bg-white/70 px-1">supabase/maj-2026-12-international-trafic.sql</code> puis « Run ».
          Les visites sont comptées dès cet instant.
        </p>
      </div>
    );
  }
  if (state === "error" || !data) return <p className="rounded-xl bg-red-50 p-4 text-sm text-red-700">Trafic indisponible : {message}</p>;

  const series = data.days ?? [];
  const top = niceMax(Math.max(0, ...series.map((d) => d.visitors)));
  const ticks = [0, top / 2, top];
  const fmtDay = (d: string, long = false) =>
    new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", long ? { weekday: "long", day: "numeric", month: "long" } : { day: "numeric", month: "short" });
  const every = series.length > 31 ? 14 : series.length > 10 ? 5 : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold text-ink">Trafic du site</h2>
          <p className="text-xs text-gray-500">Comptage sans cookie, robots exclus. Vous seul voyez ces chiffres.</p>
        </div>
        <div className="inline-flex rounded-full border border-gray-200 bg-white p-1 text-sm" role="radiogroup" aria-label="Période">
          {RANGES.map((r) => (
            <button
              key={r}
              role="radio"
              aria-checked={days === r}
              onClick={() => setDays(r)}
              className={`rounded-full px-3.5 py-1 font-semibold ${days === r ? "bg-sky-600 text-white" : "text-gray-600"}`}
            >
              {r} j
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile icon={Radio} label="En ce moment" value={nf(data.now)} sub="5 dernières minutes" live />
        <Tile icon={Users} label="Visiteurs aujourd'hui" value={nf(data.today)} />
        <Tile icon={Users} label={`Visites (${days} j)`} value={nf(data.visits)} sub="1 visiteur par jour" />
        <Tile icon={Eye} label={`Pages vues (${days} j)`} value={nf(data.views)} />
        <Tile icon={UserPlus} label={`Inscriptions (${days} j)`} value={nf(data.signups)} sub={`${nf(data.app_users)} utilisateur(s) actifs`} />
      </div>

      <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-ink">Visiteurs par jour</h3>
            <p className="text-xs text-gray-500">Site public (hors espace des commerçants)</p>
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
          <div className="mt-4 max-h-80 overflow-y-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-left text-xs text-gray-500">
                  <th className="py-2 font-medium">Jour</th>
                  <th className="py-2 text-right font-medium">Visiteurs</th>
                  <th className="py-2 text-right font-medium">Pages vues</th>
                </tr>
              </thead>
              <tbody>
                {[...series].reverse().map((d) => (
                  <tr key={d.day} className="border-b border-gray-100 last:border-0">
                    <td className="py-2 capitalize text-ink">{fmtDay(d.day, true)}</td>
                    <td className="py-2 text-right font-semibold tabular-nums text-ink">{nf(d.visitors)}</td>
                    <td className="py-2 text-right tabular-nums text-gray-600">{nf(d.views)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="mt-6 flex gap-2">
            <div className="relative h-44 w-8 shrink-0 text-right text-[10px] tabular-nums text-gray-400">
              {ticks.map((t) => (
                <span key={t} className="absolute right-0" style={{ bottom: `${(t / top) * 100}%`, transform: "translateY(50%)" }}>
                  {nf(t)}
                </span>
              ))}
            </div>
            <div className="min-w-0 flex-1">
              <div className="relative h-44" onMouseLeave={() => setActive(null)}>
                {ticks.map((t) => (
                  <div key={t} className="absolute inset-x-0 border-t border-gray-100" style={{ bottom: `${(t / top) * 100}%` }} />
                ))}
                <div className="absolute inset-0 flex items-end">
                  {series.map((d, i) => {
                    const h = (d.visitors / top) * 100;
                    const on = active === i;
                    const edge = i < series.length * 0.2 ? "left-0" : i > series.length * 0.8 ? "right-0" : "left-1/2 -translate-x-1/2";
                    return (
                      <button
                        key={d.day}
                        type="button"
                        onMouseEnter={() => setActive(i)}
                        onFocus={() => setActive(i)}
                        onBlur={() => setActive(null)}
                        onClick={() => setActive(on ? null : i)}
                        className="relative flex h-full flex-1 items-end justify-center focus:outline-none"
                        aria-label={`${fmtDay(d.day, true)} : ${d.visitors} visiteur(s), ${d.views} page(s) vue(s)`}
                      >
                        <span
                          className={`block w-[70%] max-w-5 rounded-t ${on ? "bg-sky-800" : "bg-sky-600"}`}
                          style={{ height: d.visitors > 0 ? `max(${h}%, 3px)` : 0 }}
                        />
                        {on && (
                          <span
                            role="tooltip"
                            className={`pointer-events-none absolute z-10 w-max rounded-lg bg-ink px-2.5 py-1.5 text-left text-xs text-white shadow-lg ${edge}`}
                            style={{ bottom: `calc(${Math.min(h, 75)}% + 8px)` }}
                          >
                            <span className="block capitalize text-gray-300">{fmtDay(d.day, true)}</span>
                            <span className="block font-semibold">{nf(d.visitors)} visiteur(s)</span>
                            <span className="block text-gray-300">{nf(d.views)} page(s) vue(s)</span>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="mt-1.5 flex border-t border-gray-300">
                {series.map((d, i) => (
                  <span key={d.day} className="flex-1 overflow-visible whitespace-nowrap pt-1 text-center text-[10px] text-gray-400">
                    {i % every === 0 || i === series.length - 1 ? fmtDay(d.day) : ""}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Ranking title="Pages les plus vues" rows={data.pages} value={(r) => r.views ?? r.visitors} unit="vue(s)" label={(l) => PAGE_NAMES[l] ?? l} />
        <Ranking title="D'où viennent les visiteurs" rows={data.sources} value={(r) => r.visitors} unit="visiteur(s)" />
        <Ranking
          title="Pays"
          rows={data.countries}
          value={(r) => r.visitors}
          unit="visiteur(s)"
          label={(l) => (l === "??" ? "Inconnu" : countryByCode(l)?.fr ?? l)}
        />
        <Ranking
          title="Appareils"
          icon={MonitorSmartphone}
          rows={data.devices}
          value={(r) => r.visitors}
          unit="visiteur(s)"
          label={(l) => l.charAt(0).toUpperCase() + l.slice(1)}
        />
      </div>
    </div>
  );
}

function Tile({ icon: Icon, label, value, sub, live }: { icon: typeof Users; label: string; value: string; sub?: string; live?: boolean }) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4">
      <p className="flex items-center gap-1.5 text-xs text-gray-500">
        {live ? <span className="h-2 w-2 animate-pulse rounded-full bg-cash" aria-hidden /> : <Icon className="h-3.5 w-3.5" aria-hidden />}
        {label}
      </p>
      <p className="mt-1 font-display text-2xl font-extrabold tabular-nums text-ink">{value}</p>
      {sub && <p className="text-[11px] text-gray-400">{sub}</p>}
    </div>
  );
}

function Ranking({
  title,
  rows,
  value,
  unit,
  label = (l) => l,
}: {
  title: string;
  icon?: typeof Users;
  rows: Row[];
  value: (r: Row) => number;
  unit: string;
  label?: (l: string) => string;
}) {
  const max = Math.max(1, ...rows.map(value));
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
      <h3 className="font-display text-base font-bold text-ink">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-gray-500">Pas encore de visites sur cette période.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {rows.map((r) => (
            <li key={r.label} className="text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-ink" title={r.label}>{label(r.label)}</span>
                <span className="shrink-0 tabular-nums text-gray-600">
                  {nf(value(r))} <span className="text-xs text-gray-400">{unit}</span>
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-gray-100">
                <div className="h-1.5 rounded-full bg-sky-600" style={{ width: `${(value(r) / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
