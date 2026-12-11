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
  type LucideIcon,
} from "lucide-react";
import type { ModuleKey } from "@/lib/plans";

export interface NavItem {
  name: string;
  href: string;
  icon: LucideIcon;
  module: ModuleKey;
  /** Teinte de la tuile dans le menu mobile */
  tint: string;
}

export interface NavSection {
  title: string;
  items: NavItem[];
}

export const NAV_SECTIONS: NavSection[] = [
  {
    title: "Vendre",
    items: [
      { name: "Tableau de bord", href: "/dashboard", icon: LayoutDashboard, module: "dashboard", tint: "bg-sky-50 text-sky-700" },
      { name: "Caisse", href: "/pos", icon: MonitorSmartphone, module: "pos", tint: "bg-wax-light text-amber-800" },
      { name: "Factures", href: "/invoices", icon: FileText, module: "invoices", tint: "bg-sky-50 text-sky-700" },
      { name: "Devis", href: "/quotes", icon: FileSignature, module: "quotes", tint: "bg-violet-50 text-violet-700" },
      { name: "Bons de commande", href: "/orders", icon: ClipboardList, module: "orders", tint: "bg-violet-50 text-violet-700" },
      { name: "Dépôts-ventes", href: "/cessions", icon: Repeat, module: "cessions", tint: "bg-rose-50 text-rose-700" },
    ],
  },
  {
    title: "Stock et achats",
    items: [
      { name: "Stock", href: "/inventory", icon: Box, module: "inventory", tint: "bg-emerald-50 text-emerald-700" },
      { name: "Achats", href: "/purchases", icon: ShoppingCart, module: "purchases", tint: "bg-emerald-50 text-emerald-700" },
      { name: "Livraisons", href: "/logistics", icon: Truck, module: "logistics", tint: "bg-orange-50 text-orange-700" },
      { name: "Fabrication", href: "/manufacturing", icon: Wrench, module: "manufacturing", tint: "bg-orange-50 text-orange-700" },
    ],
  },
  {
    title: "Gérer",
    items: [
      { name: "Clients et fournisseurs", href: "/contacts", icon: Contact, module: "contacts", tint: "bg-sky-50 text-sky-700" },
      { name: "Rapports", href: "/reporting", icon: BarChart3, module: "reporting", tint: "bg-teal-50 text-teal-700" },
      { name: "Comptabilité", href: "/accounting", icon: Calculator, module: "accounting", tint: "bg-teal-50 text-teal-700" },
      { name: "Équipe", href: "/hr", icon: Users, module: "team", tint: "bg-slate-100 text-slate-700" },
      { name: "Paramètres", href: "/settings", icon: Settings, module: "settings", tint: "bg-slate-100 text-slate-700" },
    ],
  },
];

export const ALL_NAV_ITEMS = NAV_SECTIONS.flatMap((s) => s.items);

export function titleForPath(pathname: string): string {
  if (pathname.startsWith("/admin")) return "Administration";
  const hit = ALL_NAV_ITEMS.find((i) => pathname === i.href || pathname.startsWith(i.href + "/"));
  return hit?.name ?? "WiFacture";
}

export function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}
