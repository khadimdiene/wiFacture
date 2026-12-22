import {
  LayoutDashboard,
  MonitorSmartphone,
  FileText,
  FileSignature,
  ClipboardList,
  Repeat,
  Box,
  ShoppingCart,
  Truck,
  Wrench,
  Contact,
  BarChart3,
  Calculator,
  Users,
  Settings,
  LifeBuoy,
  type LucideIcon,
} from "lucide-react";
import type { ModuleKey } from "@/lib/plans";
import type { ModuleArt } from "./ModuleIcon";
import type { MessageKey } from "@/lib/i18n";

export interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
  /** Dessin en couleur de la planche WURE (sinon l'icône au trait) */
  art?: ModuleArt;
  /** Module requis (absent = accessible à tous, quel que soit le forfait ou le rôle) */
  module?: ModuleKey;
}

export interface NavSection {
  id: "daily" | "more" | "settings";
  title: string;
  /** Section repliée par défaut (outils moins utilisés) */
  collapsible?: boolean;
  items: NavItem[];
}

// Menu volontairement court : ce qu'un commerçant utilise chaque jour d'abord,
// le reste rangé dans « Plus d'outils ».
export const NAV_SECTIONS: NavSection[] = [
  {
    id: "daily",
    title: "Au quotidien",
    items: [
      { name: "Accueil", art: "accueil", href: "/dashboard", icon: LayoutDashboard, module: "dashboard" },
      { name: "Caisse", art: "caisse", href: "/pos", icon: MonitorSmartphone, module: "pos" },
      { name: "Stock", art: "stock", href: "/inventory", icon: Box, module: "inventory" },
      { name: "Factures", art: "factures", href: "/invoices", icon: FileText, module: "invoices" },
      { name: "Clients", art: "clients", href: "/contacts", icon: Contact, module: "contacts" },
      { name: "Rapports", art: "rapports", href: "/reporting", icon: BarChart3, module: "reporting" },
    ],
  },
  {
    id: "more",
    title: "Plus d'outils",
    collapsible: true,
    items: [
      { name: "Devis", href: "/quotes", icon: FileSignature, module: "quotes" },
      { name: "Bons de commande", href: "/orders", icon: ClipboardList, module: "orders" },
      { name: "Achats", href: "/purchases", icon: ShoppingCart, module: "purchases" },
      { name: "Dépôts-ventes", href: "/cessions", icon: Repeat, module: "cessions" },
      { name: "Livraisons", href: "/logistics", icon: Truck, module: "logistics" },
      { name: "Fabrication", href: "/manufacturing", icon: Wrench, module: "manufacturing" },
      { name: "Comptabilité", href: "/accounting", icon: Calculator, module: "accounting" },
    ],
  },
  {
    id: "settings",
    title: "Réglages",
    items: [
      { name: "Équipe", art: "equipe", href: "/hr", icon: Users, module: "team" },
      { name: "Paramètres", art: "parametres", href: "/settings", icon: Settings, module: "settings" },
      { name: "Support", art: "support", href: "/support", icon: LifeBuoy },
    ],
  },
];

export const ALL_NAV_ITEMS = NAV_SECTIONS.flatMap((s) => s.items);

type Translate = (key: MessageKey) => string;

/** Nom d'un module dans la langue choisie. */
export function navLabel(t: Translate, item: Pick<NavItem, "href" | "name">) {
  return t(`nav.${item.href}` as MessageKey) || item.name;
}

export function sectionLabel(t: Translate, section: NavSection) {
  return t(`nav.section.${section.id}` as MessageKey);
}

export function titleForPath(pathname: string, t?: Translate): string {
  if (pathname.startsWith("/admin")) return t ? t("nav.admin") : "Administration";
  if (pathname.startsWith("/dashboard")) return t ? t("nav.dashboardTitle") : "Tableau de bord";
  const hit = ALL_NAV_ITEMS.find((i) => pathname === i.href || pathname.startsWith(i.href + "/"));
  if (!hit) return "WURE";
  return t ? navLabel(t, hit) : hit.name;
}

export function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}
