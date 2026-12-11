"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock, LogOut, ShieldAlert, Headset } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useOrg } from "@/lib/org-context";
import { whatsappLink } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { NAV_SECTIONS, isActive } from "./nav";
import { PlanBadge } from "./PlanBadge";

export function Sidebar() {
  const pathname = usePathname();
  const { org, email, fullName, hasModule, roleAllows, isSuperAdmin } = useOrg();

  return (
    <div className="flex h-full w-full flex-col bg-sky-900 text-sky-100">
      <div className="flex h-16 shrink-0 items-center gap-3 px-5">
        <img
          src="https://res.cloudinary.com/dwp4isflu/image/upload/v1783543056/logo_anime_1_yqs3cu.png"
          alt=""
          className="h-8 w-8 rounded-lg bg-white object-cover"
        />
        <div className="min-w-0">
          <p className="font-display text-lg font-bold leading-tight text-white">WiFacture</p>
          <p className="truncate text-xs text-sky-300">{org?.name}</p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4 hide-scrollbar" aria-label="Navigation principale">
        {NAV_SECTIONS.map((section) => {
          const items = section.items.filter((i) => roleAllows(i.module));
          if (items.length === 0) return null;
          return (
            <div key={section.title} className="mt-5">
              <p className="mb-1.5 px-3 text-xs font-semibold text-sky-400">{section.title}</p>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const active = isActive(pathname, item.href);
                  const locked = !hasModule(item.module);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className={cn(
                          "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-wax",
                          active ? "bg-white text-sky-900" : "text-sky-100 hover:bg-sky-800 hover:text-white",
                        )}
                      >
                        <item.icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-sky-600" : "text-sky-300")} />
                        <span className="flex-1 truncate">{item.name}</span>
                        {locked && <Lock className="h-3.5 w-3.5 text-sky-400" aria-label="Non inclus dans votre forfait" />}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}

        {isSuperAdmin && (
          <div className="mt-5">
            <p className="mb-1.5 px-3 text-xs font-semibold text-sky-400">Plateforme</p>
            <Link
              href="/admin"
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                isActive(pathname, "/admin") ? "bg-wax text-ink" : "text-sky-100 hover:bg-sky-800",
              )}
            >
              <ShieldAlert className="h-[18px] w-[18px]" />
              Administration
            </Link>
          </div>
        )}
      </nav>

      <div className="border-t border-sky-800 p-3">
        <div className="mb-2 flex items-center justify-between px-2">
          <PlanBadge />
          <a
            href={whatsappLink("Bonjour, j'ai besoin d'aide sur WiFacture.")}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-200 hover:text-white"
          >
            <Headset className="h-3.5 w-3.5" /> Aide
          </a>
        </div>
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sky-700 text-sm font-semibold text-white">
            {(fullName || email || "U").charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">{fullName || "Mon compte"}</p>
            <p className="truncate text-xs text-sky-300">{email}</p>
          </div>
          <button
            onClick={() => supabase.auth.signOut()}
            className="rounded-md p-2 text-sky-300 hover:bg-sky-800 hover:text-white"
            title="Se déconnecter"
            aria-label="Se déconnecter"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
