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

export interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
  /** Module requis (absent = accessible à tous, quel que soit le forfait ou le rôle) */
  module?: ModuleKey;
  /** Teinte de la tuile dans le menu mobile */
  tint: string;
}

export interface NavSection {
  title: string;
  /** Section repliée par défaut (outils moins utilisés) */
  collapsible?: boolean;
  items: NavItem[];
}

const BRAND = "bg-sky-50 text-sky-700";

// Menu volontairement court : ce qu'un commerçant utilise chaque jour d'abord,
// le reste rangé dans « Plus d'outils ».
export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Au quotidien",
    items: [
      { name: "Accueil", href: "/dashboard", icon: LayoutDashboard, module: "dashboard", tint: BRAND },
      { name: "Caisse", href: "/pos", icon: MonitorSmartphone, module: "pos", tint: "bg-wax-light text-amber-800" },
      { name: "Stock", href: "/inventory", icon: Box, module: "inventory", tint: BRAND },
      { name: "Factures", href: "/invoices", icon: FileText, module: "invoices", tint: BRAND },
      { name: "Clients", href: "/contacts", icon: Contact, module: "contacts", tint: BRAND },
      { name: "Rapports", href: "/reporting", icon: BarChart3, module: "reporting", tint: BRAND },
    ],
  },
  {
    title: "Plus d'outils",
    collapsible: true,
    items: [
      { name: "Devis", href: "/quotes", icon: FileSignature, module: "quotes", tint: BRAND },
      { name: "Bons de commande", href: "/orders", icon: ClipboardList, module: "orders", tint: BRAND },
      { name: "Achats", href: "/purchases", icon: ShoppingCart, module: "purchases", tint: BRAND },
      { name: "Dépôts-ventes", href: "/cessions", icon: Repeat, module: "cessions", tint: BRAND },
      { name: "Livraisons", href: "/logistics", icon: Truck, module: "logistics", tint: BRAND },
      { name: "Fabrication", href: "/manufacturing", icon: Wrench, module: "manufacturing", tint: BRAND },
      { name: "Comptabilité", href: "/accounting", icon: Calculator, module: "accounting", tint: BRAND },
    ],
  },
  {
    title: "Réglages",
    items: [
      { name: "Équipe", href: "/hr", icon: Users, module: "team", tint: "bg-gray-100 text-gray-700" },
      { name: "Paramètres", href: "/settings", icon: Settings, module: "settings", tint: "bg-gray-100 text-gray-700" },
      { name: "Support", href: "/support", icon: LifeBuoy, tint: "bg-gray-100 text-gray-700" },
    ],
  },
];

export const ALL_NAV_ITEMS = NAV_SECTIONS.flatMap((s) => s.items);

export function titleForPath(pathname: string): string {
  if (pathname.startsWith("/admin")) return "Administration";
  if (pathname.startsWith("/dashboard")) return "Tableau de bord";
  const hit = ALL_NAV_ITEMS.find((i) => pathname === i.href || pathname.startsWith(i.href + "/"));
  return hit?.name ?? "WiFacture";
}

export function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}
