"use client";

import { createElement, type CSSProperties } from "react";
import Link from "next/link";
import { Headset, Lock, LogOut, ShieldCheck, type LucideIcon } from "lucide-react";
import { signOutWithNotice, useOrg } from "@/lib/org-context";
import { whatsappLink } from "@/lib/plans";
import { useAdminPending, useSupportUnread } from "@/lib/support";
import { Wordmark } from "@/components/ui/Logo";
import { ModuleIcon } from "@/components/layout/ModuleIcon";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { StoreSwitcher } from "@/components/layout/Topbar";
import { NAV_SECTIONS, navLabel, type NavItem } from "@/components/layout/nav";
import { LanguageSwitch } from "@/components/ui/LanguageSwitch";
import { TrialClaim } from "@/components/billing/TrialClaim";
import { useT } from "@/lib/i18n";

// Les modules sans dessin de la planche prennent un carré aux couleurs WURE.
const TINTS: Record<string, string> = {
  "/quotes": "bg-sky-100 text-sky-700",
  "/orders": "bg-wax-light text-wax-dark",
  "/purchases": "bg-teal-50 text-teal-600",
  "/cessions": "bg-pink-50 text-pink-600",
  "/logistics": "bg-wax-light text-wax-dark",
  "/manufacturing": "bg-teal-50 text-teal-600",
  "/accounting": "bg-sky-100 text-sky-700",
};

/**
 * Menu d'accueil : la première page après la connexion.
 * Chaque personne voit les modules que son rôle lui ouvre ; un module hors forfait porte un cadenas.
 */
export default function MenuPage() {
  const { org, fullName, hasModule, roleAllows, isSuperAdmin } = useOrg();
  const unread = useSupportUnread();
  const pending = useAdminPending(isSuperAdmin);
  const firstName = fullName.trim().split(/\s+/)[0];
  const { t } = useT();

  const tiles: (NavItem & { label: string; badge?: number })[] = NAV_SECTIONS.flatMap((s) => s.items)
    .filter((i) => !i.module || roleAllows(i.module))
    .map((i) => ({
      ...i,
      label: i.href === "/dashboard" ? t("nav.dashboardTitle") : navLabel(t, i),
      badge: i.href === "/support" && unread > 0 ? unread : undefined,
    }));

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-[var(--background)]">
      {/* Halo aux couleurs du logo, derrière l'en-tête */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(60%_100%_at_50%_0%,rgba(106,0,224,0.14),transparent_70%),radial-gradient(40%_80%_at_80%_0%,rgba(255,138,0,0.12),transparent_70%)]"
      />

      <header className="relative grid grid-cols-[1fr_auto_1fr] items-center px-4 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
        <div className="justify-self-start">
          <StoreSwitcher compact />
        </div>
        <Link href="/menu" aria-label={t("menu.home")} className="flex flex-col items-center py-2">
          <Wordmark className="h-9 text-ink sm:h-10" />
          <span className="mt-0.5 text-[11px] font-medium tracking-wide text-sky-700">{t("brand.tagline")}</span>
        </Link>
        <div className="justify-self-end">
          <NotificationBell />
        </div>
      </header>

      <main className="relative mx-auto w-full max-w-4xl flex-1 px-4 pb-10 pt-6 sm:px-6 sm:pt-10">
        <div className="text-center">
          {org?.name && (
            <p className="inline-flex max-w-full items-center rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-800 ring-1 ring-sky-100">
              <span className="truncate">{org.name}</span>
            </p>
          )}
          <h1 className="mt-3 font-display text-2xl font-bold text-ink sm:text-3xl">
            {t("menu.hello", { name: firstName ? ` ${firstName}` : "" })}
          </h1>
          <p className="mt-1.5 text-sm text-gray-500">
            {t("menu.subtitle")}
          </p>
        </div>

        <TrialClaim />

        <nav aria-label={t("menu.modules")} className="mt-8">
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 sm:gap-4 lg:grid-cols-5">
            {tiles.map((tile, n) => {
              const locked = !!tile.module && !hasModule(tile.module);
              return (
                <li key={tile.href} className="tile-in" style={{ "--i": n } as CSSProperties}>
                  <Link
                    href={tile.href}
                    className="group relative flex aspect-square flex-col items-center justify-center gap-2.5 rounded-3xl border border-sky-100 bg-white p-2 text-center shadow-[0_1px_0_rgba(26,11,46,0.04)] transition hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-[0_10px_24px_-12px_rgba(90,0,201,0.45)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sky-200 active:scale-95"
                  >
                    <TileIcon item={tile} />
                    <span className={`text-[13px] font-semibold leading-tight sm:text-sm ${locked ? "text-gray-500" : "text-ink"}`}>{tile.label}</span>
                    {locked && (
                      <span className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-gray-100" title={t("common.notInPlan")}>
                        <Lock className="h-3.5 w-3.5 text-gray-500" aria-label={t("common.notInPlan")} />
                      </span>
                    )}
                    {tile.badge && (
                      <span className="absolute right-2.5 top-2.5 rounded-full bg-wax px-2 text-xs font-bold text-ink">{tile.badge}</span>
                    )}
                  </Link>
                </li>
              );
            })}
            {isSuperAdmin && (
              <li className="tile-in" style={{ "--i": tiles.length } as CSSProperties}>
                <Link
                  href={pending > 0 ? "/admin?vue=support" : "/admin"}
                  className="relative flex aspect-square flex-col items-center justify-center gap-2.5 rounded-3xl border border-sky-800 bg-sky-900 p-2 text-center text-white transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sky-300 active:scale-95"
                >
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white sm:h-16 sm:w-16">
                    <ModuleIcon art="administration" icon={ShieldCheck} className="h-10 w-10 sm:h-11 sm:w-11" />
                  </span>
                  <span className="text-[13px] font-semibold leading-tight sm:text-sm">{t("nav.admin")}</span>
                  {pending > 0 && <span className="absolute right-2.5 top-2.5 rounded-full bg-wax px-2 text-xs font-bold text-ink">{pending}</span>}
                </Link>
              </li>
            )}
          </ul>
        </nav>
      </main>

      <footer className="relative flex flex-wrap items-center justify-center gap-2 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-sm">
        <a
          href={whatsappLink(t("common.helpMessage"))}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 font-medium text-gray-600 hover:bg-white hover:text-ink"
        >
          <Headset className="h-4 w-4" /> {t("common.helpWhatsapp")}
        </a>
        <button
          onClick={() => signOutWithNotice()}
          className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 font-medium text-red-600 hover:bg-white"
        >
          <LogOut className="h-4 w-4" /> {t("common.signOut")}
        </button>
        <LanguageSwitch />
      </footer>
    </div>
  );
}

function TileIcon({ item }: { item: NavItem }) {
  if (item.art) {
    return <ModuleIcon art={item.art} icon={item.icon} className="h-14 w-14 transition-transform group-hover:scale-105 sm:h-16 sm:w-16" />;
  }
  const tint = TINTS[item.href] ?? "bg-sky-100 text-sky-700";
  return (
    <span className={`flex h-14 w-14 items-center justify-center rounded-2xl transition-transform group-hover:scale-105 sm:h-16 sm:w-16 ${tint}`}>
      {createElement(item.icon as LucideIcon, { className: "h-7 w-7 sm:h-8 sm:w-8", strokeWidth: 2.25, "aria-hidden": true })}
    </span>
  );
}
