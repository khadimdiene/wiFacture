"use client";

import { X } from "lucide-react";

/** Feuille de la caisse : glisse du bas sur téléphone, fenêtre centrée sur ordinateur. */
export function Sheet({
  onClose, label, title, z = "z-[55]", children,
}: { onClose: () => void; label: string; title?: string; z?: string; children: React.ReactNode }) {
  return (
    <div className={`fixed inset-0 ${z} flex items-end justify-center sm:items-center`} role="dialog" aria-modal="true" aria-label={label}>
      <div className="fade-in absolute inset-0 bg-ink/60" onClick={onClose} />
      <div className="sheet-up relative flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-white pb-[env(safe-area-inset-bottom)] sm:rounded-3xl">
        <div className={`flex shrink-0 items-center gap-3 px-5 pt-4 ${title ? "justify-between pb-3" : "justify-end"}`}>
          {title && <h2 className="min-w-0 truncate font-display text-lg font-bold text-ink">{title}</h2>}
          <button onClick={onClose} className="rounded-full bg-gray-100 p-2" aria-label="Fermer">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </div>
  );
}
