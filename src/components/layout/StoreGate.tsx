"use client";

import { Store as StoreIcon, ChevronRight } from "lucide-react";
import { useOrg } from "@/lib/org-context";

/**
 * Pages qui travaillent dans UNE boutique (caisse, stock) : en vue « Toutes les boutiques »,
 * on demande d'abord laquelle ouvrir, pour ne jamais mélanger les stocks ou les caisses.
 */
export function StoreGate({ purpose, children }: { purpose: string; children: React.ReactNode }) {
  const { allStores, stores, setCurrentStoreId } = useOrg();
  if (!allStores) return <>{children}</>;
  return (
    <div className="mx-auto max-w-md space-y-4 pt-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-ink">Quelle boutique ?</h2>
        <p className="text-sm text-gray-500">
          Vous êtes en vue « Toutes les boutiques ». Choisissez la boutique pour ouvrir {purpose} : chaque boutique a son propre stock et sa propre caisse.
        </p>
      </div>
      <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white">
        {stores.map((s) => (
          <li key={s.id}>
            <button onClick={() => setCurrentStoreId(s.id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-gray-50 active:bg-gray-100">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                <StoreIcon className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-ink">{s.name}</span>
                {s.location && <span className="block truncate text-xs text-gray-500">{s.location}</span>}
              </span>
              <ChevronRight className="h-4 w-4 text-gray-300" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
