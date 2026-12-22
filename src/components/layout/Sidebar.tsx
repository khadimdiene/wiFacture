"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock, LogOut, ShieldAlert, Headset, ChevronDown } from "lucide-react";
import { ModuleIcon } from "./ModuleIcon";
import { signOutWithNotice, useOrg } from "@/lib/org-context";
import { whatsappLink } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { NAV_SECTIONS, isActive, navLabel, sectionLabel, type NavItem } from "./nav";
import { useT } from "@/lib/i18n";
import { LanguageSwitch } from "@/components/ui/LanguageSwitch";
import { PlanBadge } from "./PlanBadge";
import { Wordmark } from "@/components/ui/Logo";
import { useSupportUnread, useAdminPending } from "@/lib/support";

export function Sidebar() {
  const pathname = usePathname();
  const { org, email, fullName, hasModule, roleAllows, isSuperAdmin } = useOrg();
  const [moreOpen, setMoreOpen] = useState(false);
  const unread = useSupportUnread();
  const pending = useAdminPending(isSuperAdmin);
  const { t } = useT();

  return (
    <div className="flex h-full w-full flex-col border-r border-gray-200 bg-white">
      <div className="flex h-16 shrink-0 flex-col justify-center px-5">
        <Link href="/menu" aria-label={t("nav.modulesMenu")} className="w-fit">
          <Wordmark className="h-7 text-ink" />
        </Link>
        <p className="mt-0.5 truncate pl-1 text-xs text-gray-500">{org?.name}</p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4 hide-scrollbar" aria-label={t("nav.main")}>
        {NAV_SECTIONS.map((section) => {
          const items = section.items.filter((i) => !i.module || roleAllows(i.module));
          if (items.length === 0) return null;
          const hasActive = items.some((i) => isActive(pathname, i.href));
          const open = !section.collapsible || moreOpen || hasActive;
          return (
            <div key={section.title} className="mt-4">
              {section.collapsible ? (
                <button
                  onClick={() => setMoreOpen((v) => !v)}
                  aria-expanded={open}
                  className="mb-1 flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-xs font-semibold text-gray-400 hover:text-gray-600"
                >
                  {sectionLabel(t, section)}
                  <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
                </button>
              ) : (
                <p className="mb-1 px-3 text-xs font-semibold text-gray-400">{sectionLabel(t, section)}</p>
              )}
              {open && (
                <ul className="space-y-0.5">
                  {items.map((item) => (
                    <NavLink
                      key={item.href}
                      item={item}
                      active={isActive(pathname, item.href)}
                      locked={!!item.module && !hasModule(item.module)}
                      badge={item.href === "/support" ? unread : 0}
                    />
                  ))}
                </ul>
              )}
            </div>
          );
        })}

        {isSuperAdmin && (
          <div className="mt-4">
            <p className="mb-1 px-3 text-xs font-semibold text-gray-400">{t("nav.section.platform")}</p>
            <Link
              href={pending > 0 ? "/admin?vue=support" : "/admin"}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                isActive(pathname, "/admin") ? "bg-sky-50 font-semibold text-sky-800 ring-1 ring-sky-200" : "text-gray-700 hover:bg-gray-50",
              )}
            >
              <ModuleIcon art="administration" icon={ShieldAlert} className="h-5 w-5" />
              <span className="flex-1">{t("nav.admin")}</span>
              {pending > 0 && (
                <span className="rounded-full bg-wax px-1.5 text-[11px] font-bold text-ink" aria-label={`${pending} demande(s) de support à traiter`}>
                  {pending}
                </span>
              )}
            </Link>
          </div>
        )}
      </nav>

      <div className="border-t border-gray-100 p-3">
        <LanguageSwitch className="mb-2 ml-2" tone="plain" />
        <div className="mb-2 flex items-center justify-between px-2">
          <PlanBadge />
          <a
            href={whatsappLink(t("common.helpMessage"))}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-500 hover:text-sky-700"
          >
            <Headset className="h-3.5 w-3.5" /> {t("common.help")}
          </a>
        </div>
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sm font-bold text-sky-700">
            {(fullName || email || "U").charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink">{fullName || t("common.myAccount")}</p>
            <p className="truncate text-xs text-gray-500">{email}</p>
          </div>
          <button
            onClick={() => signOutWithNotice()}
            className="rounded-md p-2 text-gray-400 hover:bg-gray-50 hover:text-ink"
            title={t("common.signOutLong")}
            aria-label={t("common.signOutLong")}
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function NavLink({ item, active, locked, badge = 0 }: { item: NavItem; active: boolean; locked: boolean; badge?: number }) {
  const { t } = useT();
  return (
    <li>
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300",
          active ? "bg-sky-50 font-semibold text-sky-800 ring-1 ring-sky-200" : "font-medium text-gray-700 hover:bg-gray-50 hover:text-ink",
        )}
      >
        <ModuleIcon art={item.art} icon={item.icon} className="h-5 w-5" lineClassName={active ? "text-sky-700" : "text-sky-600"} />
        <span className="flex-1 truncate">{navLabel(t, item)}</span>
        {badge > 0 && (
          <span className="rounded-full bg-wax px-1.5 text-[11px] font-bold text-ink" aria-label={`${badge} nouvelle(s) réponse(s)`}>
            {badge}
          </span>
        )}
        {locked && <Lock className="h-3.5 w-3.5 text-gray-300" aria-label={t("common.notInPlan")} />}
      </Link>
    </li>
  );
}
