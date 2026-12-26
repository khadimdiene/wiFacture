"use client";

import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { Store as StoreIcon, Building2, ChevronDown, ArrowLeft } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { useOrg, ALL_STORES } from "@/lib/org-context";
import { titleForPath } from "./nav";
import { PlanBadge } from "./PlanBadge";
import { NotificationBell } from "./NotificationBell";
import { ThemeToggle } from "./ThemeToggle";
import { LanguageSwitch } from "@/components/ui/LanguageSwitch";
import { useT } from "@/lib/i18n";

/** Sélecteur de boutique : visible dès qu'il y a plus d'une boutique. */
export function StoreSwitcher({ compact = false }: { compact?: boolean }) {
  const { stores, currentStore, allStores, canViewAllStores, setCurrentStoreId } = useOrg();
  const { t } = useT();
  if (stores.length <= 1) return null;
  return (
    <label className="relative inline-flex min-w-0 items-center">
      <span className="sr-only">{t("common.activeStore")}</span>
      <StoreIcon className="pointer-events-none absolute left-2.5 h-4 w-4 text-sky-600" />
      <select
        value={allStores ? ALL_STORES : currentStore?.id ?? ""}
        onChange={(e) => setCurrentStoreId(e.target.value)}
        className={`h-9 appearance-none truncate rounded-lg border border-gray-200 bg-white pl-8 pr-7 text-sm font-medium text-ink focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200 ${compact ? "max-w-[9.5rem]" : "max-w-[14rem]"}`}
      >
        {canViewAllStores && <option value={ALL_STORES}>Toutes les boutiques</option>}
        {stores.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 h-4 w-4 text-gray-400" />
    </label>
  );
}

/** Sélecteur d'entreprise : pour les utilisateurs membres de plusieurs espaces. */
export function OrgSwitcher() {
  const { org, organizations, switchOrganization } = useOrg();
  const { t } = useT();
  if (organizations.length <= 1 || !org) return null;
  return (
    <label className="relative inline-flex items-center">
      <span className="sr-only">{t("common.activeOrg")}</span>
      <Building2 className="pointer-events-none absolute left-2.5 h-4 w-4 text-sky-600" />
      <select
        value={org.id}
        onChange={(e) => switchOrganization(e.target.value)}
        className="h-9 max-w-[14rem] appearance-none truncate rounded-lg border border-gray-200 bg-white pl-8 pr-7 text-sm font-medium focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200"
      >
        {organizations.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 h-4 w-4 text-gray-400" />
    </label>
  );
}

/** Retour : indispensable dans l'application installée, qui n'a pas de bouton « précédent ». */
function BackButton() {
  const router = useRouter();
  const { t } = useT();
  const back = () => {
    if (window.history.length > 1) router.back();
    else router.push("/menu");
  };
  return (
    <button
      onClick={back}
      className="-ml-1.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink hover:bg-gray-100 active:bg-gray-200"
      aria-label={t("common.back")}
      title={t("common.back")}
    >
      <ArrowLeft className="h-5 w-5" />
    </button>
  );
}

/** Retour au menu d'accueil (les modules en icônes). */
function MenuButton() {
  const { t } = useT();
  return (
    <Link
      href="/menu"
      className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-2 text-sm font-semibold text-ink hover:bg-gray-100"
      aria-label={t("nav.modulesMenu")}
      title={t("nav.modulesMenu")}
    >
      <Logo className="h-6 w-6" />
      <span className="hidden lg:inline">{t("nav.menu")}</span>
    </Link>
  );
}

export function Topbar() {
  const pathname = usePathname();
  const showBack = pathname !== "/dashboard";
  const { org } = useOrg();
  const { t } = useT();
  const title = titleForPath(pathname, t);

  return (
    <header className="sticky top-0 z-30 border-b border-gray-200 bg-white/95 backdrop-blur">
      {/* Téléphone */}
      <div className="flex h-14 items-center gap-2 px-4 md:hidden">
        {showBack && <BackButton />}
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-[17px] font-bold leading-tight text-ink">{title}</p>
          <p className="truncate text-xs text-gray-500">{org?.name}</p>
        </div>
        <StoreSwitcher compact />
        <MenuButton />
        <NotificationBell />
      </div>

      {/* Ordinateur */}
      <div className="hidden h-16 items-center gap-4 px-6 md:flex lg:px-8">
        {showBack && <BackButton />}
        <h1 className="font-display text-xl font-bold text-ink">{title}</h1>
        <div className="ml-auto flex items-center gap-3">
          <OrgSwitcher />
          <StoreSwitcher />
          <PlanBadge />
          <LanguageSwitch className="hidden lg:inline-flex" />
          <ThemeToggle />
          <MenuButton />
          <NotificationBell />
        </div>
      </div>
    </header>
  );
}
