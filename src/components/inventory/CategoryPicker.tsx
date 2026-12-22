"use client";

import { useState } from "react";
import { Plus, Check, Pencil, Trash2, X } from "lucide-react";
import { ConfirmModal } from "@/components/ui/ConfirmModal";

/** Catégories proposées tant que la boutique n'en a pas encore. */
export const SUGGESTED_CATEGORIES = ["Alimentation", "Boissons", "Hygiène", "Cosmétiques", "Vêtements", "Téléphonie", "Quincaillerie"];

const clean = (v: string) => v.replace(/\s+/g, " ").trim().slice(0, 60);
const same = (a: string, b: string) => a.localeCompare(b, "fr", { sensitivity: "base" }) === 0;

/**
 * Choix de la catégorie d'un produit : une catégorie existante d'un toucher,
 * ou « Nouvelle catégorie » pour en créer une.
 */
export function CategoryPicker({
  value, onChange, categories,
}: { value: string; onChange: (v: string) => void; categories: string[] }) {
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState("");
  const list = categories.length ? categories : SUGGESTED_CATEGORIES;
  // Catégorie saisie qui n'existe pas encore : affichée comme les autres.
  const all = value && !list.some((c) => same(c, value)) ? [...list, value] : list;

  const create = () => {
    const name = clean(draft);
    if (!name) return;
    const existing = all.find((c) => same(c, name));
    onChange(existing ?? name);
    setDraft("");
    setCreating(false);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Catégorie du produit">
        {all.map((c) => {
          const active = value === c;
          return (
            <button
              type="button"
              key={c}
              role="radio"
              aria-checked={active}
              onClick={() => onChange(active ? "" : c)}
              className={`h-9 rounded-full px-3 text-sm font-medium ${active ? "bg-sky-600 text-white" : "border border-gray-200 bg-white text-ink hover:border-sky-300"}`}
            >
              {active && <Check className="-ml-0.5 mr-1 inline h-3.5 w-3.5" />}
              {c}
            </button>
          );
        })}
        {!creating && (
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="inline-flex h-9 items-center gap-1 rounded-full border border-dashed border-sky-400 px-3 text-sm font-semibold text-sky-700 hover:bg-sky-50"
          >
            <Plus className="h-3.5 w-3.5" /> Nouvelle catégorie
          </button>
        )}
      </div>
      {creating && (
        <div className="flex gap-1.5">
          <input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                create();
              }
              if (e.key === "Escape") setCreating(false);
            }}
            maxLength={60}
            placeholder="Nom de la catégorie, ex. : Produits laitiers"
            aria-label="Nom de la nouvelle catégorie"
            className="h-10 min-w-0 flex-1 rounded-lg border border-gray-200 px-3 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100"
          />
          <button type="button" onClick={create} disabled={!clean(draft)} className="h-10 shrink-0 rounded-lg bg-sky-600 px-3 text-sm font-semibold text-white disabled:opacity-50">
            Créer
          </button>
          <button type="button" onClick={() => setCreating(false)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-gray-200" aria-label="Annuler">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {!categories.length && !value && <p className="text-xs text-gray-500">Suggestions : touchez une catégorie ou créez la vôtre.</p>}
    </div>
  );
}

/** Gestion des catégories d'une boutique : renommer ou retirer (les produits restent). */
export function CategoryManager({
  categories, counts, onCreate, onRename, onRemove,
}: {
  categories: string[];
  counts: Record<string, number>;
  onCreate: (name: string) => void;
  onRename: (from: string, to: string) => Promise<void>;
  onRemove: (name: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [toRemove, setToRemove] = useState<string | null>(null);

  const confirmRemove = async () => {
    const c = toRemove;
    setToRemove(null);
    if (!c) return;
    setBusy(c);
    await onRemove(c);
    setBusy(null);
  };

  return (
    <div className="space-y-3">
    <form
      className="flex gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        const name = clean(newName);
        if (!name) return;
        onCreate(name);
        setNewName("");
      }}
    >
      <input
        value={newName}
        onChange={(e) => setNewName(e.target.value)}
        maxLength={60}
        placeholder="Nouvelle catégorie, ex. : Boissons"
        aria-label="Nom de la nouvelle catégorie"
        className="h-11 min-w-0 flex-1 rounded-xl border border-gray-200 px-3 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100"
      />
      <button disabled={!clean(newName)} className="inline-flex h-11 shrink-0 items-center gap-1 rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white disabled:opacity-50">
        <Plus className="h-4 w-4" /> Créer
      </button>
    </form>
    {categories.length === 0 ? (
      <p className="rounded-xl bg-gray-50 p-4 text-center text-sm text-gray-500">Aucune catégorie pour l&apos;instant.</p>
    ) : (
    <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200">
      {categories.map((c) => (
        <li key={c} className="flex items-center gap-2 px-3 py-2.5">
          {editing === c ? (
            <form
              className="flex min-w-0 flex-1 gap-1.5"
              onSubmit={async (e) => {
                e.preventDefault();
                const to = clean(draft);
                if (!to || to === c) return setEditing(null);
                setBusy(c);
                await onRename(c, to);
                setBusy(null);
                setEditing(null);
              }}
            >
              <input
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={60}
                aria-label={`Nouveau nom pour ${c}`}
                className="h-9 min-w-0 flex-1 rounded-lg border border-gray-200 px-2.5 text-sm focus:border-sky-500 focus:outline-none"
              />
              <button disabled={busy === c} className="h-9 shrink-0 rounded-lg bg-sky-600 px-3 text-sm font-semibold text-white disabled:opacity-50">OK</button>
            </form>
          ) : (
            <>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                {c} <span className="text-xs text-gray-400">· {counts[c] ?? 0} produit(s)</span>
              </span>
              <button
                onClick={() => {
                  setEditing(c);
                  setDraft(c);
                }}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-50"
                aria-label={`Renommer ${c}`}
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                onClick={() => setToRemove(c)}
                disabled={busy === c}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-red-600 hover:bg-red-50 disabled:opacity-50"
                aria-label={`Retirer la catégorie ${c}`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          )}
        </li>
      ))}
    </ul>
    )}
    <ConfirmModal
      isOpen={!!toRemove}
      title={`Supprimer la catégorie « ${toRemove ?? ""} » ?`}
      message={
        toRemove && counts[toRemove]
          ? `${counts[toRemove]} produit(s) n'auront plus de catégorie. Les produits eux-mêmes sont conservés.`
          : "La catégorie est retirée de votre liste. Aucun produit n'est supprimé."
      }
      confirmLabel="Supprimer"
      onConfirm={confirmRemove}
      onCancel={() => setToRemove(null)}
    />
    </div>
  );
}
