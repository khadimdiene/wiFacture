"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Search, ShoppingBag, Minus, Plus, Trash2, Printer, CheckCircle2, X, Banknote, Smartphone, CreditCard, RotateCcw, Check,
  ScanLine, Settings2, ClipboardList, Share2, ReceiptText, LockKeyhole, History, Unlock, Download,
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
import { nativeShare, downloadBlob } from "@/lib/share";
import { documentFileName, ticketToPdf } from "@/lib/pdf";
import { useCompanySettings } from "@/lib/company";
import { Sheet } from "@/components/pos/PosSheet";
import {
  OpenSessionSheet, CloseSessionSheet, SessionHistorySheet, type CashSession, type SessionTotals, type TopLine,
} from "@/components/pos/CashSessionSheets";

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
// Ticket de caisse : montant dans la devise de l'entreprise.
const fmtF = (n: number) => formatCurrency(Number(n));

type Tier = "détail" | "gros";
interface CartLine {
  product: Product;
  qty: number;
  tier: Tier;
}

const hasWholesale = (p: Product) => p.wholesale_price != null;
/** Prix unitaire selon le choix Détail / Gros (le serveur applique la même règle). */
const unitPrice = (p: Product, tier: Tier) => (tier === "gros" && p.wholesale_price != null ? Number(p.wholesale_price) : Number(p.price));
const linePrice = (l: CartLine) => unitPrice(l.product, l.tier);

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
  const { company } = useCompanySettings(org?.id);
  const shopName = company?.legal_name || org?.name || "WURE";
  const [ticketBusy, setTicketBusy] = useState<"" | "pdf" | "share">("");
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
  const [picker, setPicker] = useState<{ product: Product; qty: string; tier: Tier } | null>(null);
  const [scanning, setScanning] = useState(false);
  const [openSale, setOpenSale] = useState<Sale | null>(null);
  // Session de caisse : undefined = vérification, null = caisse fermée.
  const [session, setSession] = useState<CashSession | null | undefined>(undefined);
  const [sessionsReady, setSessionsReady] = useState(true);
  const [sessionError, setSessionError] = useState("");
  const [lastClosed, setLastClosed] = useState<CashSession | null>(null);
  const [closing, setClosing] = useState<CashSession | null>(null);
  const [openingSheet, setOpeningSheet] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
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

  /** Ventes de la session ouverte (ou du jour si la base n'a pas encore les sessions). */
  const loadSales = useCallback(
    async (sessionId: string | null) => {
      if (!currentStore) return;
      let q = supabase
        .from("sales")
        .select("id, reference, total, payment_method, status, created_at, sale_items(name, quantity, unit_price, total)")
        .eq("store_id", currentStore.id);
      if (sessionId) q = q.eq("session_id", sessionId);
      else {
        const start = new Date();
        start.setHours(0, 0, 0, 0);
        q = q.gte("created_at", start.toISOString());
      }
      const { data } = await q.order("created_at", { ascending: false });
      setSales((data ?? []) as Sale[]);
    },
    [currentStore],
  );

  const refreshSession = useCallback(async () => {
    if (!currentStore) return;
    const { data, error: err } = await supabase.rpc("pos_current_session", { p_store: currentStore.id });
    if (err) {
      // Base pas encore mise à jour : la caisse fonctionne comme avant (ventes du jour).
      if (err.code === "PGRST202" || err.code === "42883" || /function/i.test(err.message)) {
        setSessionsReady(false);
        setSession(null);
        setSessionError("");
        loadSales(null);
      } else {
        setSessionError(friendlyError(err.message));
      }
      return;
    }
    setSessionsReady(true);
    setSessionError("");
    const s = (data ?? null) as CashSession | null;
    setSession(s);
    if (s) loadSales(s.id);
    else {
      setSales([]);
      const h = await supabase.rpc("pos_session_history", { p_store: currentStore.id, p_limit: 1 });
      setLastClosed(((h.data ?? []) as CashSession[])[0] ?? null);
    }
  }, [currentStore, loadSales]);

  useEffect(() => {
    setCart([]);
    setLoading(true);
    setSession(undefined);
    loadProducts();
    refreshSession();
  }, [loadProducts, refreshSession]);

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
  const total = cart.reduce((s, l) => s + linePrice(l) * l.qty, 0);
  const itemsCount = cart.reduce((s, l) => s + l.qty, 0);
  const change = method === "Espèces" && cashGiven ? Number(cashGiven) - total : null;
  const validSales = sales.filter((s) => s.status === "validée");
  const todayTotal = validSales.reduce((s, x) => s + Number(x.total), 0);
  const cashClosed = sessionsReady && session === null && !sessionError;

  // Totaux en direct de la session (mêmes règles que la base) et meilleures ventes.
  const liveTotals = useMemo<SessionTotals>(() => {
    const ok = sales.filter((s) => s.status === "validée");
    const ko = sales.filter((s) => s.status === "annulée");
    const by: SessionTotals["by_method"] = {};
    for (const s of ok) {
      const cur = by[s.payment_method] ?? { count: 0, amount: 0 };
      by[s.payment_method] = { count: cur.count + 1, amount: cur.amount + Number(s.total) };
    }
    return {
      sales_count: ok.length,
      total: ok.reduce((n, s) => n + Number(s.total), 0),
      cancelled_count: ko.length,
      cancelled_total: ko.reduce((n, s) => n + Number(s.total), 0),
      by_method: by,
      items_count: ok.reduce((n, s) => n + (s.sale_items ?? []).reduce((k, i) => k + i.quantity, 0), 0),
    };
  }, [sales]);
  const topProducts = useMemo<TopLine[]>(() => {
    const map = new Map<string, TopLine>();
    for (const s of sales)
      if (s.status === "validée")
        for (const i of s.sale_items ?? []) {
          const cur = map.get(i.name) ?? { name: i.name, qty: 0, amount: 0 };
          map.set(i.name, { ...cur, qty: cur.qty + i.quantity, amount: cur.amount + Number(i.total) });
        }
    return Array.from(map.values()).sort((a, b) => b.amount - a.amount).slice(0, 5);
  }, [sales]);

  const openSession = async (float: number) => {
    if (!currentStore) return false;
    const { data, error: err } = await supabase.rpc("pos_open_session", { p_store: currentStore.id, p_float: float });
    if (err) {
      toast(`Ouverture impossible : ${friendlyError(err.message)}`, "error");
      refreshSession();
      return false;
    }
    setSession({ ...(data as CashSession), totals: null });
    setSales([]);
    toast(float ? `Caisse ouverte avec ${formatCurrency(float)} de fond de caisse` : "Caisse ouverte : nouvelle session");
    refreshSession();
    return true;
  };

  const closeSession = async (counted: number | null, note: string) => {
    if (!session) return null;
    const { data, error: err } = await supabase.rpc("pos_close_session", { p_session: session.id, p_counted: counted, p_note: note || null });
    if (err) {
      toast(`Fermeture impossible : ${friendlyError(err.message)}`, "error");
      return null;
    }
    const closed = data as CashSession;
    const gap = closed?.counted_cash != null && closed?.expected_cash != null ? Number(closed.counted_cash) - Number(closed.expected_cash) : null;
    toast(
      gap === null
        ? "Caisse fermée : la session est terminée"
        : gap === 0
          ? "Caisse fermée : la caisse est juste"
          : gap < 0
            ? `Caisse fermée : il manque ${formatCurrency(-gap)}`
            : `Caisse fermée : ${formatCurrency(gap)} en trop`,
      gap !== null && gap < 0 ? "info" : "success",
    );
    setSession(null);
    setSales([]);
    setLastClosed(closed);
    setCart([]);
    return closed;
  };

  /** Ouvre la fermeture (ou le point du jour si la base n'a pas les sessions). */
  const startClosing = () => {
    if (session) return setClosing(session);
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    setClosing({ id: "", status: "ouverte", opened_at: start.toISOString(), opening_float: 0, counted_cash: null, expected_cash: null, totals: null, note: null });
  };

  /** Toucher un produit ouvre le choix de la quantité (pas d'ajout involontaire en double). */
  const openPicker = (p: Product) => {
    const inCart = qtyInCart(p.id);
    if (!inCart && p.track_stock && p.stock <= 0) return toast(`« ${p.name} » est en rupture de stock`, "error");
    const line = cart.find((l) => l.product.id === p.id);
    setPicker({ product: p, qty: String(inCart || 1), tier: line?.tier ?? "détail" });
  };
  const confirmPicker = () => {
    if (!picker) return;
    const p = picker.product;
    const qty = Math.floor(Number(picker.qty));
    if (!Number.isFinite(qty) || qty < 1) return toast("Indiquez une quantité d'au moins 1", "error");
    if (p.track_stock && qty > p.stock) return toast(`Stock insuffisant : il reste ${p.stock} « ${p.name} »`, "error");
    const had = qtyInCart(p.id);
    const tier: Tier = hasWholesale(p) ? picker.tier : "détail";
    setCart((c) => (had ? c.map((l) => (l.product.id === p.id ? { ...l, qty, tier } : l)) : [...c, { product: p, qty, tier }]));
    setPicker(null);
    const label = tier === "gros" ? " (prix de gros)" : "";
    toast(had ? `Mis à jour : ${qty} × ${p.name}${label}` : `Ajouté au panier : ${qty} × ${p.name}${label}`);
  };
  const removeFromPicker = () => {
    if (!picker) return;
    setCart((c) => c.filter((l) => l.product.id !== picker.product.id));
    toast(`« ${picker.product.name} » retiré du panier`);
    setPicker(null);
  };
  const setTier = (id: string, tier: Tier) => setCart((c) => c.map((l) => (l.product.id === id ? { ...l, tier } : l)));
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
      // QR code d'un ticket WURE : on retrouve la vente (réimpression, annulation).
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
        setPicker({ product: found, qty: String(inCart || 1), tier: cart.find((l) => l.product.id === found.id)?.tier ?? "détail" });
        return;
      }
      // Pas de code exact : c'était sans doute une recherche par nom.
      const byName = products.filter((p) => matches(p, code));
      setSearch(code);
      if (byName.length === 0) toast(`Aucun produit pour « ${code} ». Vérifiez le nom ou ajoutez son code dans le stock.`, "error");
    },
    [products, cart, toast],
  );
  useScannerInput(handleCode, !picker && !cartOpen && !scanning && !cashClosed && !closing && !openingSheet && !historyOpen);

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
        <p style="text-align:center;font-size:${narrow ? 14 : 16}px;font-weight:bold;margin:0">${escapeHtml(shopName)}</p>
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
        <p style="text-align:center;font-size:9px;margin:2px 0 0">WURE</p>
      </div>`;
    },
    [shopName, currentStore?.name, settings.paper, settings.footer],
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

  /** Le ticket en PDF (largeur du rouleau choisi), au nom de l'entreprise. */
  const ticketFile = async (sale: Sale) => {
    const blob = await ticketToPdf(await ticketHtml(sale), settings.paper);
    return new File([blob], `${documentFileName(shopName, "Ticket", sale.reference)}.pdf`, { type: "application/pdf" });
  };

  const downloadTicket = async (sale: Sale) => {
    setTicketBusy("pdf");
    try {
      const file = await ticketFile(sale);
      downloadBlob(file, file.name);
      toast("Ticket PDF téléchargé");
    } catch (err) {
      console.error("Ticket PDF", err);
      toast("Le PDF du ticket n'a pas pu être créé. Utilisez « Imprimer » puis « Enregistrer en PDF ».", "error");
    } finally {
      setTicketBusy("");
    }
  };

  /** Envoi du PDF lui-même (WhatsApp, email…) ; sur ordinateur, le PDF est téléchargé pour être joint. */
  const shareTicket = async (sale: Sale) => {
    setTicketBusy("share");
    try {
      const file = await ticketFile(sale);
      if (!(await nativeShare({ files: [file], title: `Ticket ${sale.reference}` }))) {
        downloadBlob(file, file.name);
        toast("Ticket PDF téléchargé : joignez-le à votre message WhatsApp ou email");
      }
    } catch (err) {
      console.error("Ticket PDF", err);
      toast("Le PDF du ticket n'a pas pu être créé. Utilisez « Imprimer » puis « Enregistrer en PDF ».", "error");
    } finally {
      setTicketBusy("");
    }
  };

  const ticketActions = (sale: Sale, printLabel: string) => (
    <div className="grid grid-cols-3 gap-2">
      <button onClick={() => printTicket(sale)} className="flex h-12 flex-col items-center justify-center rounded-xl border border-gray-200 text-xs font-semibold text-ink sm:flex-row sm:gap-2 sm:text-sm">
        <Printer className="h-4 w-4" /> {printLabel}
      </button>
      <button onClick={() => downloadTicket(sale)} disabled={!!ticketBusy} className="flex h-12 flex-col items-center justify-center rounded-xl border border-gray-200 text-xs font-semibold text-ink disabled:opacity-60 sm:flex-row sm:gap-2 sm:text-sm">
        <Download className="h-4 w-4" /> {ticketBusy === "pdf" ? "Création…" : "PDF"}
      </button>
      <button onClick={() => shareTicket(sale)} disabled={!!ticketBusy} className="flex h-12 flex-col items-center justify-center rounded-xl bg-sky-600 text-xs font-semibold text-white disabled:opacity-60 sm:flex-row sm:gap-2 sm:text-sm">
        <Share2 className="h-4 w-4" /> {ticketBusy === "share" ? "Préparation…" : "Envoyer"}
      </button>
    </div>
  );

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
        p_items: cart.map((l) => ({ product_id: l.product.id, quantity: l.qty, ...(l.tier === "gros" ? { tier: "gros" } : {}) })),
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
    const saved = data as Sale;
    // Montant confirmé par le serveur (c'est lui qui applique les prix).
    toast(`Vente enregistrée : ${formatCurrency(Number(saved.total ?? total))} en ${method}`);
    const sale: Sale = {
      ...saved,
      sale_items: cart.map((l) => ({
        name: l.tier === "gros" ? `${l.product.name} (gros)` : l.product.name,
        quantity: l.qty,
        unit_price: linePrice(l),
        total: linePrice(l) * l.qty,
      })),
    };
    setLastSale(sale);
    setCart([]);
    setCashGiven("");
    setCartOpen(false);
    if (settings.autoPrint) printTicket(sale);
    loadProducts();
    refreshSession();
  };

  const cancelSale = async () => {
    if (!cancelTarget) return;
    const { error: err } = await supabase.rpc("pos_cancel_sale", { p_sale_id: cancelTarget.id });
    setCancelTarget(null);
    setOpenSale(null);
    if (err) return toast(`Annulation échouée : ${friendlyError(err.message)}`, "error");
    toast("Vente annulée, articles remis en stock");
    loadProducts();
    refreshSession();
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
    setTier,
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
              <span className="flex flex-col">
                <span className="font-display text-base font-bold text-ink">{formatCurrency(p.price)}</span>
                {hasWholesale(p) && <span className="text-[11px] font-medium text-gray-500">Gros {formatCurrency(Number(p.wholesale_price))}</span>}
              </span>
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
        <div className={`flex items-center gap-2 rounded-2xl px-4 py-3 text-white ${cashClosed ? "bg-ink" : "bg-sky-900"}`}>
          <div className="min-w-0 flex-1">
            {cashClosed ? (
              <>
                <p className="truncate text-xs text-white/60">{currentStore.name}</p>
                <p className="flex items-center gap-1.5 whitespace-nowrap font-display text-lg font-bold"><LockKeyhole className="h-4 w-4 shrink-0" /> Caisse fermée</p>
              </>
            ) : (
              <>
                <p className="truncate text-xs text-sky-300">
                  <span className="hidden sm:inline">{currentStore.name} · </span>
                  {session ? `Ouverte à ${new Date(session.opened_at).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : "aujourd'hui"} · {validSales.length} vente(s)
                </p>
                <p className="font-display text-xl font-bold">{session === undefined && sessionsReady ? "…" : formatCurrency(todayTotal)}</p>
              </>
            )}
          </div>
          {cashClosed ? (
            canWrite && (
              <button onClick={() => setOpeningSheet(true)} className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-wax px-3 text-sm font-bold text-ink hover:bg-wax-dark">
                <Unlock className="h-4 w-4" /> Ouvrir
              </button>
            )
          ) : (
            session !== undefined && (
              <button onClick={startClosing} className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-white/15 px-3 text-sm font-semibold hover:bg-white/25">
                {session ? <LockKeyhole className="h-4 w-4" /> : <ClipboardList className="h-4 w-4" />} {session ? "Fermer" : "Clôture"}
              </button>
            )
          )}
          {sessionsReady && (
            <button onClick={() => setHistoryOpen(true)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25" aria-label="Historique des fermetures de caisse">
              <History className="h-4 w-4" />
            </button>
          )}
          <button onClick={() => setSettingsOpen(true)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25" aria-label="Réglages de la caisse">
            <Settings2 className="h-4 w-4" />
          </button>
        </div>

        {sessionError && (
          <p className="flex items-center justify-between gap-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
            <span>État de la caisse introuvable : {sessionError}</span>
            <button onClick={refreshSession} className="shrink-0 font-semibold underline">Réessayer</button>
          </p>
        )}

        {cashClosed ? (
          <div className="rounded-2xl border border-gray-200 bg-white px-5 py-8 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-gray-100">
              <LockKeyhole className="h-6 w-6 text-ink" />
            </span>
            <h2 className="mt-3 font-display text-xl font-bold text-ink">La caisse est fermée</h2>
            <p className="mx-auto mt-1 max-w-xs text-sm text-gray-500">
              {lastClosed?.closed_at
                ? `Dernière fermeture le ${new Date(lastClosed.closed_at).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} : ${formatCurrency(Number(lastClosed.totals?.total ?? 0))} encaissés.`
                : "Ouvrez la caisse pour commencer une session de ventes."}
            </p>
            {canWrite ? (
              <button onClick={() => setOpeningSheet(true)} className="mx-auto mt-5 flex h-12 items-center justify-center gap-2 rounded-xl bg-wax px-6 text-sm font-bold text-ink hover:bg-wax-dark">
                <Unlock className="h-4 w-4" /> Ouvrir une nouvelle session
              </button>
            ) : (
              <p className="mt-4 text-sm font-medium text-ink">Demandez à un responsable d&apos;ouvrir la caisse.</p>
            )}
            <button onClick={() => setHistoryOpen(true)} className="mx-auto mt-2 flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-sky-700 hover:bg-sky-50">
              <History className="h-4 w-4" /> Voir les fermetures
            </button>
          </div>
        ) : (
        <>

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

        <TodaySales sales={sales} onOpen={setOpenSale} title={session ? "Ventes de la session" : "Ventes du jour"} />
        </>
        )}
      </section>

      {/* Panier — colonne fixe sur ordinateur */}
      <aside className={cashClosed ? "hidden" : "hidden lg:block"}>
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
          tier={picker.tier}
          setTier={(t) => setPicker((pk) => (pk ? { ...pk, tier: t } : pk))}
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
            <div className="mt-6">{ticketActions(lastSale, "Imprimer")}</div>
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
            <TicketPreview sale={openSale} render={ticketHtml} />
            {ticketActions(openSale, "Réimprimer")}
            {canWrite && openSale.status === "validée" && (
              <button onClick={() => setCancelTarget(openSale)} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-red-600 hover:bg-red-50">
                <RotateCcw className="h-4 w-4" /> Annuler cette vente
              </button>
            )}
          </div>
        </Sheet>
      )}

      {closing && (
        <CloseSessionSheet
          session={closing}
          liveTotals={liveTotals}
          top={topProducts}
          orgName={org?.name ?? "WURE"}
          storeName={currentStore.name}
          paper={settings.paper}
          canWrite={canWrite}
          onValidate={closing.id ? closeSession : null}
          onNewSession={() => {
            setClosing(null);
            setOpeningSheet(true);
          }}
          onCopied={() => toast("Récapitulatif copié")}
          onClose={() => setClosing(null)}
        />
      )}

      {openingSheet && (
        <OpenSessionSheet
          storeName={currentStore.name}
          suggested={lastClosed?.counted_cash ?? null}
          onOpen={openSession}
          onClose={() => setOpeningSheet(false)}
        />
      )}

      {historyOpen && (
        <SessionHistorySheet
          storeId={currentStore.id}
          orgName={org?.name ?? "WURE"}
          storeName={currentStore.name}
          paper={settings.paper}
          onCopied={() => toast("Récapitulatif copié")}
          onClose={() => setHistoryOpen(false)}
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

function CartPanel(props: {
  cart: CartLine[];
  total: number;
  method: Method;
  setMethod: (m: Method) => void;
  cashGiven: string;
  setCashGiven: (v: string) => void;
  change: number | null;
  setQty: (id: string, q: number) => void;
  setTier: (id: string, t: Tier) => void;
  onCheckout: () => void;
  paying: boolean;
  error: string;
  canWrite: boolean;
  onClose?: () => void;
}) {
  const { cart, total, method, setMethod, cashGiven, setCashGiven, change, setQty, setTier, onCheckout, paying, error, canWrite, onClose } = props;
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
                    <p className="min-w-0 text-sm font-semibold leading-snug text-ink">
                      {l.product.name}
                      {l.tier === "gros" && <span className="ml-1.5 rounded-full bg-wax-light px-1.5 py-0.5 align-middle text-[10px] font-bold text-amber-900">Gros</span>}
                    </p>
                    <p className="shrink-0 whitespace-nowrap text-sm font-bold text-ink">{formatCurrency(linePrice(l) * l.qty)}</p>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    {hasWholesale(l.product) ? (
                      <button
                        onClick={() => setTier(l.product.id, l.tier === "gros" ? "détail" : "gros")}
                        className="text-left text-xs text-gray-500 underline decoration-dotted underline-offset-2"
                        aria-label={`Passer au prix ${l.tier === "gros" ? "de détail" : "de gros"}`}
                      >
                        {`${formatCurrency(linePrice(l))} l'unité`} · {l.tier === "gros" ? "passer au détail" : "passer en gros"}
                      </button>
                    ) : (
                      <p className="text-xs text-gray-500">{`${formatCurrency(linePrice(l))} l'unité`}</p>
                    )}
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
  tier: Tier;
  setTier: (t: Tier) => void;
  inCart: number;
  onConfirm: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { product: p, qty, setQty, tier, setTier, inCart, onConfirm, onRemove, onClose } = props;
  const price = unitPrice(p, tier);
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
              {`${formatCurrency(price)} l'unité`}
              {p.track_stock && <> · <span className={p.stock <= p.min_stock ? "text-amber-700" : ""}>{p.stock} en stock</span></>}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full bg-gray-100 p-2" aria-label="Fermer">
            <X className="h-5 w-5" />
          </button>
        </div>

        {hasWholesale(p) && (
          <div className="mt-5 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Prix">
            {(["détail", "gros"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={tier === t}
                onClick={() => setTier(t)}
                className={`rounded-2xl border-2 px-3 py-2.5 text-left ${tier === t ? "border-sky-700 bg-sky-700 text-white" : "border-gray-200 bg-white text-ink"}`}
              >
                <span className={`block text-xs font-semibold ${tier === t ? "text-white/80" : "text-gray-500"}`}>{t === "gros" ? "Prix de gros" : "Prix de détail"}</span>
                <span className="block font-display text-base font-bold">{formatCurrency(unitPrice(p, t))}</span>
              </button>
            ))}
          </div>
        )}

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
          <span>{formatCurrency(price * n)}</span>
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

function TodaySales({ sales, onOpen, title }: { sales: Sale[]; onOpen: (s: Sale) => void; title: string }) {
  if (sales.length === 0) return null;
  return (
    <section className="pt-4">
      <h2 className="mb-2 font-display text-lg font-bold text-ink">{title}</h2>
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

/** Aperçu du ticket tel qu'il sera imprimé ou envoyé en PDF. */
function TicketPreview({ sale, render }: { sale: Sale; render: (s: Sale) => Promise<string> }) {
  const key = `${sale.id}|${sale.status}`;
  const [ticket, setTicket] = useState<{ key: string; html: string } | null>(null);
  useEffect(() => {
    let alive = true;
    render(sale).then((html) => alive && setTicket({ key: `${sale.id}|${sale.status}`, html }));
    return () => {
      alive = false;
    };
  }, [sale, render]);
  if (!ticket || ticket.key !== key) return <div className="skeleton mx-auto h-72 w-full max-w-[302px] rounded-lg" />;
  return (
    <div className="rounded-xl bg-gray-100 p-3">
      <div
        className="mx-auto max-h-[46dvh] w-full max-w-[302px] overflow-y-auto overscroll-contain bg-white px-3 py-3 text-black shadow-md"
        // HTML du ticket fabriqué par la caisse : les textes y sont déjà échappés.
        dangerouslySetInnerHTML={{ __html: ticket.html }}
      />
    </div>
  );
}
