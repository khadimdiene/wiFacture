"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertTriangle, Lock, Clock } from "lucide-react";
import { OrgProvider, useOrg } from "@/lib/org-context";
import { MODULE_MIN_PLAN, moduleForPath, planByCode, whatsappLink } from "@/lib/plans";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { MobileNav } from "./MobileNav";
import { TableCards } from "./TableCards";
import { ToastProvider } from "@/components/ui/Toast";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { InstallAppBanner } from "@/components/pwa/InstallApp";
import { TrialEndedModal } from "@/components/billing/TrialEndedModal";
import { UpdateNotifier } from "./UpdateNotifier";
import { useAppTheme } from "@/lib/theme";
import { Logo } from "@/components/ui/Logo";

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <OrgProvider>
      <ToastProvider>
        <ShellInner>{children}</ShellInner>
      </ToastProvider>
    </OrgProvider>
  );
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const { loading, error } = useOrg();
  const pathname = usePathname();
  useAppTheme();

  if (loading && pathname === "/menu") {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--background)]">
        <Logo className="h-12 w-12 animate-pulse" />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--background)] md:pl-64">
        <div className="fixed inset-y-0 left-0 hidden w-64 border-r border-gray-200 bg-white md:block" />
        <div className="h-14 border-b border-gray-200 bg-white md:h-16" />
        <div className="mx-auto max-w-7xl px-4 pt-5 sm:px-6 md:pt-8 lg:px-8">
          <PageSkeleton />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-red-200 bg-white p-6 text-center">
          <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-red-500" />
          <p className="font-display text-lg font-bold text-ink">Impossible d'ouvrir votre espace</p>
          <p className="mt-2 text-sm text-gray-600">{error}</p>
          <button onClick={() => location.reload()} className="mt-5 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white">
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  // Menu d'accueil façon lanceur : plein écran, sans barre latérale ni onglets.
  if (pathname === "/menu") {
    return (
      <>
        {children}
        <TrialEndedModal />
        <UpdateNotifier />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--background)]">
      <TableCards />
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 md:block">
        <Sidebar />
      </aside>
      <div className="flex min-h-screen flex-col md:pl-64">
        <Topbar />
        <PlanBanner />
        <InstallAppBanner />
        <main className="flex-1">
          <div className="mx-auto w-full max-w-7xl px-4 pb-28 pt-5 sm:px-6 md:pb-10 md:pt-8 lg:px-8">
            <ModuleGate>{children}</ModuleGate>
          </div>
        </main>
      </div>
      <MobileNav />
      <TrialEndedModal />
      <UpdateNotifier />
    </div>
  );
}

/** Bandeau : essai en cours, forfait expiré, espace suspendu. */
function PlanBanner() {
  const { org, plan } = useOrg();
  if (!org || !plan) return null;

  if (org.status === "suspendu") {
    return (
      <Banner tone="red" icon={<AlertTriangle className="h-4 w-4 shrink-0" />}>
        Votre espace est suspendu : vous pouvez consulter vos données mais plus les modifier.{" "}
        <a className="font-semibold underline" href={whatsappLink(`Bonjour, mon espace « ${org.name} » est suspendu. Je souhaite le réactiver.`)} target="_blank" rel="noreferrer">
          Nous contacter
        </a>
      </Banner>
    );
  }

  const expires = org.plan_expires_at ? new Date(org.plan_expires_at) : null;
  const daysLeft = expires ? Math.ceil((expires.getTime() - Date.now()) / 86_400_000) : null;
  const expired = org.plan !== "gratuit" && org.effective_plan === "gratuit";

  if (expired) {
    return (
      <Banner tone="amber" icon={<Clock className="h-4 w-4 shrink-0" />}>
        {org.is_trial ? "Votre essai gratuit est terminé" : `Votre forfait ${planByCode(org.plan).name} a expiré`} : vous êtes passé au forfait Gratuit.{" "}
        <Link href="/settings?tab=billing" className="font-semibold underline">Choisir un forfait</Link>
      </Banner>
    );
  }

  if (daysLeft !== null && daysLeft <= 7) {
    return (
      <Banner tone={org.is_trial ? "indigo" : "amber"} icon={<Clock className="h-4 w-4 shrink-0" />}>
        {org.is_trial
          ? `Essai gratuit du forfait ${plan.name} : il reste ${daysLeft} jour${daysLeft > 1 ? "s" : ""}.`
          : `Votre forfait ${plan.name} expire dans ${daysLeft} jour${daysLeft > 1 ? "s" : ""}.`}{" "}
        <Link href="/settings?tab=billing" className="font-semibold underline">
          {org.is_trial ? "Garder toutes les fonctions" : "Renouveler"}
        </Link>
      </Banner>
    );
  }
  return null;
}

function Banner({ tone, icon, children }: { tone: "red" | "amber" | "indigo"; icon: React.ReactNode; children: React.ReactNode }) {
  const styles = {
    red: "bg-red-50 text-red-800 border-red-200",
    amber: "bg-wax-light text-amber-900 border-amber-200",
    indigo: "bg-sky-50 text-sky-900 border-sky-100",
  }[tone];
  return (
    <div className={`border-b px-4 py-2.5 text-sm sm:px-6 lg:px-8 ${styles}`}>
      <p className="mx-auto flex max-w-7xl items-start gap-2">
        <span className="mt-0.5">{icon}</span>
        <span>{children}</span>
      </p>
    </div>
  );
}

/** Bloque l'accès aux modules non inclus dans le forfait ou non autorisés pour le rôle. */
function ModuleGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { hasModule, roleAllows, isSuperAdmin } = useOrg();

  if (pathname.startsWith("/admin")) {
    return isSuperAdmin ? <>{children}</> : <Denied text="Cette page est réservée à l'administrateur de la plateforme." />;
  }

  const mod = moduleForPath(pathname);
  if (!mod) return <>{children}</>;

  if (!roleAllows(mod)) {
    return <Denied text="Votre rôle ne donne pas accès à ce module. Demandez à l'administrateur de votre entreprise." />;
  }

  if (!hasModule(mod)) {
    const needed = planByCode(MODULE_MIN_PLAN[mod]);
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-sky-100 bg-white p-8 text-center">
        <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-wax-light text-amber-800">
          <Lock className="h-6 w-6" />
        </span>
        <h2 className="font-display text-xl font-bold text-ink">Disponible avec le forfait {needed.name}</h2>
        <p className="mt-2 text-sm text-gray-600">{needed.tagline} Vos données restent en sécurité : passez au forfait {needed.name} pour utiliser ce module.</p>
        <Link href="/settings?tab=billing" className="mt-6 inline-flex rounded-xl bg-wax px-5 py-3 text-sm font-semibold text-ink hover:bg-wax-dark">
          Voir les forfaits
        </Link>
      </div>
    );
  }
  return <>{children}</>;
}

function Denied({ text }: { text: string }) {
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-gray-200 bg-white p-8 text-center">
      <Lock className="mx-auto mb-3 h-7 w-7 text-gray-400" />
      <p className="text-sm text-gray-600">{text}</p>
      <Link href="/pos" className="mt-4 inline-block text-sm font-semibold text-sky-700 underline">
        Aller à la caisse
      </Link>
    </div>
  );
}
