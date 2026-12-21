"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Search, Minus, Pencil, Trash2, AlertTriangle, Store as StoreIcon } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useOrg, friendlyError } from "@/lib/org-context";
import { formatCurrency } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Modal } from "@/components/ui/Modal";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { EmptyState } from "@/components/ui/EmptyState";
import type { Product } from "@/lib/types";
import { useToast } from "@/components/ui/Toast";


const emptyForm = { name: "", category: "", sku: "", price: "", cost_price: "", stock: "", min_stock: "", track_stock: true };

export default function InventoryPage() {
  const toast = useToast();
  const { currentStore, canWrite, plan, usage, refresh } = useOrg();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  const load = useCallback(async () => {
    if (!currentStore) return;
    setLoading(true);
    const { data } = await supabase
      .from("products")
      .select("*")
      .eq("store_id", currentStore.id)
      .order("name");
    setProducts((data ?? []) as Product[]);
    setLoading(false);
  }, [currentStore]);

  useEffect(() => {
    load();
  }, [load]);

  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category).filter(Boolean))) as string[],
    [products],
  );
  const isLow = (p: Product) => p.track_stock && p.stock <= p.min_stock;
  const filtered = products.filter(
    (p) =>
      (!search || p.name.toLowerCase().includes(search.toLowerCase()) || (p.sku ?? "").toLowerCase().includes(search.toLowerCase())) &&
      (!category || p.category === category) &&
      (!lowOnly || isLow(p)),
  );
  const stockValue = products.reduce((s, p) => s + (p.track_stock ? p.stock * (p.cost_price || p.price) : 0), 0);
  const lowCount = products.filter(isLow).length;
  const limitReached = plan?.max_products != null && usage.products >= plan.max_products;

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setError("");
    setFormOpen(true);
  };
  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      name: p.name,
      category: p.category ?? "",
      sku: p.sku ?? "",
      price: String(p.price),
      cost_price: p.cost_price ? String(p.cost_price) : "",
      stock: String(p.stock),
      min_stock: p.min_stock ? String(p.min_stock) : "",
      track_stock: p.track_stock,
    });
    setError("");
    setFormOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentStore) return;
    if (!form.name.trim()) return setError("Donnez un nom au produit.");
    if (!form.price || Number(form.price) < 0) return setError("Indiquez un prix de vente.");
    setSaving(true);
    setError("");
    const payload = {
      name: form.name.trim(),
      category: form.category.trim() || null,
      sku: form.sku.trim() || null,
      price: Number(form.price),
      cost_price: Number(form.cost_price || 0),
      stock: Number(form.stock || 0),
      min_stock: Number(form.min_stock || 0),
      track_stock: form.track_stock,
      store_id: currentStore.id,
    };
    const { error: err } = editing
      ? await supabase.from("products").update(payload).eq("id", editing.id)
      : await supabase.from("products").insert(payload);
    setSaving(false);
    if (err) return setError(friendlyError(err.message));
    setFormOpen(false);
    toast(editing ? `« ${payload.name} » modifié` : `« ${payload.name} » ajouté au stock`);
    await load();
    if (!editing) refresh();
  };

  const adjust = async (p: Product, delta: number) => {
    const next = Math.max(0, p.stock + delta);
    setProducts((list) => list.map((x) => (x.id === p.id ? { ...x, stock: next } : x)));
    const { error: err } = await supabase.from("products").update({ stock: next }).eq("id", p.id);
    if (err) {
      setProducts((list) => list.map((x) => (x.id === p.id ? { ...x, stock: p.stock } : x)));
      toast(friendlyError(err.message), "error");
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const { error: err } = await supabase.from("products").delete().eq("id", deleteTarget.id);
    setDeleteTarget(null);
    if (err) return toast(friendlyError(err.message), "error");
    toast("Produit supprimé");
    await load();
    refresh();
  };

  if (!currentStore) {
    return (
      <EmptyState
        title="Aucune boutique"
        text="Créez d'abord une boutique dans les paramètres pour y ranger vos produits."
        action={<Link href="/settings?tab=stores" className="font-semibold text-sky-700 underline">Créer une boutique</Link>}
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-sm text-gray-500">
            <StoreIcon className="h-4 w-4" /> {currentStore.name}
          </p>
          <h2 className="font-display text-2xl font-bold text-ink">Stock</h2>
        </div>
        {canWrite && (
          <Button onClick={openCreate} disabled={limitReached} className="h-11 gap-2 rounded-xl bg-sky-600 px-4 hover:bg-sky-700">
            <Plus className="h-4 w-4" /> Ajouter un produit
          </Button>
        )}
      </div>

      {limitReached && (
        <p className="rounded-xl bg-wax-light px-4 py-3 text-sm text-amber-900">
          Vous avez atteint {plan?.max_products} produits, la limite du forfait {plan?.name}.{" "}
          <Link href="/settings?tab=billing" className="font-semibold underline">Passer au forfait Pro</Link>
        </p>
      )}

      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        <Kpi label="Produits" value={String(products.length)} />
        <Kpi label="Valeur du stock" value={formatCurrency(stockValue)} />
        <Kpi label="Stock bas" value={String(lowCount)} tone={lowCount ? "warn" : undefined} onClick={() => setLowOnly((v) => !v)} active={lowOnly} />
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input placeholder="Rechercher un produit ou un code" value={search} onChange={(e) => setSearch(e.target.value)} className="h-11 rounded-xl pl-9" />
        </div>
        {categories.length > 0 && (
          <div className="flex gap-2 overflow-x-auto hide-scrollbar">
            <Chip active={!category} onClick={() => setCategory("")}>Tout</Chip>
            {categories.map((c) => (
              <Chip key={c} active={category === c} onClick={() => setCategory(c)}>{c}</Chip>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div className="py-16 text-center text-sm text-gray-500">Chargement du stock…</div>
      ) : products.length === 0 ? (
        <EmptyState
          title="Aucun produit dans cette boutique"
          text="Ajoutez vos produits avec leur prix et leur quantité : ils apparaîtront aussitôt dans la caisse."
          action={canWrite && <Button onClick={openCreate} className="rounded-xl bg-sky-600 hover:bg-sky-700">Ajouter un produit</Button>}
        />
      ) : filtered.length === 0 ? (
        <p className="py-10 text-center text-sm text-gray-500">Aucun produit ne correspond à votre recherche.</p>
      ) : (
        <ul className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => (
            <li key={p.id} className="rounded-2xl border border-gray-200 bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-ink">{p.name}</p>
                  <p className="mt-0.5 truncate text-xs text-gray-500">
                    {[p.category, p.sku].filter(Boolean).join(" · ") || "Sans catégorie"}
                  </p>
                </div>
                <p className="shrink-0 font-display text-lg font-bold text-ink">{formatCurrency(p.price)}</p>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                {p.track_stock ? (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${
                      p.stock === 0 ? "bg-red-50 text-red-700" : isLow(p) ? "bg-wax-light text-amber-900" : "bg-sky-50 text-sky-700"
                    }`}
                  >
                    {isLow(p) && <AlertTriangle className="h-3 w-3" />}
                    {p.stock === 0 ? "Rupture" : `${p.stock} en stock`}
                  </span>
                ) : (
                  <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600">Stock non suivi</span>
                )}
                {canWrite && (
                  <div className="flex items-center gap-1">
                    {p.track_stock && (
                      <>
                        <IconBtn label={`Retirer 1 ${p.name}`} onClick={() => adjust(p, -1)}><Minus className="h-4 w-4" /></IconBtn>
                        <IconBtn label={`Ajouter 1 ${p.name}`} onClick={() => adjust(p, 1)}><Plus className="h-4 w-4" /></IconBtn>
                      </>
                    )}
                    <IconBtn label={`Modifier ${p.name}`} onClick={() => openEdit(p)}><Pencil className="h-4 w-4" /></IconBtn>
                    <IconBtn label={`Supprimer ${p.name}`} onClick={() => setDeleteTarget(p)} danger><Trash2 className="h-4 w-4" /></IconBtn>
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title={editing ? "Modifier le produit" : "Nouveau produit"}>
        <form onSubmit={save} className="space-y-4">
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <Field label="Nom du produit" id="name">
            <Input id="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Sac de riz 25 kg" autoFocus />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Prix de vente (FCFA)" id="price">
              <Input id="price" type="number" inputMode="numeric" min={0} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
            </Field>
            <Field label="Prix d'achat (FCFA)" id="cost" hint="Facultatif">
              <Input id="cost" type="number" inputMode="numeric" min={0} value={form.cost_price} onChange={(e) => setForm({ ...form, cost_price: e.target.value })} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={form.track_stock} onChange={(e) => setForm({ ...form, track_stock: e.target.checked })} className="h-4 w-4 rounded border-gray-300 text-sky-600" />
            Suivre la quantité en stock
          </label>
          {form.track_stock && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Quantité en stock" id="stock">
                <Input id="stock" type="number" inputMode="numeric" min={0} value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} />
              </Field>
              <Field label="Alerte stock bas" id="min" hint="Facultatif">
                <Input id="min" type="number" inputMode="numeric" min={0} value={form.min_stock} onChange={(e) => setForm({ ...form, min_stock: e.target.value })} />
              </Field>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Catégorie" id="cat" hint="Facultatif">
              <Input id="cat" list="categories" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Alimentation" />
              <datalist id="categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
            </Field>
            <Field label="Code / référence" id="sku" hint="Facultatif">
              <Input id="sku" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
            </Field>
          </div>
          <Button type="submit" disabled={saving} className="h-12 w-full rounded-xl bg-sky-700 text-base hover:bg-sky-800">
            {saving ? "Enregistrement…" : editing ? "Enregistrer les modifications" : "Ajouter le produit"}
          </Button>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={!!deleteTarget}
        title="Supprimer ce produit ?"
        message={`« ${deleteTarget?.name} » sera retiré du stock et de la caisse. Les ventes passées restent enregistrées.`}
        confirmLabel="Supprimer"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

function Kpi({ label, value, tone, onClick, active }: { label: string; value: string; tone?: "warn"; onClick?: () => void; active?: boolean }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      onClick={onClick}
      className={`rounded-2xl border p-3 text-left sm:p-4 ${active ? "border-amber-400 bg-wax-light" : "border-gray-200 bg-white"}`}
    >
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`mt-1 truncate font-display text-base font-bold sm:text-xl ${tone === "warn" ? "text-amber-700" : "text-ink"}`}>{value}</p>
    </Tag>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`h-11 shrink-0 rounded-xl px-4 text-sm font-medium ${active ? "bg-sky-600 text-white" : "border border-gray-200 bg-white text-ink"}`}
    >
      {children}
    </button>
  );
}

function IconBtn({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 ${danger ? "text-red-500 hover:bg-red-50" : "text-gray-600 hover:bg-gray-50"}`}
    >
      {children}
    </button>
  );
}

function Field({ label, id, hint, children }: { label: string; id: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label} {hint && <span className="font-normal text-gray-400">({hint})</span>}
      </Label>
      {children}
    </div>
  );
}
