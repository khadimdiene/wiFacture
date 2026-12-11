"use client";

import { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { PLANS, formatFcfa, TRIAL_DAYS } from "@/lib/plans";

export function Pricing() {
  const [cycle, setCycle] = useState<"mensuel" | "annuel">("annuel");
  const [free, pro, entreprise] = PLANS;

  const price = (p: (typeof PLANS)[number]) => (cycle === "annuel" ? p.priceYearly : p.priceMonthly);

  return (
    <div>
      <div className="mb-8 flex justify-center">
        <div className="inline-flex rounded-full bg-white p-1 ring-1 ring-sky-900/10" role="radiogroup" aria-label="Période de paiement">
          {(["mensuel", "annuel"] as const).map((c) => (
            <button
              key={c}
              role="radio"
              aria-checked={cycle === c}
              onClick={() => setCycle(c)}
              className={`rounded-full px-5 py-2 text-sm font-semibold ${cycle === c ? "bg-sky-900 text-white" : "text-gray-600"}`}
            >
              {c === "mensuel" ? "Par mois" : "Par an"}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_1fr_1.35fr] lg:items-stretch">
        {/* Entreprise en premier sur téléphone */}
        <article className="order-first flex flex-col rounded-[28px] bg-sky-900 p-7 text-white lg:order-last lg:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-2xl font-bold">{entreprise.name}</h3>
            <span className="rounded-full bg-wax px-3 py-1 text-xs font-bold text-ink">{TRIAL_DAYS} jours offerts</span>
          </div>
          <p className="mt-1 text-sky-200">{entreprise.tagline}</p>
          <p className="mt-6 font-display text-5xl font-bold tracking-tight">
            150 000<span className="text-xl font-semibold text-sky-300"> FCFA / an</span>
          </p>
          <p className="mt-1 text-sm text-sky-300">Soit 12 500 FCFA par mois, payés une fois par an.</p>
          <ul className="mt-6 flex-1 space-y-3">
            {entreprise.features.map((f) => (
              <li key={f} className="flex gap-3">
                <Check className="mt-0.5 h-5 w-5 shrink-0 text-wax" /> {f}
              </li>
            ))}
          </ul>
          <Link href="/login?tab=register&plan=entreprise" className="mt-8 rounded-2xl bg-wax py-4 text-center font-semibold text-ink hover:bg-wax-dark">
            Essayer {TRIAL_DAYS} jours gratuitement
          </Link>
        </article>

        {[free, pro].map((p) => {
          const amount = price(p);
          return (
            <article key={p.code} className="flex flex-col rounded-[28px] bg-white p-7 ring-1 ring-sky-900/10">
              <h3 className="font-display text-2xl font-bold text-sky-900">{p.name}</h3>
              <p className="mt-1 text-gray-600">{p.tagline}</p>
              <p className="mt-6 font-display text-4xl font-bold tracking-tight text-ink">
                {amount === 0 ? "0" : amount?.toLocaleString("fr-FR").replace(/ /g, " ")}
                <span className="text-lg font-semibold text-gray-500"> FCFA{amount ? (cycle === "annuel" ? " / an" : " / mois") : ""}</span>
              </p>
              <p className="mt-1 text-sm text-gray-500">
                {p.code === "gratuit" ? "Sans limite de durée." : cycle === "annuel" ? `2 mois offerts par rapport à ${formatFcfa(p.priceMonthly! * 12)}.` : `Ou ${formatFcfa(p.priceYearly!)} par an.`}
              </p>
              <ul className="mt-6 flex-1 space-y-3 text-ink">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-3">
                    <Check className="mt-0.5 h-5 w-5 shrink-0 text-cash" /> {f}
                  </li>
                ))}
              </ul>
              <Link
                href={`/login?tab=register&plan=${p.code}`}
                className="mt-8 rounded-2xl border-2 border-sky-900 py-3.5 text-center font-semibold text-sky-900 hover:bg-sky-50"
              >
                {p.code === "gratuit" ? "Commencer gratuitement" : "Choisir Pro"}
              </Link>
            </article>
          );
        })}
      </div>
    </div>
  );
}
