"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, Clock, X } from "lucide-react";
import { useOrg } from "@/lib/org-context";
import { planByCode, formatFcfa, whatsappLink, TRIAL_DAYS } from "@/lib/plans";
import { paymentConfig, startCheckout } from "@/lib/billing-client";
import { useT, type MessageKey } from "@/lib/i18n";

type Choice = { plan: "pro" | "entreprise"; cycle: "mensuel" | "annuel"; label: string; labelKey: MessageKey; price: number; per: MessageKey; note?: MessageKey };
const CHOICES: Choice[] = [
  { plan: "pro", cycle: "mensuel", label: "Pro mensuel", labelKey: "paywall.proMonthly", price: 5000, per: "paywall.perMonth" },
  { plan: "pro", cycle: "annuel", label: "Pro annuel", labelKey: "paywall.proYearly", price: 50000, per: "paywall.perYear", note: "paywall.twoMonths" },
  { plan: "entreprise", cycle: "annuel", label: "Entreprise", labelKey: "paywall.business", price: 150000, per: "paywall.perYear", note: "paywall.unlimited" },
];

/**
 * Fin de l'essai (ou d'un forfait payé) : fenêtre plein écran pour choisir un abonnement mensuel ou annuel.
 * Le client peut continuer avec le forfait Gratuit (limité) ; la fenêtre revient à la prochaine ouverture.
 */
export function TrialEndedModal() {
  const { org, isAdmin, isSuperAdmin } = useOrg();
  const pathname = usePathname();
  const { t } = useT();
  const [dismissed, setDismissed] = useState(true);
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const expired = !!org && org.plan !== "gratuit" && org.effective_plan === "gratuit" && org.status !== "suspendu";
  const key = org ? `wf-paywall-${org.id}` : "";

  useEffect(() => {
    if (!expired || !key) return;
    const t = setTimeout(() => setDismissed(sessionStorage.getItem(key) === "1"), 0);
    paymentConfig().then((c) => setOnline(c.saspay || c.wave));
    return () => clearTimeout(t);
  }, [expired, key]);

  if (!org || !expired || dismissed || isSuperAdmin || pathname.startsWith("/settings")) return null;

  const close = () => {
    sessionStorage.setItem(key, "1");
    setDismissed(true);
  };
  const choose = async (c: Choice) => {
    setError("");
    if (!online) {
      window.open(whatsappLink(`Bonjour, je souhaite payer le forfait ${c.label} (${formatFcfa(c.price)}) pour « ${org.name} ».`), "_blank", "noopener");
      return;
    }
    setBusy(`${c.plan}-${c.cycle}`);
    try {
      window.location.assign(await startCheckout(c.plan, c.cycle));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(null);
    }
  };

  const wasTrial = org.is_trial;
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={t("paywall.subscription")}>
      <div className="fade-in absolute inset-0 bg-ink/70" />
      <div className="sheet-up relative max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-3xl sm:p-6">
        <button onClick={close} className="absolute right-4 top-4 rounded-full bg-gray-100 p-2" aria-label={t("common.close")}>
          <X className="h-5 w-5" />
        </button>
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-wax-light text-amber-800">
          <Clock className="h-6 w-6" />
        </span>
        <h2 className="mt-3 pr-10 font-display text-2xl font-extrabold text-ink">
          {wasTrial ? t("paywall.trialOver", { n: TRIAL_DAYS }) : t("paywall.planOver", { plan: planByCode(org.plan).name })}
        </h2>
        <p className="mt-1 text-sm text-gray-600">
          {t("paywall.text")}
        </p>

        {isAdmin ? (
          <ul className="mt-5 space-y-2">
            {CHOICES.map((c) => {
              const id = `${c.plan}-${c.cycle}`;
              const featured = c.plan === "pro" && c.cycle === "annuel";
              return (
                <li key={id}>
                  <button
                    onClick={() => choose(c)}
                    disabled={busy !== null}
                    className={`flex w-full items-center gap-3 rounded-2xl border p-4 text-left disabled:opacity-60 ${featured ? "border-sky-400 bg-sky-50 ring-2 ring-sky-100" : "border-gray-200 hover:border-sky-300"}`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-display text-base font-bold text-ink">{t(c.labelKey)}</span>
                      {c.note && <span className="block text-xs font-medium text-sky-700">{t(c.note)}</span>}
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-display text-lg font-extrabold text-ink">{formatFcfa(c.price)}</span>
                      <span className="block text-xs text-gray-500">{busy === id ? t("paywall.opening") : t(c.per)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-5 rounded-2xl bg-gray-50 p-4 text-sm text-ink">{t("paywall.askOwner")}</p>
        )}

        {error && <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <ul className="mt-4 space-y-1 text-xs text-gray-500">
          <li className="flex gap-1.5"><Check className="h-3.5 w-3.5 shrink-0 text-sky-600" /> {online ? t("paywall.payOnline") : t("paywall.payWhatsapp")}</li>
          <li className="flex gap-1.5"><Check className="h-3.5 w-3.5 shrink-0 text-sky-600" /> {t("paywall.activated")}</li>
        </ul>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
          <Link href="/settings?tab=billing" onClick={close} className="flex h-12 items-center justify-center rounded-xl bg-wax sm:flex-1 text-sm font-bold text-ink hover:bg-wax-dark">
            {t("paywall.compare")}
          </Link>
          <button onClick={close} className="h-12 rounded-xl text-sm font-semibold text-gray-600 hover:bg-gray-50 sm:flex-1">
            {t("paywall.continueFree")}
          </button>
        </div>
      </div>
    </div>
  );
}
