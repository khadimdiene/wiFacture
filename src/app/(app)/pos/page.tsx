"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Search, ShoppingBag, Minus, Plus, Trash2, Printer, CheckCircle2, X, Banknote, Smartphone, CreditCard, RotateCcw, Check,
  ScanLine, Settings2, ClipboardList, Share2, MessageCircle, Mail, Copy, ReceiptText,
} from "lucide-react";
import QRCode from "qrcode";
import { supabase } from "@/lib/supabase";
import { useOrg, friendlyError } from "@/lib/org-context";
import { formatCurrency } from "@/lib/utils";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { EmptyState } from "@/components/ui/EmptyState";
import type { Product } from "@/lib/types";
import { useToast } from "@/components/ui/Toast";
import { BarcodeScanner, useScannerInput } from "@/components/scan/BarcodeScanner";
import { printHtml, escapeHtml, loadPosSettings, savePosSettings, DEFAULT_POS_SETTINGS, type PosSettings } from "@/lib/print";
import { ProductThumb } from "@/components/pos/ProductThumb";
import { nativeShare, whatsappShareUrl, emailShareUrl } from "@/lib/share";

type Method = "Espèces" | "Wave" | "Orange Money" | "Carte";
// Couleurs des moyens de paiement une fois choisis (texte lisible sur chaque fond).
const METHODS: { id: Method; icon: typeof Banknote; selected: string; hint: string }[] = [
  { id: "Espèces", icon: Banknote, selected: "border-sky-600 bg-sky-600 text-white", hint: "" },
  { id: "Wave", icon: Smartphone, selected: "border-[#1dc3f3] bg-[#1dc3f3] text-ink", hint: "Vérifiez que le paiement Wave est bien arrivé sur votre téléphone avant de valider." },
  { id: "Orange Money", icon: Smartphone, selected: "border-[#ff7900] bg-[#ff7900] text-ink", hint: "Vérifiez que le paiement Orange Money est bien arrivé sur votre téléphone avant de valider." },
  { id: "Carte", icon: CreditCard, selected: "border-ink bg-ink text-white", hint: "Validez une fois le paiement accepté par le terminal." },
];

/** Montants reçus les plus courants : le compte exact puis les billets ronds au-dessus. */
function cashSuggestions(total: number) {
  if (total <= 0) return [];
  const steps = [1000, 2000, 5000, 10000];
  const list = [total, ...steps.map((st) => Math.ceil(total / st) * st)];
  return Array.from(new Set(list)).sort((a, b) => a - b).slice(0, 4);
}

/** Recherche tolérante : sans accents, sans majuscules, tous les mots doivent correspondre. */
function normalize(t: string) {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}
function matches(p: Product, query: string) {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const hay = normalize(`${p.name} ${p.sku ?? ""} ${p.category ?? ""}`);
  return words.every((w) => hay.includes(w));
}

const NO_CATEGORY = "Autres produits";
const fmtF = (n: number) => `${Number(n).toLocaleString("fr-FR").replace(/ | /g, " ")} F`;

interface CartLine {
  product: Product;
  qty: number;
}

interface SaleItem {
  name: string;
  quantity: number;
  unit_price: number;
  total: number;
}
interface Sale {
  id: string;
  reference: string;
  total: number;
  payment_method: Method;
  status: "validée" | "annulée";
  created_at: string;
  sale_items?: SaleItem[];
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
  const [picker, setPicker] = useState<{ product: Product; qty: string } | null>(null);
  const [scanning, setScanning] = useState(false);
  const [openSale, setOpenSale] = useState<Sale | null>(null);
  const [closingOpen, setClosingOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<PosSettings>(DEFAULT_POS_SETTINGS);

  // Réglages mémorisés sur cet appareil (lus après l'affichage : localStorage n'existe que dans le navigateur).
  useEffect(() => {
    const t = setTimeout(() => setSettings(loadPosSettings()), 0);
    return () => clearTimeout(t);
  }, []);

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

  const categories = useMemo(
    () => (Array.from(new Set(products.map((p) => p.category).filter(Boolean))) as string[]).sort((a, b) => a.localeCompare(b, "fr")),
    [products],
  );
  const visible = products.filter((p) => (!category || p.category === category) && matches(p, search));
  // Classement par catégorie quand on affiche tout le stock.
  const groups = useMemo(() => {
    if (category || search.trim()) return null;
    const map = new Map<string, Product[]>();
    for (const p of products) {
      const key = p.category || NO_CATEGORY;
      map.set(key, [...(map.get(key) ?? []), p]);
    }
    if (map.size <= 1) return null;
    return Array.from(map.entries()).sort(([a], [b]) => (a === NO_CATEGORY ? 1 : b === NO_CATEGORY ? -1 : a.localeCompare(b, "fr")));
  }, [products, category, search]);

  const qtyInCart = (id: string) => cart.find((l) => l.product.id === id)?.qty ?? 0;
  const available = (p: Product) => (p.track_stock ? p.stock - qtyInCart(p.id) : Infinity);
  const total = cart.reduce((s, l) => s + l.product.price * l.qty, 0);
  const itemsCount = cart.reduce((s, l) => s + l.qty, 0);
  const change = method === "Espèces" && cashGiven ? Number(cashGiven) - total : null;
  const validSales = sales.filter((s) => s.status === "validée");
  const todayTotal = validSales.reduce((s, x) => s + Number(x.total), 0);

  /** Toucher un produit ouvre le choix de la quantité (pas d'ajout involontaire en double). */
  const openPicker = (p: Product) => {
    const inCart = qtyInCart(p.id);
    if (!inCart && p.track_stock && p.stock <= 0) return toast(`« ${p.name} » est en rupture de stock`, "error");
    setPicker({ product: p, qty: String(inCart || 1) });
  };
  const confirmPicker = () => {
    if (!picker) return;
    const p = picker.product;
    const qty = Math.floor(Number(picker.qty));
    if (!Number.isFinite(qty) || qty < 1) return toast("Indiquez une quantité d'au moins 1", "error");
    if (p.track_stock && qty > p.stock) return toast(`Stock insuffisant : il reste ${p.stock} « ${p.name} »`, "error");
    const had = qtyInCart(p.id);
    setCart((c) => (had ? c.map((l) => (l.product.id === p.id ? { ...l, qty } : l)) : [...c, { product: p, qty }]));
    setPicker(null);
    toast(had ? `Quantité mise à jour : ${qty} × ${p.name}` : `Ajouté au panier : ${qty} × ${p.name}`);
  };
  const removeFromPicker = () => {
    if (!picker) return;
    setCart((c) => c.filter((l) => l.product.id !== picker.product.id));
    toast(`« ${picker.product.name} » retiré du panier`);
    setPicker(null);
  };
  const setQty = (id: string, qty: number) => {
    setCart((c) =>
      qty <= 0
        ? c.filter((l) => l.product.id !== id)
        : c.map((l) => (l.product.id === id ? { ...l, qty: l.product.track_stock ? Math.min(qty, l.product.stock) : qty } : l)),
    );
  };

  /** Code lu par la caméra, une douchette ou tapé dans la recherche puis Entrée. */
  const handleCode = useCallback(
    async (raw: string) => {
      const code = raw.trim();
      setScanning(false);
      if (!code) return;
      // QR code d'un ticket WiFacture : on retrouve la vente (réimpression, annulation).
      if (code.startsWith("WF|")) {
        const ref = code.split("|")[1];
        const { data } = await supabase
          .from("sales")
          .select("id, reference, total, payment_method, status, created_at, sale_items(name, quantity, unit_price, total)")
          .eq("reference", ref)
          .maybeSingle();
        if (!data) return toast(`Ticket ${ref} introuvable dans cette entreprise`, "error");
        setOpenSale(data as Sale);
        return;
      }
      const n = normalize(code);
      const found = products.find((p) => p.sku && normalize(p.sku) === n);
      if (found) {
        setSearch("");
        const inCart = cart.find((l) => l.product.id === found.id)?.qty ?? 0;
        if (!inCart && found.track_stock && found.stock <= 0) return toast(`« ${found.name} » est en rupture de stock`, "error");
        setPicker({ product: found, qty: String(inCart || 1) });
        return;
      }
      // Pas de code exact : c'était sans doute une recherche par nom.
      const byName = products.filter((p) => matches(p, code));
      setSearch(code);
      if (byName.length === 0) toast(`Aucun produit pour « ${code} ». Vérifiez le nom ou ajoutez son code dans le stock.`, "error");
    },
    [products, cart, toast],
  );
  useScannerInput(handleCode, !picker && !cartOpen && !scanning);

  const ticketHtml = useCallback(
    async (sale: Sale) => {
      const qr = await QRCode.toDataURL(`WF|${sale.reference}|${Number(sale.total)}|${sale.created_at}`, { margin: 1, width: 180 });
      const narrow = settings.paper === "58";
      const lines = (sale.sale_items ?? [])
        .map(
          (i) =>
            `<tr><td>${i.quantity} × ${escapeHtml(i.name)}<br><span style="font-size:10px">${fmtF(i.unit_price)} l'unité</span></td><td style="text-align:right;white-space:nowrap;vertical-align:top">${fmtF(i.total)}</td></tr>`,
        )
        .join("");
      return `<div style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:${narrow ? 11 : 12}px;line-height:1.35">
        <p style="text-align:center;font-size:${narrow ? 14 : 16}px;font-weight:bold;margin:0">${escapeHtml(org?.name ?? "WiFacture")}</p>
        <p style="text-align:center;margin:2px 0">${escapeHtml(currentStore?.name ?? "")}</p>
        <p style="text-align:center;margin:2px 0">${new Date(sale.created_at).toLocaleString("fr-FR")}</p>
        <p style="text-align:center;margin:2px 0">Ticket ${escapeHtml(sale.reference)}</p>
        <hr style="border:0;border-top:1px dashed #000">
        <table style="width:100%;border-collapse:collapse">${lines}</table>
        <hr style="border:0;border-top:1px dashed #000">
        <table style="width:100%;font-size:${narrow ? 13 : 15}px;font-weight:bold"><tr><td>TOTAL</td><td style="text-align:right">${fmtF(sale.total)}</td></tr></table>
        <p style="margin:2px 0">Paiement : ${escapeHtml(sale.payment_method)}</p>
        ${sale.status === "annulée" ? "<p style='text-align:center;font-weight:bold'>VENTE ANNULÉE</p>" : ""}
        <div style="text-align:center;margin-top:6px"><img src="${qr}" alt="" style="width:${narrow ? 28 : 34}mm;height:auto"></div>
        <p style="text-align:center;margin:4px 0 0">${escapeHtml(settings.footer || "Merci de votre visite")}</p>
        <p style="text-align:center;font-size:9px;margin:2px 0 0">WiFacture</p>
      </div>`;
    },
    [org?.name, currentStore?.name, settings.paper, settings.footer],
  );

  const printTicket = useCallback(
    async (sale: Sale) => {
      try {
        printHtml(await ticketHtml(sale), settings.paper);
      } catch {
        toast("Impression impossible sur cet appareil", "error");
      }
    },
    [ticketHtml, settings.paper, toast],
  );

  const ticketText = (sale: Sale) =>
    [
      `${org?.name ?? "WiFacture"} — ${currentStore?.name ?? ""}`,
      `Ticket ${sale.reference} · ${new Date(sale.created_at).toLocaleString("fr-FR")}`,
      "",
      ...(sale.sale_items ?? []).map((i) => `${i.quantity} × ${i.name} : ${fmtF(i.total)}`),
      "",
      `TOTAL : ${fmtF(sale.total)} (${sale.payment_method})`,
      settings.footer || "Merci de votre visite",
    ].join("\n");

  const shareTicket = async (sale: Sale) => {
    const text = ticketText(sale);
    if (await nativeShare({ title: `Ticket ${sale.reference}`, text })) return;
    window.open(whatsappShareUrl(text), "_blank", "noopener,noreferrer");
  };

  const checkout = async () => {
    if (!currentStore || cart.length === 0) return;
    setPaying(true);
    setError("");
    let data: unknown = null;
    let failure: string | null = null;
    try {
      const res = await supabase.rpc("pos_checkout", {
        p_store_id: currentStore.id,
        p_payment_method: method,
        p_items: cart.map((l) => ({ product_id: l.product.id, quantity: l.qty })),
      });
      data = res.data;
      if (res.error) failure = friendlyError(res.error.message);
      else if (!res.data) failure = "La vente n'a pas été confirmée par le serveur. Vérifiez les ventes du jour avant de recommencer.";
    } catch {
      failure = "Pas de connexion internet : la vente n'a pas été enregistrée. Vérifiez votre connexion puis réessayez.";
    }
    setPaying(false);
    if (failure) {
      setError(failure);
      toast(`Encaissement échoué : ${failure}`, "error");
      return;
    }
    toast(`Vente enregistrée : ${formatCurrency(total)} en ${method}`);
    const sale: Sale = {
      ...(data as Sale),
      sale_items: cart.map((l) => ({ name: l.product.name, quantity: l.qty, unit_price: l.product.price, total: l.product.price * l.qty })),
    };
    setLastSale(sale);
    setCart([]);
    setCashGiven("");
    setCartOpen(false);
    if (settings.autoPrint) printTicket(sale);
    loadProducts();
    loadSales();
  };

  const cancelSale = async () => {
    if (!cancelTarget) return;
    const { error: err } = await supabase.rpc("pos_cancel_sale", { p_sale_id: cancelTarget.id });
    setCancelTarget(null);
    setOpenSale(null);
    if (err) return toast(`Annulation échouée : ${friendlyError(err.message)}`, "error");
    toast("Vente annulée, articles remis en stock");
    loadProducts();
    loadSales();
  };

  if (!currentStore) {
    return (
      <EmptyState
        title="Aucune boutique"
        text="Créez une boutique dans les paramètres pour commencer à encaisser."
        action={<Link href="/settings?tab=stores" className="font-semibold text-sky-700 underline">Créer une boutique</Link>}
      />
    );
  }

  const cartProps = {
    cart,
    total,
    method,
    setMethod: (m: Method) => {
      setMethod(m);
      setError("");
    },
    cashGiven,
    setCashGiven,
    change,
    setQty,
    onCheckout: checkout,
    paying,
    error,
    canWrite,
  };

  const productCard = (p: Product) => {
    const left = available(p);
    const inCart = qtyInCart(p.id);
    const out = left <= 0;
    const img = p.images?.[0];
    return (
      <li key={p.id}>
        <button
          onClick={() => openPicker(p)}
          disabled={(out && !inCart) || !canWrite}
          className={`relative flex h-full w-full flex-col overflow-hidden rounded-2xl border bg-white text-left transition-transform active:scale-[0.97] ${
            inCart ? "border-sky-500 ring-2 ring-sky-100" : "border-gray-200"
          } ${out ? "opacity-50" : ""}`}
        >
          {inCart > 0 && (
            <span className="absolute right-1.5 top-1.5 z-10 flex h-6 min-w-6 items-center justify-center rounded-full bg-sky-700 px-1.5 text-xs font-bold text-white shadow">
              {inCart}
            </span>
          )}
          <ProductThumb name={p.name} src={img} className="aspect-[4/3] w-full" />
          <span className="flex flex-1 flex-col justify-between p-2.5">
            <span className="line-clamp-2 text-sm font-semibold leading-snug text-ink">{p.name}</span>
            <span className="mt-1.5 flex flex-wrap items-end justify-between gap-x-1">
              <span className="font-display text-base font-bold text-ink">{formatCurrency(p.price)}</span>
              {p.track_stock && (
                <span className={`whitespace-nowrap text-[11px] font-medium ${out ? "text-red-600" : left <= p.min_stock ? "text-amber-700" : "text-gray-400"}`}>
                  {out ? "Rupture" : `${left} dispo`}
                </span>
              )}
            </span>
          </span>
        </button>
      </li>
    );
  };
  const gridClass = "grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4";

  return (
    <div className={`lg:grid lg:grid-cols-[1fr_380px] lg:gap-6 ${cart.length ? "pb-20 lg:pb-0" : ""}`}>
      {/* Produits */}
      <section className="min-w-0 space-y-4">
        <div className="flex items-center gap-2 rounded-2xl bg-sky-900 px-4 py-3 text-white">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs text-sky-300">{currentStore.name} · aujourd&apos;hui · {validSales.length} vente(s)</p>
            <p className="font-display text-xl font-bold">{formatCurrency(todayTotal)}</p>
          </div>
          <button onClick={() => setClosingOpen(true)} className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-white/15 px-3 text-sm font-semibold hover:bg-white/25">
            <ClipboardList className="h-4 w-4" /> Clôture
          </button>
          <button onClick={() => setSettingsOpen(true)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25" aria-label="Réglages de la caisse">
            <Settings2 className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-2">
          <form
            className="relative min-w-0 flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (search.trim()) handleCode(search);
            }}
          >
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              enterKeyHint="search"
              autoComplete="off"
              placeholder="Nom du produit, code ou catégorie"
              aria-label="Chercher un produit"
              className="h-12 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-11 text-base focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100 [&::-webkit-search-cancel-button]:hidden"
            />
            {search && (
              <button type="button" onClick={() => setSearch("")} className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-gray-500" aria-label="Effacer la recherche">
                <X className="h-4 w-4" />
              </button>
            )}
          </form>
          <button
            onClick={() => setScanning(true)}
            className="flex h-12 shrink-0 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-semibold text-white hover:bg-ink/90"
            aria-label="Scanner un code-barres ou un ticket"
          >
            <ScanLine className="h-5 w-5" /> <span className="hidden sm:inline">Scanner</span>
          </button>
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
          <ul className={gridClass}>
            {Array.from({ length: 6 }).map((_, i) => (
              <li key={i} className="skeleton h-44 rounded-2xl" />
            ))}
          </ul>
        ) : products.length === 0 ? (
          <EmptyState
            title="Aucun produit à vendre"
            text="Ajoutez vos produits dans le stock de cette boutique : ils s'afficheront ici."
            action={<Link href="/inventory" className="inline-flex rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white">Ajouter des produits</Link>}
          />
        ) : visible.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-gray-300 bg-white px-4 py-10 text-center text-sm text-gray-500">
            Aucun produit ne correspond à « {search} ».{" "}
            <button onClick={() => { setSearch(""); setCategory(""); }} className="font-semibold text-sky-700 underline">Tout afficher</button>
          </p>
        ) : groups ? (
          <div className="space-y-5">
            {groups.map(([name, list]) => (
              <section key={name}>
                <h3 className="mb-2 flex items-baseline gap-2 font-display text-base font-bold text-ink">
                  {name} <span className="text-xs font-medium text-gray-400">{list.length}</span>
                </h3>
                <ul className={gridClass}>{list.map(productCard)}</ul>
              </section>
            ))}
          </div>
        ) : (
          <ul className={gridClass}>{visible.map(productCard)}</ul>
        )}

        <TodaySales sales={sales} onOpen={setOpenSale} />
      </section>

      {/* Panier — colonne fixe sur ordinateur */}
      <aside className="hidden lg:block">
        <div className="sticky top-24 flex max-h-[calc(100dvh-7rem)] flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white">
          <CartPanel {...cartProps} />
        </div>
      </aside>

      {/* Panier — barre + feuille sur téléphone */}
      {cart.length > 0 && !cartOpen && (
        <div className="fixed inset-x-0 bottom-[4.5rem] z-30 px-3 pb-[env(safe-area-inset-bottom)] lg:hidden">
          <button
            onClick={() => setCartOpen(true)}
            className="flex h-14 w-full items-center justify-between rounded-2xl bg-sky-900 px-4 text-white shadow-xl"
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <ShoppingBag className="h-5 w-5" /> {itemsCount} article{itemsCount > 1 ? "s" : ""} · Voir le panier
            </span>
            <span className="font-display text-lg font-bold">{formatCurrency(total)}</span>
          </button>
        </div>
      )}
      {cartOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Panier">
          <div className="fade-in absolute inset-0 bg-ink/50" onClick={() => setCartOpen(false)} />
          <div className="sheet-up absolute inset-x-0 bottom-0 flex max-h-[92dvh] flex-col overflow-hidden rounded-t-3xl bg-white">
            <CartPanel {...cartProps} onClose={() => setCartOpen(false)} />
          </div>
        </div>
      )}

      {/* Choix de la quantité */}
      {picker && (
        <QuantitySheet
          product={picker.product}
          qty={picker.qty}
          setQty={(q) => setPicker((pk) => (pk ? { ...pk, qty: q } : pk))}
          inCart={qtyInCart(picker.product.id)}
          onConfirm={confirmPicker}
          onRemove={removeFromPicker}
          onClose={() => setPicker(null)}
        />
      )}

      {scanning && <BarcodeScanner onDetected={handleCode} onClose={() => setScanning(false)} title="Scanner un produit ou un ticket" />}

      {/* Vente validée */}
      {lastSale && (
        <Sheet onClose={() => setLastSale(null)} label="Vente enregistrée" z="z-[60]">
          <div className="px-6 pb-6 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-cash" />
            <p className="mt-3 font-display text-2xl font-bold text-ink">{formatCurrency(Number(lastSale.total))}</p>
            <p className="text-sm text-gray-500">
              Encaissé en {lastSale.payment_method} · ticket {lastSale.reference}
            </p>
            <div className="mt-6 grid grid-cols-2 gap-2">
              <button onClick={() => printTicket(lastSale)} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-gray-200 text-sm font-semibold text-ink">
                <Printer className="h-4 w-4" /> Imprimer
              </button>
              <button onClick={() => shareTicket(lastSale)} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-gray-200 text-sm font-semibold text-ink">
                <Share2 className="h-4 w-4" /> Envoyer
              </button>
            </div>
            <button onClick={() => setLastSale(null)} className="mt-2 h-12 w-full rounded-xl bg-wax text-sm font-bold text-ink hover:bg-wax-dark">
              Nouvelle vente
            </button>
          </div>
        </Sheet>
      )}

      {/* Détail d'une vente (liste du jour ou QR code d'un ticket) */}
      {openSale && (
        <Sheet onClose={() => setOpenSale(null)} label={`Ticket ${openSale.reference}`} title={`Ticket ${openSale.reference}`}>
          <div className="space-y-4 px-5 pb-5">
            <p className="text-sm text-gray-500">
              {new Date(openSale.created_at).toLocaleString("fr-FR")} · {openSale.payment_method}
              {openSale.status === "annulée" && <span className="ml-1 font-semibold text-red-600">· annulée</span>}
            </p>
            <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100">
              {(openSale.sale_items ?? []).map((i, k) => (
                <li key={k} className="flex justify-between gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0">{i.quantity} × {i.name}</span>
                  <span className="shrink-0 font-semibold">{formatCurrency(Number(i.total))}</span>
                </li>
              ))}
            </ul>
            <p className="flex items-baseline justify-between">
              <span className="text-sm text-gray-500">Total</span>
              <span className="font-display text-2xl font-bold text-ink">{formatCurrency(Number(openSale.total))}</span>
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => printTicket(openSale)} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-gray-200 text-sm font-semibold text-ink">
                <Printer className="h-4 w-4" /> Réimprimer
              </button>
              <button onClick={() => shareTicket(openSale)} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-gray-200 text-sm font-semibold text-ink">
                <Share2 className="h-4 w-4" /> Envoyer
              </button>
            </div>
            {canWrite && openSale.status === "validée" && (
              <button onClick={() => setCancelTarget(openSale)} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-red-600 hover:bg-red-50">
                <RotateCcw className="h-4 w-4" /> Annuler cette vente
              </button>
            )}
          </div>
        </Sheet>
      )}

      {closingOpen && (
        <ClosingSheet
          sales={sales}
          orgName={org?.name ?? "WiFacture"}
          storeName={currentStore.name}
          paper={settings.paper}
          onCopied={() => toast("Récapitulatif copié")}
          onClose={() => setClosingOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsSheet
          settings={settings}
          onTest={() =>
            printTicket({
              id: "test",
              reference: "TEST",
              total: 1000,
              payment_method: "Espèces",
              status: "validée",
              created_at: new Date().toISOString(),
              sale_items: [{ name: "Article d'essai", quantity: 1, unit_price: 1000, total: 1000 }],
            })
          }
          onSave={(s) => {
            setSettings(s);
            savePosSettings(s);
            setSettingsOpen(false);
            toast("Réglages de la caisse enregistrés");
          }}
          onClose={() => setSettingsOpen(false)}
        />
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

/* ─────────────── Éléments de la caisse ─────────────── */

function Sheet({ onClose, label, title, z = "z-[55]", children }: { onClose: () => void; label: string; title?: string; z?: string; children: React.ReactNode }) {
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
  onClose?: () => void;
}) {
  const { cart, total, method, setMethod, cashGiven, setCashGiven, change, setQty, onCheckout, paying, error, canWrite, onClose } = props;
  const current = METHODS.find((m) => m.id === method)!;
  const missing = change !== null && change < 0;
  return (
    <>
      <div className="flex shrink-0 items-center justify-between gap-3 border-b border-gray-100 px-5 py-4">
        <h2 className="font-display text-lg font-bold text-ink">
          Panier{cart.length > 0 && <span className="ml-1.5 text-sm font-medium text-gray-500">· {cart.reduce((n, l) => n + l.qty, 0)} article(s)</span>}
        </h2>
        {onClose && (
          <button onClick={onClose} className="rounded-full bg-gray-100 p-2" aria-label="Fermer le panier">
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
        {cart.length === 0 ? (
          <p className="py-10 text-center text-sm text-gray-500">Touchez un produit ou scannez son code pour l&apos;ajouter.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {cart.map((l) => (
              <li key={l.product.id} className="flex gap-3 py-3">
                <ProductThumb name={l.product.name} src={l.product.images?.[0]} className="h-12 w-12 shrink-0 rounded-xl !text-sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <p className="min-w-0 text-sm font-semibold leading-snug text-ink">{l.product.name}</p>
                    <p className="shrink-0 whitespace-nowrap text-sm font-bold text-ink">{formatCurrency(l.product.price * l.qty)}</p>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <p className="text-xs text-gray-500">{`${formatCurrency(l.product.price)} l'unité`}</p>
                    <div className="flex items-center rounded-xl border border-gray-200">
                      <button onClick={() => setQty(l.product.id, l.qty - 1)} className="flex h-9 w-10 items-center justify-center text-gray-600" aria-label={l.qty === 1 ? `Retirer ${l.product.name}` : "Retirer un"}>
                        {l.qty === 1 ? <Trash2 className="h-4 w-4 text-red-500" /> : <Minus className="h-4 w-4" />}
                      </button>
                      <span className="w-8 text-center text-sm font-bold tabular-nums">{l.qty}</span>
                      <button
                        onClick={() => setQty(l.product.id, l.qty + 1)}
                        disabled={l.product.track_stock && l.qty >= l.product.stock}
                        className="flex h-9 w-10 items-center justify-center text-gray-600 disabled:text-gray-300"
                        aria-label="Ajouter un"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}

        {cart.length > 0 && (
          <>
            <fieldset className="mt-3 border-t border-dashed border-gray-300 pt-4">
              <legend className="sr-only">Moyen de paiement</legend>
              <p className="mb-2 text-sm font-medium text-gray-600">Moyen de paiement</p>
              <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Moyen de paiement">
                {METHODS.map((m) => {
                  const on = method === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setMethod(m.id)}
                      className={`relative flex h-12 items-center justify-center gap-2 rounded-xl border-2 px-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-1 ${
                        on ? m.selected : "border-gray-200 bg-white text-ink hover:border-gray-300"
                      }`}
                    >
                      <m.icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{m.id}</span>
                      {on && <Check className="absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2" strokeWidth={3} />}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {method === "Espèces" ? (
              <div className="mt-4 space-y-2.5">
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium text-gray-600">Montant reçu du client</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={cashGiven}
                    onChange={(e) => setCashGiven(e.target.value)}
                    placeholder={`${total} (compte exact)`}
                    className="h-12 w-full rounded-xl border border-gray-200 px-3 text-base focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  {cashSuggestions(total).map((amount) => (
                    <button
                      key={amount}
                      type="button"
                      onClick={() => setCashGiven(String(amount))}
                      className={`h-9 rounded-full border px-3 text-xs font-semibold ${
                        Number(cashGiven) === amount ? "border-sky-600 bg-sky-50 text-sky-800" : "border-gray-200 bg-white text-ink"
                      }`}
                    >
                      {amount === total ? "Compte exact" : formatCurrency(amount)}
                    </button>
                  ))}
                </div>
                {change !== null && (
                  <p className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-sm ${missing ? "bg-red-50 text-red-700" : "bg-sky-50 text-sky-900"}`}>
                    <span>{missing ? "Il manque" : "Monnaie à rendre"}</span>
                    <span className="font-display text-lg font-bold">{formatCurrency(Math.abs(change))}</span>
                  </p>
                )}
              </div>
            ) : (
              current.hint && <p className="mt-3 rounded-xl bg-gray-50 px-3 py-2.5 text-xs text-gray-600">{current.hint}</p>
            )}
          </>
        )}
      </div>

      <div className="shrink-0 border-t border-gray-100 bg-white px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        {error && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="mb-3 flex items-baseline justify-between">
          <span className="text-sm text-gray-500">Total à payer</span>
          <span className="font-display text-2xl font-bold text-ink">{formatCurrency(total)}</span>
        </div>
        <button
          onClick={onCheckout}
          disabled={cart.length === 0 || paying || !canWrite || missing}
          className="h-14 w-full rounded-2xl bg-wax text-base font-bold text-ink shadow-sm transition-transform hover:bg-wax-dark active:scale-[0.98] disabled:opacity-40"
        >
          {paying
            ? "Encaissement…"
            : !canWrite
              ? "Lecture seule"
              : missing
                ? "Montant reçu insuffisant"
                : cart.length === 0
                  ? "Panier vide"
                  : `Valider · ${method}`}
        </button>
      </div>
    </>
  );
}

function QuantitySheet(props: {
  product: Product;
  qty: string;
  setQty: (q: string) => void;
  inCart: number;
  onConfirm: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { product: p, qty, setQty, inCart, onConfirm, onRemove, onClose } = props;
  const n = Math.max(0, Math.floor(Number(qty) || 0));
  const max = p.track_stock ? p.stock : Infinity;
  const tooMany = n > max;
  const step = (d: number) => setQty(String(Math.min(Math.max(1, n + d), max)));
  const img = p.images?.[0];
  return (
    <div className="fixed inset-0 z-[55] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={`Quantité de ${p.name}`}>
      <div className="fade-in absolute inset-0 bg-ink/50" onClick={onClose} />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm();
        }}
        className="sheet-up relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5 sm:rounded-3xl"
      >
        <div className="flex items-start gap-3">
          <ProductThumb name={p.name} src={img} className="h-16 w-16 shrink-0 rounded-2xl !text-lg" />
          <div className="min-w-0 flex-1">
            <p className="font-display text-lg font-bold leading-snug text-ink">{p.name}</p>
            <p className="text-sm text-gray-500">
              {`${formatCurrency(p.price)} l'unité`}
              {p.track_stock && <> · <span className={p.stock <= p.min_stock ? "text-amber-700" : ""}>{p.stock} en stock</span></>}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full bg-gray-100 p-2" aria-label="Fermer">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 flex items-center gap-3">
          <button type="button" onClick={() => step(-1)} disabled={n <= 1} className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-gray-200 text-ink disabled:text-gray-300" aria-label="Moins un">
            <Minus className="h-5 w-5" />
          </button>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={Number.isFinite(max) ? max : undefined}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            onFocus={(e) => e.target.select()}
            className={`h-14 min-w-0 flex-1 rounded-2xl border-2 text-center font-display text-2xl font-bold text-ink focus:outline-none ${tooMany ? "border-red-400" : "border-sky-200 focus:border-sky-500"}`}
            aria-label="Quantité"
          />
          <button type="button" onClick={() => step(1)} disabled={n >= max} className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-gray-200 text-ink disabled:text-gray-300" aria-label="Plus un">
            <Plus className="h-5 w-5" />
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {[1, 2, 3, 5, 10].filter((q) => q <= max).map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => setQty(String(q))}
              className={`h-9 min-w-11 rounded-full border px-3 text-sm font-semibold ${n === q ? "border-sky-600 bg-sky-50 text-sky-800" : "border-gray-200 text-ink"}`}
            >
              {q}
            </button>
          ))}
        </div>
        {tooMany && <p className="mt-3 text-sm text-red-600">Il ne reste que {p.stock} en stock.</p>}

        <button
          type="submit"
          disabled={n < 1 || tooMany}
          className="mt-5 flex h-14 w-full items-center justify-between rounded-2xl bg-wax px-5 text-base font-bold text-ink transition-transform hover:bg-wax-dark active:scale-[0.98] disabled:opacity-40"
        >
          <span>{inCart ? "Mettre à jour" : "Ajouter au panier"}</span>
          <span>{formatCurrency(p.price * n)}</span>
        </button>
        {inCart > 0 && (
          <button type="button" onClick={onRemove} className="mt-2 h-11 w-full rounded-xl text-sm font-semibold text-red-600">
            Retirer du panier
          </button>
        )}
      </form>
    </div>
  );
}

function TodaySales({ sales, onOpen }: { sales: Sale[]; onOpen: (s: Sale) => void }) {
  if (sales.length === 0) return null;
  return (
    <section className="pt-4">
      <h2 className="mb-2 font-display text-lg font-bold text-ink">Ventes du jour</h2>
      <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white">
        {sales.map((s) => (
          <li key={s.id}>
            <button onClick={() => onOpen(s)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 active:bg-gray-100">
              <ReceiptText className="h-5 w-5 shrink-0 text-gray-400" />
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-semibold ${s.status === "annulée" ? "text-gray-400 line-through" : "text-ink"}`}>{formatCurrency(Number(s.total))}</p>
                <p className="truncate text-xs text-gray-500">
                  {new Date(s.created_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} · {s.payment_method} ·{" "}
                  {(s.sale_items ?? []).reduce((n, i) => n + i.quantity, 0)} article(s)
                  {s.status === "annulée" && " · annulée"}
                </p>
              </div>
              <span className="shrink-0 text-xs font-semibold text-sky-700">Voir</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ─────────────── Clôture de caisse du jour ─────────────── */

function ClosingSheet({
  sales, orgName, storeName, paper, onCopied, onClose,
}: { sales: Sale[]; orgName: string; storeName: string; paper: "58" | "80"; onCopied: () => void; onClose: () => void }) {
  const valid = sales.filter((s) => s.status === "validée");
  const cancelled = sales.filter((s) => s.status === "annulée");
  const total = valid.reduce((s, x) => s + Number(x.total), 0);
  const byMethod = METHODS.map((m) => {
    const list = valid.filter((s) => s.payment_method === m.id);
    return { method: m.id, count: list.length, amount: list.reduce((s, x) => s + Number(x.total), 0) };
  }).filter((r) => r.count > 0);
  const products = new Map<string, { qty: number; amount: number }>();
  for (const s of valid)
    for (const i of s.sale_items ?? []) {
      const cur = products.get(i.name) ?? { qty: 0, amount: 0 };
      products.set(i.name, { qty: cur.qty + i.quantity, amount: cur.amount + Number(i.total) });
    }
  const top = Array.from(products.entries()).sort((a, b) => b[1].amount - a[1].amount).slice(0, 5);
  const items = valid.reduce((n, s) => n + (s.sale_items ?? []).reduce((k, i) => k + i.quantity, 0), 0);
  const [stamp] = useState(() => new Date());
  const date = stamp.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const time = stamp.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

  const text = [
    `Clôture de caisse — ${orgName}`,
    `${storeName} · ${date} à ${time}`,
    "",
    `Total encaissé : ${fmtF(total)}`,
    `${valid.length} vente(s) · ${items} article(s)`,
    ...byMethod.map((r) => `• ${r.method} : ${fmtF(r.amount)} (${r.count})`),
    cancelled.length ? `Ventes annulées : ${cancelled.length} (${fmtF(cancelled.reduce((s, x) => s + Number(x.total), 0))})` : null,
    top.length ? "\nMeilleures ventes :" : null,
    ...top.map(([name, v]) => `• ${v.qty} × ${name} : ${fmtF(v.amount)}`),
    "",
    "Envoyé depuis WiFacture",
  ]
    .filter((l) => l !== null)
    .join("\n");

  const share = async () => {
    if (await nativeShare({ title: `Clôture de caisse ${storeName}`, text })) return;
    window.open(whatsappShareUrl(text), "_blank", "noopener,noreferrer");
  };
  const print = () =>
    printHtml(
      `<pre style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:${paper === "58" ? 11 : 12}px;white-space:pre-wrap;margin:0">${escapeHtml(text)}</pre>`,
      paper,
    );

  return (
    <Sheet onClose={onClose} label="Clôture de caisse" title="Clôture du jour">
      <div className="space-y-4 px-5 pb-5">
        <p className="text-sm text-gray-500">{storeName} · {date}</p>
        <div className="rounded-2xl bg-sky-900 p-4 text-white">
          <p className="text-xs text-sky-300">Total encaissé</p>
          <p className="font-display text-3xl font-bold">{formatCurrency(total)}</p>
          <p className="mt-1 text-xs text-sky-200">
            {valid.length} vente(s) · {items} article(s){cancelled.length ? ` · ${cancelled.length} annulée(s)` : ""}
          </p>
        </div>
        {byMethod.length > 0 ? (
          <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100">
            {byMethod.map((r) => (
              <li key={r.method} className="flex items-center justify-between px-3 py-2.5 text-sm">
                <span className="text-ink">{r.method} <span className="text-gray-400">· {r.count}</span></span>
                <span className="font-semibold text-ink">{formatCurrency(r.amount)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl bg-gray-50 p-4 text-center text-sm text-gray-500">Aucune vente aujourd&apos;hui dans cette boutique.</p>
        )}
        {top.length > 0 && (
          <div>
            <p className="mb-1.5 text-sm font-semibold text-ink">Meilleures ventes</p>
            <ul className="space-y-1 text-sm">
              {top.map(([name, v]) => (
                <li key={name} className="flex justify-between gap-3">
                  <span className="min-w-0 truncate text-gray-600">{v.qty} × {name}</span>
                  <span className="shrink-0 font-medium text-ink">{formatCurrency(v.amount)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-xs text-gray-500">Envoyez ce récapitulatif à votre responsable par WhatsApp, email ou une autre application.</p>
        <button onClick={share} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 text-sm font-semibold text-white hover:bg-sky-700">
          <Share2 className="h-4 w-4" /> Partager la clôture
        </button>
        <div className="grid grid-cols-4 gap-2">
          <a href={whatsappShareUrl(text)} target="_blank" rel="noreferrer" className="flex h-14 flex-col items-center justify-center gap-1 rounded-xl border border-gray-200 text-[11px] font-semibold text-ink">
            <MessageCircle className="h-4 w-4 text-[#25D366]" /> WhatsApp
          </a>
          <a href={emailShareUrl(`Clôture de caisse ${storeName} — ${date}`, text)} className="flex h-14 flex-col items-center justify-center gap-1 rounded-xl border border-gray-200 text-[11px] font-semibold text-ink">
            <Mail className="h-4 w-4" /> Email
          </a>
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                onCopied();
              } catch {
                /* presse-papiers indisponible */
              }
            }}
            className="flex h-14 flex-col items-center justify-center gap-1 rounded-xl border border-gray-200 text-[11px] font-semibold text-ink"
          >
            <Copy className="h-4 w-4" /> Copier
          </button>
          <button onClick={print} className="flex h-14 flex-col items-center justify-center gap-1 rounded-xl border border-gray-200 text-[11px] font-semibold text-ink">
            <Printer className="h-4 w-4" /> Imprimer
          </button>
        </div>
      </div>
    </Sheet>
  );
}

/* ─────────────── Réglages de la caisse (imprimante, ticket) ─────────────── */

function SettingsSheet({ settings, onSave, onTest, onClose }: { settings: PosSettings; onSave: (s: PosSettings) => void; onTest: () => void; onClose: () => void }) {
  const [s, setS] = useState(settings);
  return (
    <Sheet onClose={onClose} label="Réglages de la caisse" title="Réglages de la caisse">
      <div className="space-y-5 px-5 pb-5">
        <div>
          <p className="mb-2 text-sm font-medium text-gray-700">Largeur du papier de l&apos;imprimante à tickets</p>
          <div className="grid grid-cols-2 gap-2">
            {(["58", "80"] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setS({ ...s, paper: w })}
                aria-pressed={s.paper === w}
                className={`h-12 rounded-xl border-2 text-sm font-semibold ${s.paper === w ? "border-sky-600 bg-sky-50 text-sky-800" : "border-gray-200 text-ink"}`}
              >
                {w} mm {w === "58" ? "(petite)" : "(standard)"}
              </button>
            ))}
          </div>
        </div>
        <label className="flex items-start gap-3">
          <input type="checkbox" checked={s.autoPrint} onChange={(e) => setS({ ...s, autoPrint: e.target.checked })} className="mt-0.5 h-5 w-5 rounded border-gray-300 text-sky-600" />
          <span className="text-sm text-ink">
            Imprimer le ticket automatiquement après chaque vente
            <span className="block text-xs text-gray-500">La fenêtre d&apos;impression s&apos;ouvre dès que la vente est validée.</span>
          </span>
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-gray-700">Message en bas du ticket</span>
          <input
            value={s.footer}
            maxLength={80}
            onChange={(e) => setS({ ...s, footer: e.target.value })}
            className="h-11 w-full rounded-xl border border-gray-200 px-3 text-base focus:border-sky-500 focus:outline-none"
            placeholder="Merci de votre visite"
          />
        </label>
        <div className="rounded-xl bg-gray-50 p-3 text-xs leading-relaxed text-gray-600">
          <p className="font-semibold text-ink">Brancher une imprimante à tickets ou une douchette</p>
          <p className="mt-1">
            Branchez l&apos;imprimante en USB, ou appairez-la en Bluetooth dans les réglages du téléphone ou de l&apos;ordinateur, puis
            choisissez-la dans la fenêtre d&apos;impression. Une douchette (lecteur de codes-barres) USB ou Bluetooth fonctionne sans réglage :
            scannez un produit quand la caisse est ouverte.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onTest} className="flex h-12 items-center justify-center gap-2 rounded-xl border border-gray-200 text-sm font-semibold text-ink">
            <Printer className="h-4 w-4" /> Ticket d&apos;essai
          </button>
          <button type="button" onClick={() => onSave(s)} className="h-12 rounded-xl bg-sky-600 text-sm font-semibold text-white hover:bg-sky-700">
            Enregistrer
          </button>
        </div>
      </div>
    </Sheet>
  );
}
