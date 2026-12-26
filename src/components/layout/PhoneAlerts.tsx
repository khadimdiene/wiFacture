"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, BellRing, Check, Loader2, Smartphone } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { formatMoney } from "@/lib/currency";
import { ALERT_KINDS, ALERT_WARN, alertText, type AlertData, type AlertKind } from "@/lib/alerts";
import {
  DEFAULT_KINDS,
  currentSubscription,
  disablePush,
  enablePush,
  readPrefs,
  readPushState,
  testPush,
  updatePrefs,
  type PushPrefs,
  type PushState,
} from "@/lib/push";
import { useLang } from "@/lib/i18n";

export interface ActivityAlert {
  id: string;
  kind: string;
  data: AlertData;
  created_at: string;
}

const seenKey = (org: string) => `wure.alerts.seen.${org}`;

function readSeen(org: string | undefined) {
  if (!org || typeof window === "undefined") return 0;
  return Number(localStorage.getItem(seenKey(org))) || 0;
}

/** Dernières alertes d'activité de l'entreprise (propriétaire et administrateurs). */
export function useActivityAlerts(orgId: string | undefined, enabled: boolean) {
  const [items, setItems] = useState<ActivityAlert[]>([]);
  const [seen, setSeen] = useState(() => readSeen(orgId));

  const load = useCallback(async () => {
    if (!orgId || !enabled) return;
    const { data, error } = await supabase
      .from("activity_alerts")
      .select("id, kind, data, created_at")
      .eq("organization_id", orgId)
      .order("created_at", { ascending: false })
      .limit(30);
    // Table absente (mise à jour SQL pas encore faite) : on n'affiche simplement rien.
    if (!error) setItems((data ?? []) as ActivityAlert[]);
  }, [orgId, enabled]);

  useEffect(() => {
    if (!orgId || !enabled) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSeen(readSeen(orgId));
    load();
    const t = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 60_000);
    const onFocus = () => load();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, [load, orgId, enabled]);

  const unread = enabled ? items.filter((a) => new Date(a.created_at).getTime() > seen).length : 0;

  const markSeen = useCallback(() => {
    if (!orgId) return;
    const now = Date.now();
    localStorage.setItem(seenKey(orgId), String(now));
    // Les points restent visibles pendant la lecture.
    setTimeout(() => setSeen(now), 4000);
  }, [orgId]);

  return { items: enabled ? items : [], unread, seen, markSeen };
}

function ago(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `il y a ${h} h`;
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

/** Une ligne d'activité dans la cloche. */
export function ActivityRow({ alert, currency, unread, onOpen }: { alert: ActivityAlert; currency: string; unread: boolean; onOpen: () => void }) {
  const text = alertText(alert.kind, alert.data ?? {}, (n) => formatMoney(n, currency));
  const warn = ALERT_WARN.includes(alert.kind as AlertKind);
  return (
    <Link
      href={text.url}
      onClick={onOpen}
      className={`block rounded-2xl border p-3 ${warn ? "border-red-200 bg-red-50/60" : unread ? "border-sky-200 bg-sky-50/50" : "border-gray-100"}`}
    >
      <p className="flex items-center justify-between gap-2">
        <span className={`flex min-w-0 items-center gap-1.5 font-semibold ${warn ? "text-red-800" : "text-ink"}`}>
          {warn && <AlertTriangle className="h-4 w-4 shrink-0" />}
          <span className="truncate">{text.title}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-gray-500">
          {ago(alert.created_at)}
          {unread && <span className="h-2 w-2 rounded-full bg-wax" aria-label="Nouvelle" />}
        </span>
      </p>
      {text.body && <p className="mt-0.5 text-sm text-gray-600">{text.body}</p>}
    </Link>
  );
}

/** Réglage des notifications envoyées sur ce téléphone. */
export function PhoneAlertsSettings() {
  const lang = useLang();
  const [state, setState] = useState<PushState>("loading");
  const [prefs, setPrefs] = useState<PushPrefs>({ kinds: DEFAULT_KINDS, min: 0 });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const s = await readPushState();
      if (!alive) return;
      setState(s);
      if (s === "on") {
        const sub = await currentSubscription();
        const saved = sub ? await readPrefs(sub.endpoint).catch(() => null) : null;
        if (alive && saved) setPrefs(saved);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      await job();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "Une erreur est survenue." });
    } finally {
      setBusy(false);
    }
  };

  const turnOn = () =>
    run(async () => {
      const s = await enablePush(prefs, lang);
      setState(s);
      if (s === "on") {
        const err = await testPush();
        setMessage(err ? { ok: false, text: err } : { ok: true, text: "Activées : une notification d'essai vient d'être envoyée." });
      }
    });

  const turnOff = () =>
    run(async () => {
      setState(await disablePush());
      setMessage({ ok: true, text: "Ce téléphone ne recevra plus de notifications." });
    });

  const save = (next: PushPrefs) => {
    setPrefs(next);
    if (state === "on") run(() => updatePrefs(next, lang));
  };

  const toggle = (k: AlertKind) => {
    const kinds = prefs.kinds.includes(k) ? prefs.kinds.filter((x) => x !== k) : [...prefs.kinds, k];
    save({ ...prefs, kinds });
  };

  return (
    <section className="space-y-3">
      <div className="rounded-2xl bg-sky-50 p-3.5">
        <p className="flex items-center gap-2 font-semibold text-ink">
          <Smartphone className="h-5 w-5 text-sky-700" /> Notifications sur ce téléphone
        </p>
        <p className="mt-1 text-sm text-gray-600">
          Recevez les ventes et les actions importantes de vos boutiques, même quand l&apos;application est fermée.
        </p>

        {state === "loading" && <Loader2 className="mt-3 h-5 w-5 animate-spin text-sky-700" />}
        {state === "unsupported" && (
          <p className="mt-3 text-sm text-gray-700">Ce navigateur ne reçoit pas les notifications. Ouvrez WURE avec Chrome, Safari ou Edge.</p>
        )}
        {state === "ios-install" && (
          <p className="mt-3 text-sm text-gray-700">
            Sur iPhone, ajoutez d&apos;abord WURE à l&apos;écran d&apos;accueil (bouton Partager, puis « Sur l&apos;écran d&apos;accueil »), ouvrez-le
            depuis l&apos;icône, puis revenez ici.
          </p>
        )}
        {state === "not-configured" && <p className="mt-3 text-sm text-gray-700">Les notifications seront disponibles après la prochaine mise à jour.</p>}
        {state === "denied" && (
          <p className="mt-3 text-sm text-gray-700">
            Les notifications sont bloquées pour WURE. Autorisez-les dans les réglages du navigateur (icône à gauche de l&apos;adresse), puis rechargez
            la page.
          </p>
        )}
        {state === "off" && (
          <button
            onClick={turnOn}
            disabled={busy}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 py-3 font-semibold text-white disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <BellRing className="h-5 w-5" />} Activer sur ce téléphone
          </button>
        )}
        {state === "on" && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-800">
              <Check className="h-4 w-4" /> Activées
            </span>
            <button
              onClick={() => run(async () => {
                const err = await testPush();
                setMessage(err ? { ok: false, text: err } : { ok: true, text: "Notification d'essai envoyée." });
              })}
              disabled={busy}
              className="rounded-full border border-sky-300 bg-white px-3 py-1 text-sm font-semibold text-sky-800 disabled:opacity-60"
            >
              Envoyer un essai
            </button>
            <button onClick={turnOff} disabled={busy} className="rounded-full px-3 py-1 text-sm font-semibold text-gray-600 underline disabled:opacity-60">
              Désactiver
            </button>
            {busy && <Loader2 className="h-4 w-4 animate-spin text-sky-700" />}
          </div>
        )}
        {message && (
          <p role="status" className={`mt-2 text-sm ${message.ok ? "text-emerald-800" : "text-red-700"}`}>
            {message.text}
          </p>
        )}
      </div>

      {(state === "on" || state === "off") && (
        <div>
          <p className="text-sm font-semibold text-ink">Me prévenir pour</p>
          <ul className="mt-1.5 divide-y divide-gray-100 rounded-2xl border border-gray-100">
            {ALERT_KINDS.map((k) => (
              <li key={k.kind}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={prefs.kinds.includes(k.kind)}
                    onChange={() => toggle(k.kind)}
                    disabled={busy}
                    className="h-5 w-5 shrink-0 accent-sky-700"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">{k.label}</span>
                    <span className="block text-xs text-gray-500">{k.hint}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <label className="mt-3 block text-sm font-semibold text-ink" htmlFor="alert-min">
            Ventes à partir de
          </label>
          <input
            id="alert-min"
            type="number"
            inputMode="numeric"
            min={0}
            step={500}
            value={prefs.min || ""}
            placeholder="Toutes les ventes"
            onChange={(e) => setPrefs({ ...prefs, min: Math.max(0, Number(e.target.value) || 0) })}
            onBlur={() => save(prefs)}
            className="mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-base"
          />
          <p className="mt-1 text-xs text-gray-500">Laissez vide pour être prévenu de chaque vente. Vos propres ventes ne vous sont pas notifiées.</p>
        </div>
      )}
    </section>
  );
}
