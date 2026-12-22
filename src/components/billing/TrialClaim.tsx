"use client";

import { useState } from "react";
import { Gift, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { friendlyError, useOrg } from "@/lib/org-context";
import { isValidPhone } from "@/lib/auth-guards";
import { TRIAL_DAYS, whatsappLink } from "@/lib/plans";
import { useT } from "@/lib/i18n";
import { useToast } from "@/components/ui/Toast";

/**
 * Compte créé avec Google ou Facebook : pas de téléphone, donc pas d'essai à l'inscription.
 * Le propriétaire donne son numéro WhatsApp ici et l'essai de 14 jours démarre.
 */
export function TrialClaim() {
  const { org, role, refresh } = useOrg();
  const { t } = useT();
  const toast = useToast();
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hidden, setHidden] = useState(false);

  const eligible = !!org && role === "owner" && org.plan === "gratuit" && !org.plan_expires_at && !org.is_trial && !org.phone;
  if (!eligible || hidden) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!isValidPhone(phone)) return setError(t("trial.badPhone"));
    setBusy(true);
    const { error: err } = await supabase.rpc("claim_trial", { p_phone: phone.trim() });
    setBusy(false);
    if (err) {
      if (/Could not find the function/i.test(err.message)) {
        window.open(whatsappLink(`Bonjour, je souhaite activer mon essai WURE pour « ${org.name} ». Mon numéro : ${phone.trim()}`), "_blank", "noopener");
        return;
      }
      return setError(friendlyError(err.message));
    }
    toast(t("trial.done", { n: TRIAL_DAYS }));
    await refresh();
  };

  return (
    <section className="relative mx-auto mt-6 max-w-xl rounded-3xl border border-wax bg-wax-light p-4 text-left sm:p-5">
      <button onClick={() => setHidden(true)} className="absolute right-3 top-3 rounded-full p-1.5 text-amber-900/60 hover:bg-white/60" aria-label={t("trial.later")}>
        <X className="h-4 w-4" />
      </button>
      <div className="flex items-start gap-3 pr-6">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white text-wax-dark">
          <Gift className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-base font-bold text-ink">{t("trial.title", { n: TRIAL_DAYS })}</h2>
          <p className="mt-0.5 text-sm text-amber-950/80">{t("trial.text")}</p>
        </div>
      </div>
      <form onSubmit={submit} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <label className="min-w-0 flex-1">
          <span className="sr-only">{t("trial.phone")}</span>
          <input
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+221 77 000 00 00"
            className="h-11 w-full rounded-xl border border-amber-200 bg-white px-3.5 text-base text-ink focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-100"
          />
        </label>
        <button type="submit" disabled={busy} className="h-11 shrink-0 rounded-xl bg-ink px-4 text-sm font-semibold text-white disabled:opacity-60">
          {busy ? t("common.wait") : t("trial.submit")}
        </button>
      </form>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
    </section>
  );
}
