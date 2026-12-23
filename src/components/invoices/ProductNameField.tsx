"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Package } from "lucide-react";
import { formatCurrency } from "@/lib/utils";

export interface CatalogProduct {
  id: string;
  name: string;
  price: number;
  stock: number | null;
  track_stock: boolean | null;
  category: string | null;
  /** « Gros » ou « Détail » quand le produit a deux prix. */
  tier?: string;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

/**
 * Nom d'un article de facture : dès qu'on touche le champ, la liste des produits du stock
 * s'ouvre (on tape pour filtrer). Choisir un produit remplit le nom et le prix ;
 * on peut aussi écrire librement un article ou un service qui n'est pas dans le stock.
 */
export function ProductNameField({
  value,
  products,
  onChange,
  onPick,
}: {
  value: string;
  products: CatalogProduct[];
  onChange: (v: string) => void;
  onPick: (p: CatalogProduct) => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => {
    const q = norm(value.trim());
    const list = q ? products.filter((p) => norm(`${p.name} ${p.category ?? ""}`).includes(q)) : products;
    // Le nom exact déjà saisi n'a pas besoin d'être proposé à nouveau.
    return list.filter((p) => !(q && norm(p.name) === q)).slice(0, 50);
  }, [value, products]);

  const show = open && matches.length > 0;

  const pick = (p: CatalogProduct) => {
    onPick(p);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!show) {
      if (e.key === "ArrowDown") setOpen(true);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, matches.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick(matches[Math.min(active, matches.length - 1)]);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div className="relative">
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        placeholder={products.length ? "Choisissez un produit ou écrivez un article…" : "Ex : Création de site web…"}
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        className="flex h-10 w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
      />
      {show && (
        <ul
          id={listId}
          role="listbox"
          // Empêche le champ de perdre le focus avant le choix (clic ou toucher).
          onMouseDown={(e) => e.preventDefault()}
          className="fade-in absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 shadow-xl"
        >
          <li className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold text-gray-500">
            {value.trim() ? `${matches.length} produit${matches.length > 1 ? "s" : ""} du stock` : "Produits du stock"}
          </li>
          {matches.map((p, i) => {
            const out = p.track_stock && (p.stock ?? 0) <= 0;
            return (
              <li
                key={p.id}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(p)}
                className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 ${i === active ? "bg-sky-50" : ""}`}
              >
                <Package className="h-4 w-4 shrink-0 text-gray-400" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-semibold text-ink">{p.name}</span>
                    {p.tier && (
                      <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${p.tier === "Gros" ? "bg-wax-light text-amber-900" : "bg-gray-100 text-gray-600"}`}>{p.tier}</span>
                    )}
                  </span>
                  <span className={`block text-xs ${out ? "text-red-600" : "text-gray-500"}`}>
                    {p.track_stock ? (out ? "Rupture de stock" : `${p.stock} en stock`) : "Sans suivi de stock"}
                    {p.category ? ` · ${p.category}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-bold text-ink">{formatCurrency(p.price)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
