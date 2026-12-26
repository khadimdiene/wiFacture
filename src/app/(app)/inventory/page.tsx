"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Search, Minus, Pencil, Trash2, AlertTriangle, Store as StoreIcon, Camera, ScanLine, X, Tags, ArrowLeftRight, History } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useOrg, friendlyError } from "@/lib/org-context";
import { formatCurrency, currencySymbol } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Modal } from "@/components/ui/Modal";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { EmptyState } from "@/components/ui/EmptyState";
import type { Product } from "@/lib/types";
import { useToast } from "@/components/ui/Toast";
import { BarcodeScanner, useScannerInput } from "@/components/scan/BarcodeScanner";
import { ProductThumb } from "@/components/pos/ProductThumb";
import { compressImage, storagePathFromUrl } from "@/lib/images";
import { CategoryPicker, CategoryManager } from "@/components/inventory/CategoryPicker";

interface TransferRow { id: string; from_store_id: string | null; to_store_id: string | null; product_name: string; quantity: number; created_at: string }

/** Photo du formulaire : déjà en ligne (url) ou nouvelle, à envoyer (blob). */
type Photo = { url?: string; blob?: Blob; preview: string };
const MAX_PHOTOS = 2;


const emptyForm = { name: "", category: "", sku: "", price: "", wholesale: false, wholesale_price: "", cost_price: "", stock: "", min_stock: "", track_stock: true };

export default function InventoryPage() {
  const toast = useToast();
  const { currentStore, canWrite, plan, usage, refresh, org, stores } = useOrg();
  // Transfert entre boutiques (ex. dépôt → boutique) et son historique.
  const otherStores = stores.filter((st) => st.id !== currentStore?.id);
  const [transferFor, setTransferFor] = useState<Product | null>(null);
  const [transferTo, setTransferTo] = useState("");
  const [transferQty, setTransferQty] = useState("");
  const [transferring, setTransferring] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [transfers, setTransfers] = useState<TransferRow[] | null>(null);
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
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [scanFor, setScanFor] = useState<"sku" | "search" | null>(null);
  const [catsOpen, setCatsOpen] = useState(false);
  // Catégories créées sans produit encore : gardées sur cet appareil jusqu'à leur premier produit.
  const [extraCats, setExtraCats] = useState<string[]>([]);
  const catsKey = currentStore ? `wf-categories-${currentStore.id}` : "";
  useEffect(() => {
    if (!catsKey) return;
    const t = setTimeout(() => {
      try {
        setExtraCats(JSON.parse(localStorage.getItem(catsKey) ?? "[]"));
      } catch {
        setExtraCats([]);
      }
    }, 0);
    return () => clearTimeout(t);
  }, [catsKey]);
  const saveExtraCats = (list: string[]) => {
    setExtraCats(list);
    if (catsKey) localStorage.setItem(catsKey, JSON.stringify(list));
  };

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

  const usedCategories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category).filter(Boolean))) as string[],
    [products],
  );
  const categories = useMemo(
    () => Array.from(new Set([...usedCategories, ...extraCats])).sort((a, b) => a.localeCompare(b, "fr")),
    [usedCategories, extraCats],
  );
  const categoryCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const p of products) if (p.category) m[p.category] = (m[p.category] ?? 0) + 1;
    return m;
  }, [products]);

  /** Renommer une catégorie : tous les produits de la boutique suivent. */
  const renameCategory = async (from: string, to: string) => {
    if (!currentStore) return;
    if (extraCats.includes(from)) saveExtraCats(extraCats.map((c) => (c === from ? to : c)));
    if (!usedCategories.includes(from)) return toast(`Catégorie renommée en « ${to} »`);
    const { error: err } = await supabase.from("products").update({ category: to }).eq("store_id", currentStore.id).eq("category", from);
    if (err) return toast(friendlyError(err.message), "error");
    if (category === from) setCategory(to);
    toast(`Catégorie « ${from} » renommée en « ${to} »`);
    load();
  };
  /** Retirer une catégorie : les produits restent, sans catégorie. */
  const createCategory = (name: string) => {
    if (categories.some((c) => c.localeCompare(name, "fr", { sensitivity: "base" }) === 0)) return toast(`La catégorie « ${name} » existe déjà`, "error");
    saveExtraCats([...extraCats, name]);
    toast(`Catégorie « ${name} » créée`);
  };
  const removeCategory = async (name: string) => {
    if (!currentStore) return;
    if (extraCats.includes(name)) saveExtraCats(extraCats.filter((c) => c !== name));
    if (!usedCategories.includes(name)) return toast(`Catégorie « ${name} » supprimée`);
    const { error: err } = await supabase.from("products").update({ category: null }).eq("store_id", currentStore.id).eq("category", name);
    if (err) return toast(friendlyError(err.message), "error");
    if (category === name) setCategory("");
    toast(`Catégorie « ${name} » retirée : ses produits sont conservés`);
    load();
  };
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

  // Douchette USB/Bluetooth : scanner un produit hors formulaire le retrouve dans la liste.
  useScannerInput((code) => setSearch(code), !formOpen && !scanFor);

  const resetPhotos = (list: Photo[]) => {
    photos.forEach((p) => p.blob && URL.revokeObjectURL(p.preview));
    setPhotos(list);
  };
  const addPhotos = async (files: FileList | null) => {
    if (!files) return;
    const room = MAX_PHOTOS - photos.length;
    const picked = Array.from(files).slice(0, room);
    for (const file of picked) {
      try {
        const blob = await compressImage(file);
        setPhotos((list) => (list.length >= MAX_PHOTOS ? list : [...list, { blob, preview: URL.createObjectURL(blob) }]));
      } catch (e) {
        toast(e instanceof Error ? e.message : "Photo illisible", "error");
      }
    }
    if (files.length > room) toast(`${MAX_PHOTOS} photos maximum par produit`, "error");
  };
  const removePhoto = (i: number) => {
    setPhotos((list) => {
      const p = list[i];
      if (p?.blob) URL.revokeObjectURL(p.preview);
      return list.filter((_, k) => k !== i);
    });
  };

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    resetPhotos([]);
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
      wholesale: p.wholesale_price != null,
      wholesale_price: p.wholesale_price != null ? String(p.wholesale_price) : "",
      cost_price: p.cost_price ? String(p.cost_price) : "",
      stock: String(p.stock),
      min_stock: p.min_stock ? String(p.min_stock) : "",
      track_stock: p.track_stock,
    });
    resetPhotos((p.images ?? []).map((url) => ({ url, preview: url })));
    setError("");
    setFormOpen(true);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentStore) return;
    if (!form.name.trim()) return setError("Donnez un nom au produit.");
    if (!form.price || Number(form.price) < 0) return setError("Indiquez un prix de vente.");
    if (form.wholesale && (form.wholesale_price === "" || Number(form.wholesale_price) < 0)) return setError("Indiquez le prix de gros, ou décochez « Vendre aussi en gros ».");
    if (!editing && photos.length === 0) return setError("Ajoutez au moins une photo : elle aide à reconnaître le produit à la caisse.");
    if (!org) return;
    setSaving(true);
    setError("");

    // 1. Envoi des nouvelles photos dans le dossier de l'entreprise.
    const folder = `${org.id}/${editing?.id ?? crypto.randomUUID()}`;
    const urls: string[] = [];
    for (const [i, p] of photos.entries()) {
      if (p.url) {
        urls.push(p.url);
        continue;
      }
      const path = `${folder}/${Date.now()}-${i}.jpg`;
      const { error: upErr } = await supabase.storage.from("products").upload(path, p.blob!, { contentType: "image/jpeg", upsert: false });
      if (upErr) {
        setSaving(false);
        return setError(`La photo n'a pas pu être envoyée : ${friendlyError(upErr.message)}. Vérifiez votre connexion puis réessayez.`);
      }
      urls.push(supabase.storage.from("products").getPublicUrl(path).data.publicUrl);
    }

    const payload = {
      images: urls,
      name: form.name.trim(),
      category: form.category.trim() || null,
      sku: form.sku.trim() || null,
      price: Number(form.price),
      wholesale_price: form.wholesale ? Number(form.wholesale_price) : null,
      cost_price: Number(form.cost_price || 0),
      stock: Number(form.stock || 0),
      min_stock: Number(form.min_stock || 0),
      track_stock: form.track_stock,
      store_id: currentStore.id,
    };
    const write = (p: Partial<typeof payload>) =>
      editing ? supabase.from("products").update(p).eq("id", editing.id) : supabase.from("products").insert(p);
    let { error: err } = await write(payload);
    // Base pas encore mise à jour (colonne prix de gros absente) : on enregistre le reste.
    let wholesaleLater = false;
    if (err && /wholesale_price/.test(err.message)) {
      const { wholesale_price: _w, ...rest } = payload;
      void _w;
      ({ error: err } = await write(rest));
      wholesaleLater = form.wholesale;
    }
    setSaving(false);
    if (err) return setError(friendlyError(err.message));
    if (wholesaleLater) toast("Produit enregistré. Le prix de gros sera disponible après la mise à jour de la base de données.", "info");
    // 2. Photos retirées : on libère la place dans le stockage.
    const removed = (editing?.images ?? []).filter((u) => !urls.includes(u)).map((u) => storagePathFromUrl(u, "products")).filter(Boolean) as string[];
    if (removed.length) supabase.storage.from("products").remove(removed);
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
    const gone = (deleteTarget.images ?? []).map((u) => storagePathFromUrl(u, "products")).filter(Boolean) as string[];
    setDeleteTarget(null);
    if (err) return toast(friendlyError(err.message), "error");
    if (gone.length) supabase.storage.from("products").remove(gone);
    toast("Produit supprimé");
    await load();
    refresh();
  };

  const openTransfer = (p: Product) => {
    setTransferFor(p);
    setTransferTo(otherStores[0]?.id ?? "");
    setTransferQty("");
  };

  const submitTransfer = async () => {
    if (!transferFor) return;
    const qty = Math.floor(Number(transferQty));
    if (!transferTo) return toast("Choisissez la boutique d'arrivée.", "error");
    if (!qty || qty < 1) return toast("Indiquez une quantité d'au moins 1.", "error");
    if (qty > transferFor.stock) return toast(`Stock insuffisant : il reste ${transferFor.stock} « ${transferFor.name} ».`, "error");
    setTransferring(true);
    const { error: err } = await supabase.rpc("transfer_stock", { p_product: transferFor.id, p_to_store: transferTo, p_qty: qty });
    setTransferring(false);
    if (err) {
      toast(
        err.message.includes("Could not find the function")
          ? "Le transfert n'est pas encore activé : exécutez la mise à jour SQL multi-boutique dans Supabase."
          : friendlyError(err.message),
        "error",
      );
      return;
    }
    const dest = stores.find((st) => st.id === transferTo)?.name ?? "l'autre boutique";
    toast(`${qty} « ${transferFor.name} » transféré${qty > 1 ? "s" : ""} vers ${dest}`);
    setTransferFor(null);
    setTransfers(null);
    await load();
  };

  const openHistory = () => {
    setHistoryOpen(true);
    supabase
      .from("stock_transfers")
      .select("id, from_store_id, to_store_id, product_name, quantity, created_at")
      .order("created_at", { ascending: false })
      .limit(50)
      .then(({ data, error: err }) => {
        if (err) toast(`Historique indisponible : ${friendlyError(err.message)}`, "error");
        setTransfers((data ?? []) as TransferRow[]);
      });
  };
  const storeName = (id: string | null) => stores.find((st) => st.id === id)?.name ?? "Boutique supprimée";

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
        <div className="flex items-center gap-2">
          {otherStores.length > 0 && (
            <Button variant="outline" onClick={openHistory} className="h-11 gap-2 rounded-xl px-3" aria-label="Historique des transferts entre boutiques">
              <History className="h-4 w-4" /> <span className="hidden sm:inline">Transferts</span>
            </Button>
          )}
          {canWrite && (
            <Button onClick={openCreate} disabled={limitReached} className="h-11 gap-2 rounded-xl bg-sky-600 px-4 hover:bg-sky-700">
              <Plus className="h-4 w-4" /> Ajouter un produit
            </Button>
          )}
        </div>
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
        <div className="flex gap-2 sm:flex-1">
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <Input placeholder="Rechercher un produit ou un code" value={search} onChange={(e) => setSearch(e.target.value)} className="h-11 rounded-xl pl-9" />
          </div>
          <button onClick={() => setScanFor("search")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-gray-200 bg-white text-ink" aria-label="Scanner un code-barres">
            <ScanLine className="h-5 w-5" />
          </button>
        </div>
        {(categories.length > 0 || (canWrite && products.length > 0)) && (
          <div className="flex gap-2 overflow-x-auto hide-scrollbar">
            {canWrite && (
              <button
                onClick={() => setCatsOpen(true)}
                className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-dashed border-sky-400 px-3.5 text-sm font-semibold text-sky-700 hover:bg-sky-50"
                aria-label="Gérer les catégories"
              >
                <Tags className="h-4 w-4" /> Catégories
              </button>
            )}
            {categories.length > 0 && <Chip active={!category} onClick={() => setCategory("")}>Tout</Chip>}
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
              <div className="flex items-start gap-3">
                <ProductThumb name={p.name} src={p.images?.[0]} className="h-14 w-14 shrink-0 rounded-xl !text-base" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-ink">{p.name}</p>
                  <p className="mt-0.5 truncate text-xs text-gray-500">
                    {[p.category, p.sku].filter(Boolean).join(" · ") || "Sans catégorie"}
                  </p>
                  {!p.images?.length && canWrite && (
                    <button onClick={() => openEdit(p)} className="mt-1 text-xs font-semibold text-sky-700 underline">Ajouter une photo</button>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-display text-lg font-bold text-ink">{formatCurrency(p.price)}</p>
                  {p.wholesale_price != null && <p className="text-xs font-medium text-gray-500">Gros : {formatCurrency(p.wholesale_price)}</p>}
                </div>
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
                    {p.track_stock && otherStores.length > 0 && (
                      <IconBtn label={`Transférer ${p.name} vers une autre boutique`} onClick={() => openTransfer(p)}><ArrowLeftRight className="h-4 w-4" /></IconBtn>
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

      <Modal isOpen={catsOpen} onClose={() => setCatsOpen(false)} title="Catégories de produits">
        <div className="space-y-3">
          <p className="text-sm text-gray-500">
            Créez vos catégories, renommez-les ou retirez-les : les produits sont toujours conservés.
          </p>
          <CategoryManager categories={categories} counts={categoryCounts} onCreate={createCategory} onRename={renameCategory} onRemove={removeCategory} />
          <Button
            onClick={() => {
              setCatsOpen(false);
              openCreate();
            }}
            className="h-11 w-full rounded-xl bg-sky-600 hover:bg-sky-700"
          >
            <Plus className="mr-1 h-4 w-4" /> Ajouter un produit
          </Button>
        </div>
      </Modal>

      <Modal isOpen={formOpen} onClose={() => setFormOpen(false)} title={editing ? "Modifier le produit" : "Nouveau produit"}>
        <form onSubmit={save} className="space-y-4">
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-ink">
              Photos du produit <span className="font-normal text-gray-400">({editing ? "1 ou 2" : "au moins 1, 2 maximum"})</span>
            </p>
            <div className="flex gap-2">
              {photos.map((p, i) => (
                <div key={p.preview} className="relative h-24 w-24 overflow-hidden rounded-xl border border-gray-200 bg-gray-50">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.preview} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
                  <button type="button" onClick={() => removePhoto(i)} className="absolute right-1 top-1 rounded-full bg-ink/70 p-1 text-white" aria-label={`Retirer la photo ${i + 1}`}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                  {i === 0 && <span className="absolute inset-x-0 bottom-0 bg-ink/60 py-0.5 text-center text-[10px] font-medium text-white">Principale</span>}
                </div>
              ))}
              {photos.length < MAX_PHOTOS && (
                <label className="flex h-24 w-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-gray-300 text-xs font-medium text-gray-600 hover:border-sky-400 hover:text-sky-700">
                  <Camera className="h-6 w-6" />
                  {photos.length ? "Autre photo" : "Ajouter"}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      addPhotos(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
              )}
            </div>
            <p className="text-xs text-gray-500">Prenez le produit en photo ou choisissez-la dans la galerie. Elle s&apos;affiche dans la caisse.</p>
          </div>
          <Field label="Nom du produit" id="name">
            <Input id="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Sac de riz 25 kg" autoFocus />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Prix de vente (${currencySymbol()})`} id="price">
              <Input id="price" type="number" inputMode="numeric" min={0} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
            </Field>
            <Field label={`Prix d'achat (${currencySymbol()})`} id="cost" hint="Facultatif">
              <Input id="cost" type="number" inputMode="numeric" min={0} value={form.cost_price} onChange={(e) => setForm({ ...form, cost_price: e.target.value })} />
            </Field>
          </div>
          <div className="rounded-xl border border-gray-200 p-3">
            <label className="flex items-center gap-2 text-sm font-medium text-ink">
              <input type="checkbox" checked={form.wholesale} onChange={(e) => setForm({ ...form, wholesale: e.target.checked })} className="h-4 w-4 rounded border-gray-300 text-sky-600" />
              Vendre aussi en gros (2e prix)
            </label>
            {form.wholesale ? (
              <div className="mt-3">
                <Field label={`Prix de gros (${currencySymbol()})`} id="wholesale" hint="Prix unitaire pour les grossistes">
                  <Input id="wholesale" type="number" inputMode="numeric" min={0} value={form.wholesale_price} onChange={(e) => setForm({ ...form, wholesale_price: e.target.value })} />
                </Field>
                <p className="mt-1 text-xs text-gray-500">À la caisse et sur les factures, vous choisirez Détail ou Gros.</p>
              </div>
            ) : (
              <p className="mt-1 pl-6 text-xs text-gray-500">Facultatif : pour les grossistes qui ont un prix de détail et un prix de gros.</p>
            )}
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
          <Field label="Catégorie" id="cat" hint="Facultatif">
            <CategoryPicker value={form.category} onChange={(v) => setForm((f) => ({ ...f, category: v }))} categories={categories} />
          </Field>
          <div>
            <Field label="Code / référence" id="sku" hint="Facultatif">
              <div className="flex gap-1.5">
                <Input id="sku" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} className="min-w-0" placeholder="Code-barres" />
                <button type="button" onClick={() => setScanFor("sku")} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-gray-200 text-ink" aria-label="Scanner le code-barres du produit">
                  <ScanLine className="h-4 w-4" />
                </button>
              </div>
            </Field>
          </div>
          <Button type="submit" disabled={saving} className="h-12 w-full rounded-xl bg-sky-700 text-base hover:bg-sky-800">
            {saving ? "Enregistrement…" : editing ? "Enregistrer les modifications" : "Ajouter le produit"}
          </Button>
        </form>
      </Modal>

      {scanFor && (
        <BarcodeScanner
          title={scanFor === "sku" ? "Scanner le code-barres du produit" : "Retrouver un produit"}
          onClose={() => setScanFor(null)}
          onDetected={(code) => {
            if (scanFor === "sku") {
              const dup = products.find((p) => p.sku === code && p.id !== editing?.id);
              if (dup) toast(`Ce code est déjà utilisé par « ${dup.name} »`, "error");
              setForm((f) => ({ ...f, sku: code }));
            } else setSearch(code);
            setScanFor(null);
          }}
        />
      )}

      <Modal isOpen={!!transferFor} onClose={() => setTransferFor(null)} title="Transférer vers une autre boutique">
        {transferFor && (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              <b className="text-ink">{transferFor.name}</b> : {transferFor.stock} en stock à {currentStore.name}. Les articles sont retirés d&apos;ici et ajoutés dans la boutique d&apos;arrivée (le produit y est créé s&apos;il n&apos;existe pas).
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="transfer-to">Vers</Label>
              <select
                id="transfer-to"
                value={transferTo}
                onChange={(e) => setTransferTo(e.target.value)}
                className="h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm text-ink"
              >
                {otherStores.map((st) => (
                  <option key={st.id} value={st.id}>{st.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="transfer-qty">Quantité</Label>
              <Input id="transfer-qty" type="number" inputMode="numeric" min="1" max={transferFor.stock} value={transferQty} onChange={(e) => setTransferQty(e.target.value)} placeholder={`1 à ${transferFor.stock}`} />
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1" onClick={() => setTransferFor(null)}>Annuler</Button>
              <Button className="flex-1 gap-2 bg-sky-600 hover:bg-sky-700" onClick={submitTransfer} disabled={transferring}>
                <ArrowLeftRight className="h-4 w-4" /> {transferring ? "Transfert…" : "Transférer"}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={historyOpen} onClose={() => setHistoryOpen(false)} title="Historique des transferts">
        {transfers === null ? (
          <p className="py-6 text-center text-sm text-gray-500">Chargement…</p>
        ) : transfers.length === 0 ? (
          <p className="py-6 text-center text-sm text-gray-500">Aucun transfert pour l&apos;instant. Utilisez le bouton <ArrowLeftRight className="inline h-3.5 w-3.5" /> d&apos;un produit pour en faire un.</p>
        ) : (
          <ul className="max-h-[60vh] divide-y divide-gray-100 overflow-y-auto">
            {transfers.map((t) => (
              <li key={t.id} className="py-2.5 text-sm">
                <p className="font-medium text-ink">{t.quantity} × {t.product_name}</p>
                <p className="text-xs text-gray-500">
                  {storeName(t.from_store_id)} → {storeName(t.to_store_id)}, le {new Date(t.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
                </p>
              </li>
            ))}
          </ul>
        )}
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
