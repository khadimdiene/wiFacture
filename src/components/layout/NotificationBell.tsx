"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowLeft, Bell, LifeBuoy, Megaphone, Settings2, ShieldAlert, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useOrg } from "@/lib/org-context";
import { useAdminPending, useSupportUnread } from "@/lib/support";
import { ActivityRow, PhoneAlertsSettings, useActivityAlerts } from "./PhoneAlerts";

interface Announcement {
  id: string;
  title: string;
  body: string;
  link: string | null;
  created_at: string;
  is_read: boolean;
}

const fmt = (d: string) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });

/**
 * Cloche : activité de l'entreprise (ventes, factures, caisse, stock) pour le propriétaire et les
 * administrateurs, nouveautés publiées par WURE, réponses du support et (super admin) demandes à traiter.
 */
export function NotificationBell() {
  const { isSuperAdmin, isAdmin, org, currency } = useOrg();
  const activity = useActivityAlerts(org?.id, isAdmin);
  const [view, setView] = useState<"list" | "settings">("list");
  const supportUnread = useSupportUnread();
  const pending = useAdminPending(isSuperAdmin);
  const [items, setItems] = useState<Announcement[]>([]);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("my_announcements");
    if (!error) setItems((data ?? []) as Announcement[]);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const t = setInterval(load, 5 * 60_000);
    return () => clearInterval(t);
  }, [load]);

  const unreadNews = items.filter((a) => !a.is_read).length;
  const total = unreadNews + supportUnread + pending + activity.unread;

  const openPanel = async () => {
    setOpen(true);
    setView("list");
    activity.markSeen();
    if (unreadNews > 0) {
      await supabase.rpc("mark_announcements_read");
      // Les points restent visibles pendant la lecture ; ils disparaissent à la prochaine ouverture.
      setTimeout(() => setItems((list) => list.map((a) => ({ ...a, is_read: true }))), 4000);
    }
  };

  return (
    <>
      <button
        onClick={openPanel}
        className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink hover:bg-gray-100"
        aria-label={total ? `Notifications : ${total} nouvelle(s)` : "Notifications"}
      >
        <Bell className="h-5 w-5" />
        {total > 0 && (
          <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-wax px-1 text-[10px] font-bold text-ink ring-2 ring-white">
            {total > 9 ? "9+" : total}
          </span>
        )}
      </button>

      {open &&
        createPortal(
        <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="Notifications">
          <div className="fade-in absolute inset-0 bg-ink/40" onClick={() => setOpen(false)} />
          <div className="sheet-up absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col overflow-hidden rounded-t-3xl bg-white pb-[env(safe-area-inset-bottom)] sm:inset-x-auto sm:bottom-auto sm:right-6 sm:top-16 sm:w-[24rem] sm:rounded-2xl sm:shadow-2xl">
            <div className="flex shrink-0 items-center justify-between px-5 pb-2 pt-4">
              {view === "settings" ? (
                <button onClick={() => setView("list")} className="flex items-center gap-2 font-display text-lg font-bold text-ink">
                  <ArrowLeft className="h-5 w-5" /> Réglages
                </button>
              ) : (
                <h2 className="font-display text-lg font-bold text-ink">Notifications</h2>
              )}
              <div className="flex items-center gap-2">
                {isAdmin && view === "list" && (
                  <button
                    onClick={() => setView("settings")}
                    className="flex items-center gap-1.5 rounded-full bg-sky-50 px-3 py-2 text-sm font-semibold text-sky-800"
                  >
                    <Settings2 className="h-4 w-4" /> Sur mon téléphone
                  </button>
                )}
                <button onClick={() => setOpen(false)} className="rounded-full bg-gray-100 p-2" aria-label="Fermer">
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            {view === "settings" ? (
              <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
                <PhoneAlertsSettings />
              </div>
            ) : (
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 pb-5">
              {pending > 0 && (
                <Link href="/admin?vue=support" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-2xl bg-wax-light p-3">
                  <ShieldAlert className="h-5 w-5 shrink-0 text-amber-800" />
                  <span className="text-sm font-semibold text-amber-950">{pending} demande(s) de support à traiter</span>
                </Link>
              )}
              {supportUnread > 0 && (
                <Link href="/support" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-2xl bg-sky-50 p-3">
                  <LifeBuoy className="h-5 w-5 shrink-0 text-sky-700" />
                  <span className="text-sm font-semibold text-sky-900">
                    {supportUnread > 1 ? `${supportUnread} nouvelles réponses` : "Nouvelle réponse"} de l&apos;équipe WURE
                  </span>
                </Link>
              )}
              {activity.items.length > 0 && (
                <>
                  <h3 className="pt-1 text-sm font-semibold text-gray-500">Activité</h3>
                  {activity.items.map((a) => (
                    <ActivityRow
                      key={a.id}
                      alert={a}
                      currency={currency}
                      unread={new Date(a.created_at).getTime() > activity.seen}
                      onOpen={() => setOpen(false)}
                    />
                  ))}
                  {items.length > 0 && <h3 className="pt-3 text-sm font-semibold text-gray-500">Nouveautés WURE</h3>}
                </>
              )}
              {items.length === 0 && pending === 0 && supportUnread === 0 && activity.items.length === 0 && (
                <p className="py-8 text-center text-sm text-gray-500">Aucune notification pour l&apos;instant.</p>
              )}
              {items.map((a) => (
                <article key={a.id} className={`rounded-2xl border p-3.5 ${a.is_read ? "border-gray-100" : "border-sky-200 bg-sky-50/50"}`}>
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-500">
                    <Megaphone className="h-3.5 w-3.5" /> Nouveauté · {fmt(a.created_at)}
                    {!a.is_read && <span className="h-2 w-2 rounded-full bg-wax" aria-label="Non lue" />}
                  </p>
                  <h3 className="mt-1 font-semibold text-ink">{a.title}</h3>
                  <p className="mt-0.5 whitespace-pre-wrap text-sm text-gray-600">{a.body}</p>
                  {a.link && (
                    a.link.startsWith("/") ? (
                      <Link href={a.link} onClick={() => setOpen(false)} className="mt-2 inline-block text-sm font-semibold text-sky-700 underline">
                        Voir
                      </Link>
                    ) : (
                      <a href={a.link} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-semibold text-sky-700 underline">
                        En savoir plus
                      </a>
                    )
                  )}
                </article>
              ))}
            </div>
            )}
          </div>
        </div>,
          // Rendu au niveau de la page : le flou de la barre du haut piégerait la fenêtre.
          document.body,
        )}
    </>
  );
}
