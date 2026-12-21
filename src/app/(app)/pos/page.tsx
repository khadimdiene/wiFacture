"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Search, ShoppingBag, Minus, Plus, Trash2, Printer, CheckCircle2, X, Banknote, Smartphone, CreditCard, RotateCcw } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useOrg, friendlyError } from "@/lib/org-context";
import { formatCurrency } from "@/lib/utils";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { EmptyState } from "@/components/ui/EmptyState";
import type { Product } from "@/lib/types";
import { useToast } from "@/components/ui/Toast";

type Method = "Espèces" | "Wave" | "Orange Money" | "Carte";
const METHODS: { id: Method; icon: typeof Banknote; tone: string }[] = [
  { id: "Espèces", icon: Banknote, tone: "peer-checked:bg-sky-600" },
  { id: "Wave", icon: Smartphone, tone: "peer-checked:bg-[#1dc3f3]" },
  { id: "Orange Money", icon: Smartphone, tone: "peer-checked:bg-[#ff7900]" },
  { id: "Carte", icon: CreditCard, tone: "peer-checked:bg-ink" },
];

interface CartLine {
  product: Product;
  qty: number;
}

interface Sale {
  id: string;
  reference: string;
  total: number;
  payment_method: Method;
  status: "validée" | "annulée";
  created_at: string;
  sale_items?: { name: string; quantity: number; unit_price: number; total: number }[];
}

export default function PosPage() {
  const toast = useToast();
  const { currentStore, org, canWrite } = useOrg();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [method, setMethod] = useState<Method>("Espèces");
  const [cashGiven, setCashGiven] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState("");
  const [lastSale, setLastSale] = useState<Sale | null>(null);
  const [sales, setSales] = useState<Sale[]>([]);
  const [cancelTarget, setCancelTarget] = useState<Sale | null>(null);

  const loadProducts = useCallback(async () => {
    if (!currentStore) return;
    const { data } = await supabase
      .from("products")
      .select("*")
      .eq("store_id", currentStore.id)
      .eq("is_active", true)
      .order("name");
    setProducts((data ?? []) as Product[]);
    setLoading(false);
  }, [currentStore]);

  const loadSales = useCallback(async () => {
    if (!currentStore) return;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const { data } = await supabase
      .from("sales")
      .select("id, reference, total, payment_method, status, created_at, sale_items(name, quantity, unit_price, total)")
      .eq("store_id", currentStore.id)
      .gte("created_at", start.toISOString())
      .order("created_at", { ascending: false });
    setSales((data ?? []) as Sale[]);
  }, [currentStore]);

  useEffect(() => {
    setCart([]);
    setLoading(true);
    loadProducts();
    loadSales();
  }, [loadProducts, loadSales]);

  const categories = useMemo(() => Array.from(new Set(products.map((p) => p.category).filter(Boolean))) as string[], [products]);
  const visible = products.filter(
    (p) =>
      (!category || p.category === category) &&
      (!search || p.name.toLowerCase().includes(search.toLowerCase()) || (p.sku ?? "").toLowerCase() === search.toLowerCase()),
  );

  const qtyInCart = (id: string) => cart.find((l) => l.product.id === id)?.qty ?? 0;
  const available = (p: Product) => (p.track_stock ? p.stock - qtyInCart(p.id) : Infinity);
  const total = cart.reduce((s, l) => s + l.product.price * l.qty, 0);
  const itemsCount = cart.reduce((s, l) => s + l.qty, 0);
  const change = method === "Espèces" && cashGiven ? Number(cashGiven) - total : null;
  const todayTotal = sales.filter((s) => s.status === "validée").reduce((s, x) => s + Number(x.total), 0);

  const add = (p: Product) => {
    if (available(p) <= 0) return;
    setCart((c) => {
      const line = c.find((l) => l.product.id === p.id);
      return line ? c.map((l) => (l.product.id === p.id ? { ...l, qty: l.qty + 1 } : l)) : [...c, { product: p, qty: 1 }];
    });
  };
  const setQty = (id: string, qty: number) => {
    setCart((c) =>
      qty <= 0
        ? c.filter((l) => l.product.id !== id)
        : c.map((l) => (l.product.id === id ? { ...l, qty: l.product.track_stock ? Math.min(qty, l.product.stock) : qty } : l)),
    );
  };

  const checkout = async () => {
    if (!currentStore || cart.length === 0) return;
    setPaying(true);
    setError("");
    const { data, error: err } = await supabase.rpc("pos_checkout", {
      p_store_id: currentStore.id,
      p_payment_method: method,
      p_items: cart.map((l) => ({ product_id: l.product.id, quantity: l.qty })),
    });
    setPaying(false);
    if (err) return setError(friendlyError(err.message));
    const sale: Sale = {
      ...(data as Sale),
      sale_items: cart.map((l) => ({ name: l.product.name, quantity: l.qty, unit_price: l.product.price, total: l.product.price * l.qty })),
    };
    setLastSale(sale);
    setCart([]);
    setCashGiven("");
    setCartOpen(false);
    loadProducts();
    loadSales();
  };

  const cancelSale = async () => {
    if (!cancelTarget) return;
    const { error: err } = await supabase.rpc("pos_cancel_sale", { p_sale_id: cancelTarget.id });
    setCancelTarget(null);
    if (err) return toast(friendlyError(err.message), "error");
    loadProducts();
    loadSales();
  };

  const printTicket = (sale: Sale) => printReceipt(sale, org?.name ?? "WiFacture", currentStore?.name ?? "");

  if (!currentStore) {
    return (
      <EmptyState
        title="Aucune boutique"
        text="Créez une boutique dans les paramètres pour commencer à encaisser."
        action={<Link href="/settings?tab=stores" className="font-semibold text-sky-700 underline">Créer une boutique</Link>}
      />
    );
  }

  const cartPanel = (
    <CartPanel
      cart={cart}
      total={total}
      method={method}
      setMethod={setMethod}
      cashGiven={cashGiven}
      setCashGiven={setCashGiven}
      change={change}
      setQty={setQty}
      onCheckout={checkout}
      paying={paying}
      error={error}
      canWrite={canWrite}
    />
  );

  return (
    <div className={`lg:grid lg:grid-cols-[1fr_380px] lg:gap-6 ${cart.length ? "pb-20 lg:pb-0" : ""}`}>
      {/* Produits */}
      <section className="min-w-0 space-y-4">
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-sky-900 px-4 py-3 text-white">
          <div className="min-w-0">
            <p className="truncate text-xs text-sky-300">{currentStore.name} · aujourd'hui</p>
            <p className="font-display text-xl font-bold">{formatCurrency(todayTotal)}</p>
          </div>
          <p className="shrink-0 text-right text-xs text-sky-200">
            {sales.filter((s) => s.status === "validée").length} vente(s)
          </p>
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Chercher un produit ou scanner un code"
            className="h-12 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-base focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100"
          />
        </div>

        {categories.length > 0 && (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 hide-scrollbar sm:mx-0 sm:px-0">
            {["", ...categories].map((c) => (
              <button
                key={c || "all"}
                onClick={() => setCategory(c)}
                className={`h-10 shrink-0 rounded-full px-4 text-sm font-medium ${category === c ? "bg-sky-600 text-white" : "border border-gray-200 bg-white text-ink"}`}
              >
                {c || "Tout"}
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <p className="py-16 text-center text-sm text-gray-500">Chargement des produits…</p>
        ) : products.length === 0 ? (
          <EmptyState
            title="Aucun produit à vendre"
            text="Ajoutez vos produits dans le stock de cette boutique : ils s'afficheront ici."
            action={<Link href="/inventory" className="inline-flex rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white">Ajouter des produits</Link>}
          />
        ) : (
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
            {visible.map((p) => {
              const left = available(p);
              const inCart = qtyInCart(p.id);
              const out = left <= 0;
              return (
                <li key={p.id}>
                  <button
                    onClick={() => add(p)}
                    disabled={out || !canWrite}
                    className={`relative flex h-full min-h-[6.5rem] w-full flex-col justify-between rounded-2xl border bg-white p-3 text-left transition-transform active:scale-[0.97] ${
                      inCart ? "border-sky-500 ring-2 ring-sky-100" : "border-gray-200"
                    } ${out ? "opacity-50" : ""}`}
                  >
                    {inCart > 0 && (
                      <span className="absolute -right-1.5 -top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-sky-700 px-1.5 text-xs font-bold text-white">
                        {inCart}
                      </span>
                    )}
                    <span className="line-clamp-2 text-sm font-semibold leading-snug text-ink">{p.name}</span>
                    <span className="mt-2 flex items-end justify-between gap-1">
                      <span className="font-display text-base font-bold text-ink">{formatCurrency(p.price)}</span>
                      {p.track_stock && (
                        <span className={`text-[11px] font-medium ${out ? "text-red-600" : left <= p.min_stock ? "text-amber-700" : "text-gray-400"}`}>
                          {out ? "Rupture" : `${left} dispo`}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <TodaySales sales={sales} onPrint={printTicket} onCancel={setCancelTarget} canWrite={canWrite} />
      </section>

      {/* Panier — colonne fixe sur ordinateur */}
      <aside className="hidden lg:block">
        <div className="sticky top-24 rounded-2xl border border-gray-200 bg-white">{cartPanel}</div>
      </aside>

      {/* Panier — barre + feuille sur téléphone */}
      {cart.length > 0 && !cartOpen && (
        <div className="fixed inset-x-0 bottom-[4.5rem] z-30 px-3 pb-[env(safe-area-inset-bottom)] lg:hidden">
          <button
            onClick={() => setCartOpen(true)}
            className="flex h-14 w-full items-center justify-between rounded-2xl bg-sky-900 px-4 text-white shadow-xl"
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <ShoppingBag className="h-5 w-5" /> {itemsCount} article{itemsCount > 1 ? "s" : ""}
            </span>
            <span className="font-display text-lg font-bold">{formatCurrency(total)}</span>
          </button>
        </div>
      )}
      {cartOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Panier">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setCartOpen(false)} />
          <div className="pb-safe absolute inset-x-0 bottom-0 max-h-[92vh] overflow-y-auto rounded-t-3xl bg-white">
            <button onClick={() => setCartOpen(false)} className="absolute right-4 top-4 rounded-full bg-gray-100 p-2" aria-label="Fermer le panier">
              <X className="h-5 w-5" />
            </button>
            {cartPanel}
          </div>
        </div>
      )}

      {/* Vente validée */}
      {lastSale && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Vente enregistrée">
          <div className="absolute inset-0 bg-ink/60" onClick={() => setLastSale(null)} />
          <div className="pb-safe relative w-full max-w-sm rounded-t-3xl bg-white p-6 text-center sm:rounded-3xl">
            <CheckCircle2 className="mx-auto h-12 w-12 text-cash" />
            <p className="mt-3 font-display text-2xl font-bold text-ink">{formatCurrency(Number(lastSale.total))}</p>
            <p className="text-sm text-gray-500">
              Encaissé en {lastSale.payment_method} · ticket {lastSale.reference}
            </p>
            <div className="mt-6 grid grid-cols-2 gap-2">
              <button onClick={() => printTicket(lastSale)} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-gray-200 text-sm font-semibold text-ink">
                <Printer className="h-4 w-4" /> Imprimer
              </button>
              <button onClick={() => setLastSale(null)} className="h-12 rounded-xl bg-wax text-sm font-semibold text-ink hover:bg-wax-dark">
                Nouvelle vente
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={!!cancelTarget}
        title="Annuler cette vente ?"
        message={`La vente ${cancelTarget?.reference} de ${cancelTarget ? formatCurrency(Number(cancelTarget.total)) : ""} sera annulée et les articles remis en stock.`}
        confirmLabel="Annuler la vente"
        cancelLabel="Garder"
        onConfirm={cancelSale}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
}

function CartPanel(props: {
  cart: CartLine[];
  total: number;
  method: Method;
  setMethod: (m: Method) => void;
  cashGiven: string;
  setCashGiven: (v: string) => void;
  change: number | null;
  setQty: (id: string, q: number) => void;
  onCheckout: () => void;
  paying: boolean;
  error: string;
  canWrite: boolean;
}) {
  const { cart, total, method, setMethod, cashGiven, setCashGiven, change, setQty, onCheckout, paying, error, canWrite } = props;
  return (
    <div className="p-5">
      <h2 className="font-display text-lg font-bold text-ink">Panier</h2>
      {cart.length === 0 ? (
        <p className="py-10 text-center text-sm text-gray-500">Touchez un produit pour l'ajouter.</p>
      ) : (
        <ul className="mt-3 divide-y divide-gray-100">
          {cart.map((l) => (
            <li key={l.product.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">{l.product.name}</p>
                <p className="text-xs text-gray-500">{formatCurrency(l.product.price)} l'unité</p>
              </div>
              <div className="flex items-center rounded-xl border border-gray-200">
                <button onClick={() => setQty(l.product.id, l.qty - 1)} className="flex h-9 w-9 items-center justify-center text-gray-600" aria-label="Retirer un">
                  {l.qty === 1 ? <Trash2 className="h-4 w-4 text-red-500" /> : <Minus className="h-4 w-4" />}
                </button>
                <span className="w-7 text-center text-sm font-bold">{l.qty}</span>
                <button onClick={() => setQty(l.product.id, l.qty + 1)} className="flex h-9 w-9 items-center justify-center text-gray-600" aria-label="Ajouter un">
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <p className="w-20 text-right text-sm font-bold text-ink">{formatCurrency(l.product.price * l.qty)}</p>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex items-baseline justify-between border-t border-dashed border-gray-300 pt-4">
        <span className="text-sm text-gray-500">Total</span>
        <span className="font-display text-3xl font-bold text-ink">{formatCurrency(total)}</span>
      </div>

      <fieldset className="mt-4">
        <legend className="mb-2 text-sm font-medium text-gray-600">Paiement</legend>
        <div className="grid grid-cols-2 gap-2">
          {METHODS.map((m) => (
            <label key={m.id} className="relative">
              <input type="radio" name="method" className="peer sr-only" checked={method === m.id} onChange={() => setMethod(m.id)} />
              <span
                className={`flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-gray-200 text-sm font-semibold text-ink peer-checked:border-transparent peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-sky-400 ${m.tone}`}
              >
                <m.icon className="h-4 w-4" /> {m.id}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {method === "Espèces" && cart.length > 0 && (
        <div className="mt-4 grid grid-cols-2 items-end gap-3">
          <label className="space-y-1.5">
            <span className="text-sm font-medium text-gray-600">Montant reçu</span>
            <input
              type="number"
              inputMode="numeric"
              value={cashGiven}
              onChange={(e) => setCashGiven(e.target.value)}
              placeholder={String(total)}
              className="h-12 w-full rounded-xl border border-gray-200 px-3 text-base focus:border-sky-500 focus:outline-none"
            />
          </label>
          <div className="rounded-xl bg-gray-50 px-3 py-2">
            <p className="text-xs text-gray-500">Monnaie à rendre</p>
            <p className={`font-display text-lg font-bold ${change !== null && change < 0 ? "text-red-600" : "text-cash"}`}>
              {change === null ? "—" : formatCurrency(change)}
            </p>
          </div>
        </div>
      )}

      {error && <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <button
        onClick={onCheckout}
        disabled={cart.length === 0 || paying || !canWrite || (change !== null && change < 0)}
        className="mt-5 h-14 w-full rounded-2xl bg-wax text-lg font-bold text-ink shadow-sm hover:bg-wax-dark transition-transform active:scale-[0.98] disabled:opacity-40"
      >
        {paying ? "Encaissement…" : `Encaisser ${total ? formatCurrency(total) : ""}`}
      </button>
    </div>
  );
}

function TodaySales({ sales, onPrint, onCancel, canWrite }: { sales: Sale[]; onPrint: (s: Sale) => void; onCancel: (s: Sale) => void; canWrite: boolean }) {
  if (sales.length === 0) return null;
  return (
    <section className="pt-4">
      <h2 className="mb-2 font-display text-lg font-bold text-ink">Ventes du jour</h2>
      <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white">
        {sales.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-semibold ${s.status === "annulée" ? "text-gray-400 line-through" : "text-ink"}`}>
                {formatCurrency(Number(s.total))}
              </p>
              <p className="truncate text-xs text-gray-500">
                {new Date(s.created_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} · {s.payment_method} ·{" "}
                {(s.sale_items ?? []).reduce((n, i) => n + i.quantity, 0)} article(s)
                {s.status === "annulée" && " · annulée"}
              </p>
            </div>
            <button onClick={() => onPrint(s)} className="rounded-lg p-2 text-gray-500 hover:bg-gray-50" aria-label="Imprimer le ticket">
              <Printer className="h-4 w-4" />
            </button>
            {canWrite && s.status === "validée" && (
              <button onClick={() => onCancel(s)} className="rounded-lg p-2 text-red-500 hover:bg-red-50" aria-label="Annuler la vente">
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function printReceipt(sale: Sale, company: string, store: string) {
  const w = window.open("", "_blank", "width=380,height=640");
  if (!w) return;
  const fmt = (n: number) => `${Number(n).toLocaleString("fr-FR")} F`;
  const lines = (sale.sale_items ?? [])
    .map(
      (i) =>
        `<tr><td>${i.quantity} × ${escapeHtml(i.name)}</td><td style="text-align:right">${fmt(i.total)}</td></tr>`,
    )
    .join("");
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Ticket ${escapeHtml(sale.reference)}</title>
    <style>body{font-family:ui-monospace,Menlo,Consolas,monospace;width:280px;margin:0 auto;padding:12px;font-size:12px}
    h1{font-size:15px;text-align:center;margin:0}p{margin:2px 0;text-align:center}table{width:100%;border-collapse:collapse;margin:10px 0}
    td{padding:3px 0;vertical-align:top}hr{border:0;border-top:1px dashed #000}.t{font-size:15px;font-weight:bold}</style></head><body>
    <h1>${escapeHtml(company)}</h1><p>${escapeHtml(store)}</p>
    <p>${new Date(sale.created_at).toLocaleString("fr-FR")}</p><p>Ticket ${escapeHtml(sale.reference)}</p><hr/>
    <table>${lines}</table><hr/>
    <table><tr class="t"><td>TOTAL</td><td style="text-align:right">${fmt(sale.total)}</td></tr>
    <tr><td>Paiement</td><td style="text-align:right">${escapeHtml(sale.payment_method)}</td></tr></table>
    ${sale.status === "annulée" ? "<p><b>VENTE ANNULÉE</b></p>" : ""}
    <hr/><p>Merci de votre visite</p><p style="font-size:10px">WiFacture</p>
    <script>window.onload=()=>{window.print()}</script></body></html>`);
  w.document.close();
}
