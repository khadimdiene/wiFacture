"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeSwitchRow } from "./ThemeToggle";
import { LayoutDashboard, MonitorSmartphone, Box, FileText, LayoutGrid, Lock, X, LogOut, ShieldAlert, Headset } from "lucide-react";
import { signOutWithNotice, useOrg } from "@/lib/org-context";
import { whatsappLink } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { NAV_SECTIONS, isActive, navLabel, sectionLabel } from "./nav";
import { useT } from "@/lib/i18n";
import { LanguageSwitch } from "@/components/ui/LanguageSwitch";
import { OrgSwitcher } from "./Topbar";
import { PlanBadge } from "./PlanBadge";
import { useSupportUnread, useAdminPending } from "@/lib/support";
import { ModuleIcon, type ModuleArt } from "./ModuleIcon";

const TABS = [
  { name: "Accueil", href: "/dashboard", icon: LayoutDashboard, art: "accueil" as ModuleArt, module: "dashboard" as const },
  { name: "Stock", href: "/inventory", icon: Box, art: "stock" as ModuleArt, module: "inventory" as const },
  { name: "Caisse", href: "/pos", icon: MonitorSmartphone, art: "caisse" as ModuleArt, module: "pos" as const, primary: true },
  { name: "Factures", href: "/invoices", icon: FileText, art: "factures" as ModuleArt, module: "invoices" as const },
];

/** Barre d'onglets en bas de l'écran + menu « Tout » en grille (téléphone uniquement). */
export function MobileNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const { roleAllows, hasModule, isSuperAdmin, email, org } = useOrg();
  const unread = useSupportUnread();
  const pending = useAdminPending(isSuperAdmin);
  const { t } = useT();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  const tabs = TABS.filter((t) => roleAllows(t.module));

  return (
    <>
      <nav
        className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white md:hidden"
        aria-label={t("nav.main")}
      >
        <ul className="flex h-16 items-stretch">
          {tabs.map((tab) => {
            const active = isActive(pathname, tab.href);
            if (tab.primary) {
              return (
                <li key={tab.href} className="flex flex-1 items-center justify-center">
                  <Link
                    href={tab.href}
                    className={cn(
                      "-mt-6 flex h-14 w-14 flex-col items-center justify-center rounded-2xl shadow-lg ring-4 ring-white transition-transform active:scale-95",
                      active ? "bg-sky-600 text-white" : "bg-wax text-ink",
                    )}
                    aria-current={active ? "page" : undefined}
                  >
                    <tab.icon className="h-6 w-6" />
                    <span className="sr-only">{navLabel(t, tab)}</span>
                  </Link>
                </li>
              );
            }
            return (
              <li key={tab.href} className="flex flex-1">
                <Link
                  href={tab.href}
                  className={cn(
                    "flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium",
                    active ? "font-semibold text-sky-700" : "text-gray-500",
                  )}
                  aria-current={active ? "page" : undefined}
                >
                  <span className={cn("flex h-7 w-9 items-center justify-center rounded-full", active && "bg-sky-100")}>
                    <ModuleIcon art={tab.art} icon={tab.icon} className="h-[22px] w-[22px]" />
                  </span>
                  {navLabel(t, tab)}
                </Link>
              </li>
            );
          })}
          <li className="flex flex-1">
            <button
              onClick={() => setOpen(true)}
              className={cn("flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", open ? "text-sky-700" : "text-gray-500")}
              aria-expanded={open}
            >
              <span className={cn("relative flex h-7 w-9 items-center justify-center rounded-full", open && "bg-sky-100")}>
                <ModuleIcon art="plus-d-outils" icon={LayoutGrid} className="h-[22px] w-[22px]" />
                {(unread > 0 || pending > 0) && (
                  <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-wax ring-2 ring-white" aria-label={pending > 0 ? t("nav.supportPending") : t("nav.supportReply")} />
                )}
              </span>
              {t("nav.all")}
            </button>
          </li>
        </ul>
      </nav>

      {open && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label={t("nav.allModules")}>
          <div className="absolute inset-0 bg-ink/50" onClick={() => setOpen(false)} />
          <div className="pb-safe absolute inset-x-0 bottom-0 max-h-[88vh] overflow-y-auto rounded-t-3xl bg-white">
            <div className="sticky top-0 flex items-center justify-between bg-white px-5 pb-2 pt-4">
              <div className="min-w-0">
                <p className="truncate font-display text-lg font-bold text-ink">{org?.name}</p>
                <p className="truncate text-xs text-gray-500">{email}</p>
              </div>
              <button onClick={() => setOpen(false)} className="rounded-full bg-gray-100 p-2 text-gray-600" aria-label={t("common.close")}>
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
              <PlanBadge />
              <OrgSwitcher />
            </div>

            {NAV_SECTIONS.map((section) => {
              const items = section.items.filter((i) => !i.module || roleAllows(i.module));
              if (!items.length) return null;
              return (
                <section key={section.title} className="px-5 py-3">
                  <h2 className="mb-2 text-sm font-semibold text-gray-500">{sectionLabel(t, section)}</h2>
                  <div className="grid grid-cols-3 gap-2.5">
                    {items.map((item) => {
                      const locked = !!item.module && !hasModule(item.module);
                      const active = isActive(pathname, item.href);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          className={cn(
                            "relative flex min-h-[5.75rem] flex-col items-center justify-center gap-2 rounded-2xl border p-2 text-center text-xs font-medium leading-tight active:scale-95 transition-transform",
                            active ? "border-sky-500 bg-sky-50 text-sky-800" : "border-gray-200 bg-white text-ink",
                          )}
                        >
                          <span className="flex h-10 w-10 items-center justify-center">
                            <ModuleIcon art={item.art} icon={item.icon} className={item.art ? "h-10 w-10" : "h-7 w-7"} />
                          </span>
                          {navLabel(t, item)}
                          {locked && <Lock className="absolute right-2 top-2 h-3.5 w-3.5 text-gray-400" aria-label={t("common.notInPlan")} />}
                          {item.href === "/support" && unread > 0 && (
                            <span className="absolute right-2 top-2 rounded-full bg-wax px-1.5 text-[11px] font-bold text-ink">{unread}</span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </section>
              );
            })}

            <div className="grid grid-cols-2 gap-2.5 px-5 pb-6 pt-2">
              <ThemeSwitchRow className="col-span-2" />
              <div className="col-span-2 flex justify-center">
                <LanguageSwitch />
              </div>
              {isSuperAdmin && (
                <Link href={pending > 0 ? "/admin?vue=support" : "/admin"} className="col-span-2 flex items-center justify-center gap-2 rounded-xl bg-sky-900 py-3 text-sm font-semibold text-white">
                  <ModuleIcon art="administration" icon={ShieldAlert} className="h-5 w-5" /> {t("nav.adminLong")}
                  {pending > 0 && <span className="rounded-full bg-wax px-2 text-xs font-bold text-ink">{t("nav.adminPending", { n: pending })}</span>}
                </Link>
              )}
              <a
                href={whatsappLink(t("common.helpMessage"))}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-2 rounded-xl border border-gray-200 py-3 text-sm font-medium text-ink"
              >
                <Headset className="h-4 w-4" /> {t("common.helpWhatsapp")}
              </a>
              <button
                onClick={() => signOutWithNotice()}
                className="flex items-center justify-center gap-2 rounded-xl border border-gray-200 py-3 text-sm font-medium text-red-600"
              >
                <LogOut className="h-4 w-4" /> {t("common.signOut")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
