"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import { Wordmark } from "@/components/ui/Logo";
import { InstallAppButton } from "@/components/pwa/InstallApp";

// Adresses complètes (« /#… ») : le menu sert aussi sur les pages solutions.
const LINKS = [
  { href: "/#fonctions", label: "Fonctions" },
  { href: "/#solutions", label: "Solutions" },
  { href: "/#entreprise", label: "Plusieurs boutiques" },
  { href: "/#tarifs", label: "Tarifs" },
  { href: "/#questions", label: "Questions" },
];

export function LandingNav() {
  const [open, setOpen] = useState(false);
  return (
    <header className="sticky top-0 z-50 border-b border-sky-900/10 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
        <Link href="/" aria-label="WURE, accueil">
          <Wordmark className="h-9 text-ink" />
        </Link>

        <nav className="hidden items-center gap-7 md:flex" aria-label="Sections">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className="text-sm font-medium text-gray-600 hover:text-sky-900">
              {l.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <InstallAppButton className="px-3 py-2 text-sky-800 hover:bg-sky-50" />
          <Link href="/login" className="rounded-xl px-4 py-2 text-sm font-semibold text-sky-900 hover:bg-sky-50">
            Se connecter
          </Link>
          <Link href="/login?tab=register" className="rounded-xl bg-wax px-4 py-2.5 text-sm font-semibold text-ink hover:bg-wax-dark">
            Essayer gratuitement
          </Link>
        </div>

        <div className="flex items-center gap-1 md:hidden">
          <InstallAppButton className="h-10 bg-sky-50 px-3 text-sky-800" />
          <button onClick={() => setOpen((v) => !v)} className="rounded-lg p-2 text-sky-900 md:hidden" aria-expanded={open} aria-label="Menu">
            {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-gray-100 bg-white px-5 pb-5 md:hidden">
          <nav className="flex flex-col py-2" aria-label="Sections">
            {LINKS.map((l) => (
              <a key={l.href} href={l.href} onClick={() => setOpen(false)} className="py-3 text-base font-medium text-ink">
                {l.label}
              </a>
            ))}
          </nav>
          <div className="grid grid-cols-2 gap-2">
            <Link href="/login" className="rounded-xl border border-gray-200 py-3 text-center text-sm font-semibold text-sky-900">
              Se connecter
            </Link>
            <Link href="/login?tab=register" className="rounded-xl bg-wax py-3 text-center text-sm font-semibold text-ink">
              Essayer gratuitement
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
