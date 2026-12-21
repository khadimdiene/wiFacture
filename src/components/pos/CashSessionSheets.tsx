"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2, Share2, MessageCircle, Mail, Copy, Printer, LockKeyhole, History, ChevronRight, Unlock, AlertTriangle,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { friendlyError } from "@/lib/org-context";
import { formatCurrency } from "@/lib/utils";
import { printHtml, escapeHtml } from "@/lib/print";
import { nativeShare, whatsappShareUrl, emailShareUrl } from "@/lib/share";
import { Sheet } from "@/components/pos/PosSheet";

export interface SessionTotals {
  sales_count: number;
  total: number;
  cancelled_count: number;
  cancelled_total: number;
  by_method: Record<string, { count: number; amount: number }>;
  items_count: number;
}
export interface CashSession {
  id: string;
  store_id?: string;
  status: "ouverte" | "fermée";
  opened_at: string;
  opened_by_name?: string | null;
  closed_at?: string | null;
  closed_by_name?: string | null;
  opening_float: number;
  counted_cash: number | null;
  expected_cash: number | null;
  totals: SessionTotals | null;
  note: string | null;
}
export interface TopLine {
  name: string;
  qty: number;
  amount: number;
}

const METHOD_ORDER = ["Espèces", "Wave", "Orange Money", "Carte"];
const fmtF = (n: number) => `${Number(n).toLocaleString("fr-FR").replace(/ | /g, " ")} F`;
const when = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const hour = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

export function methodRows(t: SessionTotals | null) {
  const by = t?.by_method ?? {};
  const rank = (m: string) => (METHOD_ORDER.includes(m) ? METHOD_ORDER.indexOf(m) : 99);
  return Object.keys(by)
    .sort((a, b) => rank(a) - rank(b))
    .map((m) => ({ method: m, count: Number(by[m].count), amount: Number(by[m].amount) }));
}

/** Espèces que le tiroir doit contenir : fond de caisse + ventes en espèces. */
export function expectedCash(s: CashSession, totals: SessionTotals | null = s.totals) {
  return Number(s.opening_float) + Number(totals?.by_method?.["Espèces"]?.amount ?? 0);
}

function gapLabel(gap: number) {
  if (gap === 0) return "Caisse juste";
  return gap > 0 ? `Excédent de ${fmtF(gap)}` : `Manque ${fmtF(-gap)}`;
}

export function sessionRecapText({ session, orgName, storeName, top = [] }: { session: CashSession; orgName: string; storeName: string; top?: TopLine[] }) {
  const t = session.totals;
  const closed = session.status === "fermée" && session.closed_at;
  const expected = session.expected_cash ?? expectedCash(session);
  return [
    `${closed ? "Clôture de caisse" : "Point de caisse"} — ${orgName}`,
    storeName,
    `Ouverte : ${when(session.opened_at)}${session.opened_by_name ? ` (${session.opened_by_name})` : ""}`,
    closed ? `Fermée : ${when(session.closed_at!)}${session.closed_by_name ? ` (${session.closed_by_name})` : ""}` : null,
    "",
    `Total encaissé : ${fmtF(Number(t?.total ?? 0))}`,
    `${t?.sales_count ?? 0} vente(s) · ${t?.items_count ?? 0} article(s)`,
    ...methodRows(t).map((r) => `• ${r.method} : ${fmtF(r.amount)} (${r.count})`),
    t?.cancelled_count ? `Ventes annulées : ${t.cancelled_count} (${fmtF(Number(t.cancelled_total))})` : null,
    "",
    `Fond de caisse : ${fmtF(session.opening_float)}`,
    `Espèces attendues : ${fmtF(expected)}`,
    session.counted_cash !== null ? `Espèces comptées : ${fmtF(session.counted_cash)}` : null,
    session.counted_cash !== null ? `Écart : ${gapLabel(session.counted_cash - expected)}` : null,
    session.note ? `Note : ${session.note}` : null,
    top.length ? "\nMeilleures ventes :" : null,
    ...top.map((v) => `• ${v.qty} × ${v.name} : ${fmtF(v.amount)}`),
    "",
    "Envoyé depuis WiFacture",
  ]
    .filter((l) => l !== null)
    .join("\n");
}

/* ─────────── Partage du récapitulatif ─────────── */

function RecapActions({ text, subject, paper, onCopied }: { text: string; subject: string; paper: "58" | "80"; onCopied: () => void }) {
  const share = async () => {
    if (await nativeShare({ title: subject, text })) return;
    window.open(whatsappShareUrl(text), "_blank", "noopener,noreferrer");
  };
  const print = () =>
    printHtml(
      `<pre style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:${paper === "58" ? 11 : 12}px;white-space:pre-wrap;margin:0">${escapeHtml(text)}</pre>`,
      paper,
    );
  const tile = "flex h-14 flex-col items-center justify-center gap-1 rounded-xl border border-gray-200 text-[11px] font-semibold text-ink";
  return (
    <div className="space-y-2">
      <button onClick={share} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 text-sm font-semibold text-white hover:bg-sky-700">
        <Share2 className="h-4 w-4" /> Envoyer le récapitulatif
      </button>
      <div className="grid grid-cols-4 gap-2">
        <a href={whatsappShareUrl(text)} target="_blank" rel="noreferrer" className={tile}>
          <MessageCircle className="h-4 w-4 text-[#25D366]" /> WhatsApp
        </a>
        <a href={emailShareUrl(subject, text)} className={tile}>
          <Mail className="h-4 w-4" /> Email
        </a>
        <button
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              onCopied();
            } catch {
              /* presse-papiers indisponible */
            }
          }}
          className={tile}
        >
          <Copy className="h-4 w-4" /> Copier
        </button>
        <button onClick={print} className={tile}>
          <Printer className="h-4 w-4" /> Imprimer
        </button>
      </div>
    </div>
  );
}

/** Totaux d'une session : bandeau, détail par moyen de paiement, contrôle des espèces. */
function SessionSummary({ session, totals, top = [] }: { session: CashSession; totals: SessionTotals | null; top?: TopLine[] }) {
  const rows = methodRows(totals);
  const expected = session.expected_cash ?? expectedCash(session, totals);
  const gap = session.counted_cash !== null ? session.counted_cash - expected : null;
  return (
    <div className="space-y-3">
      <div className="rounded-2xl bg-sky-900 p-4 text-white">
        <p className="text-xs text-sky-300">Total encaissé</p>
        <p className="font-display text-3xl font-bold">{formatCurrency(Number(totals?.total ?? 0))}</p>
        <p className="mt-1 text-xs text-sky-200">
          {totals?.sales_count ?? 0} vente(s) · {totals?.items_count ?? 0} article(s)
          {totals?.cancelled_count ? ` · ${totals.cancelled_count} annulée(s)` : ""}
        </p>
      </div>
      {rows.length > 0 ? (
        <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100">
          {rows.map((r) => (
            <li key={r.method} className="flex items-center justify-between px-3 py-2.5 text-sm">
              <span className="text-ink">{r.method} <span className="text-gray-400">· {r.count}</span></span>
              <span className="font-semibold text-ink">{formatCurrency(r.amount)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl bg-gray-50 p-4 text-center text-sm text-gray-500">Aucune vente pendant cette session.</p>
      )}
      <dl className="space-y-1.5 rounded-xl bg-gray-50 p-3 text-sm">
        <div className="flex justify-between"><dt className="text-gray-500">Fond de caisse</dt><dd className="font-medium text-ink">{formatCurrency(session.opening_float)}</dd></div>
        <div className="flex justify-between"><dt className="text-gray-500">Espèces attendues</dt><dd className="font-semibold text-ink">{formatCurrency(expected)}</dd></div>
        {session.counted_cash !== null && (
          <div className="flex justify-between"><dt className="text-gray-500">Espèces comptées</dt><dd className="font-medium text-ink">{formatCurrency(session.counted_cash)}</dd></div>
        )}
        {gap !== null && (
          <div className="flex justify-between">
            <dt className="text-gray-500">Écart</dt>
            <dd className={`font-semibold ${gap === 0 ? "text-cash" : gap < 0 ? "text-red-600" : "text-amber-700"}`}>{gapLabel(gap)}</dd>
          </div>
        )}
      </dl>
      {session.note && <p className="rounded-xl border border-gray-100 p-3 text-sm text-gray-600">Note : {session.note}</p>}
      {top.length > 0 && (
        <div>
          <p className="mb-1.5 text-sm font-semibold text-ink">Meilleures ventes</p>
          <ul className="space-y-1 text-sm">
            {top.map((v) => (
              <li key={v.name} className="flex justify-between gap-3">
                <span className="min-w-0 truncate text-gray-600">{v.qty} × {v.name}</span>
                <span className="shrink-0 font-medium text-ink">{formatCurrency(v.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

const onlyDigits = (v: string) => v.replace(/\D/g, "").slice(0, 10);

/* ─────────── Ouvrir la caisse ─────────── */

export function OpenSessionSheet({
  storeName, suggested, onOpen, onClose,
}: { storeName: string; suggested?: number | null; onOpen: (float: number) => Promise<boolean>; onClose: () => void }) {
  const [value, setValue] = useState(suggested ? String(suggested) : "");
  const [busy, setBusy] = useState(false);
  const chips = Array.from(new Set([0, ...(suggested ? [suggested] : []), 5000, 10000, 25000])).slice(0, 5);
  const submit = async () => {
    setBusy(true);
    const ok = await onOpen(Number(value || 0));
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Sheet onClose={onClose} label="Ouvrir la caisse" title="Ouvrir la caisse">
      <form
        className="space-y-4 px-5 pb-5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <p className="text-sm text-gray-500">
          {storeName} · une nouvelle session commence maintenant. Indiquez la monnaie déjà présente dans le tiroir.
        </p>
        <label className="block">
          <span className="text-sm font-semibold text-ink">Fond de caisse</span>
          <div className="relative mt-1.5">
            <input
              inputMode="numeric"
              value={value ? Number(value).toLocaleString("fr-FR") : ""}
              onChange={(e) => setValue(onlyDigits(e.target.value))}
              placeholder="0"
              autoFocus
              className="h-14 w-full rounded-xl border border-gray-200 px-4 pr-12 font-display text-2xl font-bold text-ink focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100"
            />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-gray-400">F</span>
          </div>
        </label>
        <div className="flex flex-wrap gap-2">
          {chips.map((c) => (
            <button
              type="button"
              key={c}
              onClick={() => setValue(c ? String(c) : "")}
              className={`h-10 rounded-full px-4 text-sm font-medium ${Number(value || 0) === c ? "bg-sky-600 text-white" : "border border-gray-200 text-ink"}`}
            >
              {c ? formatCurrency(c) : "Aucun"}
            </button>
          ))}
        </div>
        {suggested ? <p className="text-xs text-gray-500">{formatCurrency(suggested)} : espèces comptées à la dernière fermeture.</p> : null}
        <button disabled={busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-wax text-sm font-bold text-ink hover:bg-wax-dark disabled:opacity-60">
          <Unlock className="h-4 w-4" /> {busy ? "Ouverture…" : "Ouvrir la caisse"}
        </button>
      </form>
    </Sheet>
  );
}

/* ─────────── Fermer la caisse ─────────── */

export function CloseSessionSheet({
  session, liveTotals, top, orgName, storeName, paper, canWrite, onValidate, onNewSession, onCopied, onClose,
}: {
  session: CashSession;
  liveTotals: SessionTotals;
  top: TopLine[];
  orgName: string;
  storeName: string;
  paper: "58" | "80";
  /** false : base pas encore à jour, récapitulatif seulement. */
  canWrite: boolean;
  onValidate: ((counted: number | null, note: string) => Promise<CashSession | null>) | null;
  onNewSession: () => void;
  onCopied: () => void;
  onClose: () => void;
}) {
  const [counted, setCounted] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [closed, setClosed] = useState<CashSession | null>(null);
  const expected = expectedCash(session, liveTotals);
  const gap = counted !== "" ? Number(counted) - expected : null;

  if (closed) {
    const text = sessionRecapText({ session: closed, orgName, storeName, top });
    return (
      <Sheet onClose={onClose} label="Caisse fermée" title="Caisse fermée">
        <div className="space-y-4 px-5 pb-5">
          <div className="flex items-start gap-3 rounded-2xl bg-cash/10 p-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-cash" />
            <p className="text-sm text-ink">
              Fermeture enregistrée à {hour(closed.closed_at ?? new Date().toISOString())}. Vous la retrouverez dans l&apos;historique des fermetures.
            </p>
          </div>
          <SessionSummary session={closed} totals={closed.totals} top={top} />
          <RecapActions text={text} subject={`Clôture de caisse ${storeName}`} paper={paper} onCopied={onCopied} />
          <button onClick={onNewSession} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-wax text-sm font-bold text-ink hover:bg-wax-dark">
            <Unlock className="h-4 w-4" /> Ouvrir une nouvelle session
          </button>
        </div>
      </Sheet>
    );
  }

  const preview: CashSession = { ...session, totals: liveTotals, counted_cash: counted !== "" ? Number(counted) : null, note: note.trim() || null };
  const validate = async () => {
    if (!onValidate) return;
    setBusy(true);
    const res = await onValidate(counted !== "" ? Number(counted) : null, note);
    setBusy(false);
    if (res) setClosed(res);
  };

  return (
    <Sheet onClose={onClose} label="Fermer la caisse" title={onValidate ? "Fermer la caisse" : "Point de caisse"}>
      <div className="space-y-4 px-5 pb-5">
        <p className="text-sm text-gray-500">
          {storeName} · ouverte {when(session.opened_at)}
          {session.opened_by_name ? ` par ${session.opened_by_name}` : ""}
        </p>
        <SessionSummary session={{ ...session, counted_cash: null }} totals={liveTotals} top={top} />

        {onValidate && canWrite ? (
          <>
            <label className="block">
              <span className="text-sm font-semibold text-ink">Espèces comptées dans le tiroir</span>
              <div className="relative mt-1.5">
                <input
                  inputMode="numeric"
                  value={counted ? Number(counted).toLocaleString("fr-FR") : ""}
                  onChange={(e) => setCounted(onlyDigits(e.target.value))}
                  placeholder={`Attendu : ${expected.toLocaleString("fr-FR")}`}
                  className="h-14 w-full rounded-xl border border-gray-200 px-4 pr-12 font-display text-xl font-bold text-ink focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-gray-400">F</span>
              </div>
            </label>
            {gap !== null && (
              <p className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${gap === 0 ? "bg-cash/10 text-cash" : gap < 0 ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}>
                {gap === 0 ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                {gapLabel(gap)}
              </p>
            )}
            <label className="block">
              <span className="text-sm font-semibold text-ink">Note (facultatif)</span>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, 500))}
                rows={2}
                placeholder="Ex. : 2 000 F sortis pour le transport"
                className="mt-1.5 w-full rounded-xl border border-gray-200 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100"
              />
            </label>
            <p className="text-xs text-gray-500">
              Une fois validée, la fermeture est enregistrée et ne se modifie plus : les ventes de cette session ne pourront plus être annulées.
            </p>
            <button onClick={validate} disabled={busy} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-ink text-sm font-bold text-white hover:bg-ink/90 disabled:opacity-60">
              <LockKeyhole className="h-4 w-4" /> {busy ? "Enregistrement…" : "Valider la fermeture de la caisse"}
            </button>
            <details className="text-sm">
              <summary className="cursor-pointer py-1 font-semibold text-sky-700">Envoyer un point de caisse sans fermer</summary>
              <div className="pt-3">
                <RecapActions text={sessionRecapText({ session: preview, orgName, storeName, top })} subject={`Point de caisse ${storeName}`} paper={paper} onCopied={onCopied} />
              </div>
            </details>
          </>
        ) : (
          <RecapActions text={sessionRecapText({ session: preview, orgName, storeName, top })} subject={`Point de caisse ${storeName}`} paper={paper} onCopied={onCopied} />
        )}
      </div>
    </Sheet>
  );
}

/* ─────────── Historique des fermetures ─────────── */

export function SessionHistorySheet({
  storeId, orgName, storeName, paper, onCopied, onClose,
}: { storeId: string; orgName: string; storeName: string; paper: "58" | "80"; onCopied: () => void; onClose: () => void }) {
  const [list, setList] = useState<CashSession[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<CashSession | null>(null);

  useEffect(() => {
    let alive = true;
    supabase.rpc("pos_session_history", { p_store: storeId, p_limit: 60 }).then(({ data, error: err }) => {
      if (!alive) return;
      if (err) setError(friendlyError(err.message));
      setList((data ?? []) as CashSession[]);
    });
    return () => {
      alive = false;
    };
  }, [storeId]);

  if (open) {
    return (
      <Sheet onClose={() => setOpen(null)} label="Fermeture de caisse" title={`Fermeture du ${new Date(open.closed_at!).toLocaleDateString("fr-FR")}`}>
        <div className="space-y-4 px-5 pb-5">
          <p className="text-sm text-gray-500">
            {hour(open.opened_at)} → {hour(open.closed_at!)}
            {open.closed_by_name ? ` · fermée par ${open.closed_by_name}` : ""}
          </p>
          <SessionSummary session={open} totals={open.totals} />
          <RecapActions text={sessionRecapText({ session: open, orgName, storeName })} subject={`Clôture de caisse ${storeName}`} paper={paper} onCopied={onCopied} />
          <button onClick={() => setOpen(null)} className="h-11 w-full rounded-xl text-sm font-semibold text-sky-700 hover:bg-sky-50">Retour à l&apos;historique</button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet onClose={onClose} label="Historique des fermetures" title="Fermetures de caisse">
      <div className="px-5 pb-5">
        <p className="mb-3 text-sm text-gray-500">{storeName}</p>
        {error && <p className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {list === null ? (
          <ul className="space-y-2">{[0, 1, 2].map((i) => <li key={i} className="skeleton h-16 rounded-xl" />)}</ul>
        ) : list.length === 0 ? (
          <p className="rounded-xl bg-gray-50 p-6 text-center text-sm text-gray-500">Aucune fermeture enregistrée pour cette boutique.</p>
        ) : (
          <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200">
            {list.map((s) => {
              const expected = s.expected_cash ?? expectedCash(s);
              const gap = s.counted_cash !== null ? s.counted_cash - expected : null;
              return (
                <li key={s.id}>
                  <button onClick={() => setOpen(s)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 active:bg-gray-100">
                    <History className="h-5 w-5 shrink-0 text-gray-400" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink">{formatCurrency(Number(s.totals?.total ?? 0))}</p>
                      <p className="truncate text-xs text-gray-500">
                        {when(s.closed_at!)} · {s.totals?.sales_count ?? 0} vente(s)
                        {gap !== null && gap !== 0 && <span className={gap < 0 ? " text-red-600" : " text-amber-700"}> · {gapLabel(gap)}</span>}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-gray-300" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Sheet>
  );
}
