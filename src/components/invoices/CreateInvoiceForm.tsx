"use client";

import { useState, useEffect, useCallback } from "react";
import { FitToWidth, InvoicePreview } from "@/components/invoices/InvoicePreview";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Label } from "@/components/ui/Label";
import { Select } from "@/components/ui/Select";
import { DatePicker } from "@/components/ui/DatePicker";
import { Plus, Trash2, Send, Eye, EyeOff, AlertTriangle, Printer, Palette, Save } from "lucide-react";
import Link from "next/link";
import { ProductNameField, type CatalogProduct } from "@/components/invoices/ProductNameField";
import { ClientField, createClient, findClientByName, type ClientOption } from "@/components/clients/ClientField";
import { companyVatRate, formatRate, useCompanySettings } from "@/lib/company";
import { printHtml } from "@/lib/print";
import { documentFileName } from "@/lib/pdf";
import { formatCurrency } from "@/lib/utils";
import { format } from "date-fns";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { friendlyError, useOrg } from "@/lib/org-context";
import { useToast } from "@/components/ui/Toast";

export interface InvoiceItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
  /** Produit du stock choisi dans la liste : la facture le retire du stock. */
  productId?: string | null;
}

export function CreateInvoiceForm({ initialData }: { initialData?: any }) {
  const toast = useToast();
  const router = useRouter();
  const { org, currentStore, stores, allStores } = useOrg();
  // Boutique du document : celle de la facture modifiée, sinon la boutique en cours (au choix en vue « Toutes les boutiques »).
  const [storeChoice, setStoreChoice] = useState<string>(initialData?.storeId || "");
  const docStoreId: string | null = storeChoice || currentStore?.id || stores[0]?.id || null;
  const { company, ready: companyReady } = useCompanySettings(org?.id);
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  
  const [clients, setClients] = useState<any[]>([]);
  const [clientId, setClientId] = useState(initialData?.clientId || "");
  // Texte tapé dans le champ Client (null = on affiche le client choisi).
  const [clientQuery, setClientQuery] = useState<string | null>(null);
  const [documentType, setDocumentType] = useState(initialData?.documentType || "Facture");
  const [date, setDate] = useState<Date | undefined>(initialData?.date ? new Date(initialData.date) : new Date());
  const [dueDate, setDueDate] = useState<Date | undefined>(initialData?.dueDate ? new Date(initialData.dueDate) : undefined);
  const [reference, setReference] = useState(initialData?.reference || `INV-${Date.now().toString().slice(-6)}`);
  const [items, setItems] = useState<InvoiceItem[]>(initialData?.items || []);
  
  const [showPreviewMobile, setShowPreviewMobile] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [showUnsavedModal, setShowUnsavedModal] = useState(false);
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // TVA de ce document : null = réglage de l'entreprise (ou celui de la facture modifiée).
  const [vatChoice, setVatChoice] = useState<boolean | null>(null);

  useEffect(() => {
    const fetchClients = async () => {
      const { data } = await supabase.from("clients").select("*").order("name");
      if (data) setClients(data);
    };
    fetchClients();
  }, []);

  // Produits du stock, proposés dans le champ « Nom de l'article ».
  useEffect(() => {
    // « * » : inclut le prix de gros quand la base l'a (sans erreur sinon).
    let q = supabase.from("products").select("*").eq("is_active", true).order("name").limit(1000);
    if (docStoreId) q = q.eq("store_id", docStoreId);
    q.then(({ data }) => {
      const seen = new Set<string>();
      const list: CatalogProduct[] = [];
      for (const p of (data ?? []) as (CatalogProduct & { store_id: string; wholesale_price?: number | null })[]) {
        const key = p.name.trim().toLowerCase() + "|" + p.price + "|" + (p.wholesale_price ?? "");
        if (seen.has(key)) continue;
        seen.add(key);
        const base = { id: p.id, name: p.name, stock: p.stock, track_stock: p.track_stock, category: p.category };
        if (p.wholesale_price != null) {
          // Deux prix : on propose les deux dans la liste.
          list.push({ ...base, price: Number(p.price) || 0, tier: "Détail" });
          list.push({ ...base, id: `${p.id}:gros`, price: Number(p.wholesale_price) || 0, tier: "Gros" });
        } else {
          list.push({ ...base, price: Number(p.price) || 0 });
        }
      }
      setProducts(list);
    });
  }, [docStoreId]);

  useEffect(() => {
    if (clientId || clientQuery || dueDate || items.length > 0) setIsDirty(true);
  }, [clientId, clientQuery, dueDate, items]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  const handleNavigate = useCallback((path: string) => {
    if (isDirty) {
      setPendingNavigation(path);
      setShowUnsavedModal(true);
    } else {
      router.push(path);
    }
  }, [isDirty, router]);

  const confirmNavigation = () => {
    setIsDirty(false);
    setShowUnsavedModal(false);
    if (pendingNavigation) router.push(pendingNavigation);
  };

  const subtotal = items.reduce((acc, item) => acc + (item.total || 0), 0);
  // Facture modifiée : on garde son taux d'origine ; sinon le taux des paramètres.
  const initialTax = Number(initialData?.taxAmount) || 0;
  const initialSub = Number(initialData?.subtotal) || 0;
  const initialRate = initialTax > 0 && initialSub > 0 ? Math.round((initialTax / initialSub) * 1000) / 10 : 0;
  const vatOn = vatChoice ?? (initialData?.id ? initialTax > 0 : company?.vat_enabled === true);
  const vatRate = initialRate || companyVatRate(company);
  const taxAmount = vatOn ? Math.round((subtotal * vatRate) / 100) : 0;
  const totalAmount = subtotal + taxAmount;

  const handleAddItem = () => {
    setItems([...items, { id: Date.now().toString(), description: "", quantity: 1, unitPrice: 0, total: 0 }]);
  };

  const handleRemoveItem = (id: string) => {
    setItems(items.filter(item => item.id !== id));
  };

  const pickProduct = (id: string, p: CatalogProduct) => {
    setItems((list) =>
      list.map((item) =>
        item.id === id
          ? { ...item, productId: p.id.split(":")[0], description: p.name, unitPrice: p.price, quantity: item.quantity || 1, total: Math.round((item.quantity || 1) * p.price) }
          : item,
      ),
    );
  };

  const handleItemChange = (id: string, field: keyof InvoiceItem, value: string | number) => {
    setItems(items.map(item => {
      if (item.id === id) {
        const updatedItem = { ...item, [field]: value };
        // Nom changé à la main : la ligne n'est plus liée au produit du stock.
        if (field === "description" && value !== item.description) updatedItem.productId = null;
        if (field === "quantity" || field === "unitPrice") {
          updatedItem.total = Math.round((Number(updatedItem.quantity) || 0) * (Number(updatedItem.unitPrice) || 0));
        }
        return updatedItem;
      }
      return item;
    }));
  };

  const selectedClient = clients.find(c => c.id === clientId);
  const clientText = clientQuery ?? selectedClient?.name ?? "";

  const addClient = (c: ClientOption) => {
    setClients((list) => [...list.filter((x) => x.id !== c.id), c].sort((a, b) => a.name.localeCompare(b.name, "fr")));
    setClientId(c.id);
    setClientQuery(null);
  };

  const saveInvoice = async (status: string) => {
    // Nom tapé sans choisir dans la liste : client existant du même nom, sinon il est créé.
    let client = selectedClient as ClientOption | undefined;
    const typed = (clientQuery ?? "").trim();
    if (!client && typed) {
      client = findClientByName(clients, typed) ?? undefined;
      if (!client) {
        try {
          client = await createClient({ name: typed });
          toast(`Client « ${client.name} » ajouté à vos clients`);
        } catch (err) {
          toast(`Client non créé : ${err instanceof Error ? err.message : String(err)}`, "error");
          return;
        }
      }
      addClient(client);
    }
    if (!client) {
      toast("Choisissez un client ou tapez le nom d'un nouveau client.", "error");
      return;
    }
    setIsSaving(true);
    
    const invoicePayload = {
      reference,
      document_type: documentType,
      client_id: client.id,
      customer: client.name,
      amount: totalAmount,
      subtotal,
      tax_amount: taxAmount,
      status,
      date,
      due_date: dueDate || null,
      items,
      ...(docStoreId ? { store_id: docStoreId } : {}),
    };
    // Base pas encore mise à jour (colonne store_id absente) : on enregistre sans la boutique.
    const noStore = (e: { message?: string } | null) => !!e?.message?.includes("store_id");
    const { store_id: _ignored, ...payloadWithoutStore } = invoicePayload as typeof invoicePayload & { store_id?: string };
    void _ignored;

    if (initialData?.id) {
      let { error } = await supabase.from("invoices").update(invoicePayload).eq("id", initialData.id);
      if (noStore(error)) ({ error } = await supabase.from("invoices").update(payloadWithoutStore).eq("id", initialData.id));
      if (error) {
        if (error.code === '23505') {
          toast("Erreur : Ce numéro de document existe déjà. Veuillez utiliser une référence unique pour éviter les doublons.", "error");
        } else {
          toast(friendlyError(error.message), "error");
        }
      } else {
        setIsDirty(false);
        router.push(`/invoices/${initialData.id}`);
      }
    } else {
      let { data, error } = await supabase.from("invoices").insert([invoicePayload]).select().single();
      if (noStore(error)) ({ data, error } = await supabase.from("invoices").insert([payloadWithoutStore]).select().single());
      if (error) {
        if (error.code === '23505') {
          toast("Erreur : Ce numéro de document existe déjà. Veuillez utiliser une référence unique pour éviter les doublons.", "error");
        } else {
          toast(friendlyError(error.message), "error");
        }
      } else if (data) {
        setIsDirty(false);
        toast(`Document ${reference} enregistré : envoyez-le ou imprimez-le ci-dessous`);
        router.push(`/invoices/${data.id}`);
      }
    }
    setIsSaving(false);
  };

  const invoiceData = {
    clientId,
    date: date ? format(date, "yyyy-MM-dd") : undefined,
    dueDate: dueDate ? format(dueDate, "yyyy-MM-dd") : undefined,
    items,
    subtotal,
    taxAmount,
    amount: totalAmount,
    status: initialData?.status || "brouillon",
    reference,
    documentType
  };

  // Imprime uniquement la feuille A4 (et non toute la page de l'application).
  const printPreview = () => {
    const el = document.getElementById("invoice-preview-container")?.firstElementChild as HTMLElement | null;
    if (el) printHtml(el.outerHTML, "a4", documentFileName(company?.legal_name || org?.name || "", documentType, reference));
  };

  // « Enregistrer » garde le statut d'un document déjà validé (payée, envoyée…) ; un nouveau document passe « Envoyée ».
  const saveStatus: string = initialData?.status && initialData.status !== "brouillon" ? initialData.status : "envoyée";
  const docLabel = documentType === "Facture" ? "la facture" : documentType === "Devis" ? "le devis" : "le bon de commande";

  const needsBranding = companyReady && !company?.logo_url && !company?.brand_color;

  return (
    <div className="flex flex-col lg:flex-row gap-6 lg:h-[calc(100vh-140px)]">
      {/* Unsaved Changes Modal */}
      {showUnsavedModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center">
          <div className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm" onClick={() => setShowUnsavedModal(false)} />
          <div className="relative z-[101] w-full max-w-sm bg-white rounded-xl shadow-2xl p-6 m-4">
            <div className="flex flex-col items-center text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center text-amber-600">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-gray-900">Modifications non enregistrées</h3>
                <p className="text-sm text-gray-500 mt-2">Si vous quittez cette page, toutes les données saisies seront perdues.</p>
              </div>
              <div className="flex flex-col sm:flex-row w-full gap-3 mt-4">
                <Button variant="outline" className="w-full text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700" onClick={() => setShowUnsavedModal(false)}>
                  Non, Rester
                </Button>
                <Button className="w-full bg-green-600 hover:bg-green-700 text-white" onClick={confirmNavigation}>
                  Oui, Quitter
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Toggle */}
      <div className="lg:hidden flex justify-end">
        <Button variant="outline" onClick={() => setShowPreviewMobile(!showPreviewMobile)} className="gap-2">
          {showPreviewMobile ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          {showPreviewMobile ? "Masquer l'aperçu" : "Voir l'aperçu"}
        </Button>
      </div>

      {/* LEFT PANE: Form */}
      <div className={`w-full lg:w-1/2 flex flex-col bg-white border border-gray-200 rounded-xl shadow-sm lg:overflow-hidden ${showPreviewMobile ? 'hidden lg:flex' : 'flex'}`}>
        
        {/* Title & Mobile Preview Toggle */}
        <div className="p-6 border-b border-gray-100">
          <div className="flex justify-between items-start mb-4">
            <div>
              <h2 className="text-xl font-bold text-gray-900">Créer un document</h2>
              <p className="text-sm text-gray-500">Créez une nouvelle facture, devis ou bon de commande et envoyez-le instantanément.</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor="doc-type" className="text-sm text-gray-500">Type de document</Label>
            <Select id="doc-type" value={documentType} onChange={(e) => setDocumentType(e.target.value)} className="h-9 w-auto min-w-[11rem] text-sm">
              <option value="Facture">Facture</option>
              <option value="Devis">Devis</option>
              <option value="Bon de commande">Bon de commande</option>
            </Select>
            {(allStores || (initialData?.storeId && stores.length > 1)) && (
              <>
                <Label htmlFor="doc-store" className="ml-2 text-sm text-gray-500">Boutique</Label>
                <Select id="doc-store" value={docStoreId ?? ""} onChange={(e) => setStoreChoice(e.target.value)} className="h-9 w-auto min-w-[10rem] text-sm">
                  {stores.map((st) => (
                    <option key={st.id} value={st.id}>{st.name}</option>
                  ))}
                </Select>
              </>
            )}
          </div>
          {needsBranding && (
            <Link
              href="/settings?tab=company"
              className="mt-3 flex items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900"
            >
              <Palette className="h-5 w-5 shrink-0 text-sky-700" />
              <span className="min-w-0 flex-1">
                <b>Personnalisez vos factures</b> : ajoutez votre logo, elles prendront sa couleur. Vous pouvez aussi choisir une couleur.
              </span>
              <span className="shrink-0 font-semibold underline">Paramètres</span>
            </Link>
          )}
        </div>

        <div className="p-6 overflow-y-auto flex-grow space-y-8 scrollbar-thin scrollbar-thumb-gray-200">
          
          {/* Invoice Information */}
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-gray-900">Informations générales</h3>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="client">Client (Facturé à) <span className="text-red-500">*</span></Label>
                <ClientField
                  id="client"
                  clients={clients}
                  value={clientText}
                  selectedId={clientId}
                  onQueryChange={(q) => {
                    setClientQuery(q);
                    // Le texte ne correspond plus au client choisi : il sera choisi ou créé à l'enregistrement.
                    if (selectedClient && q.trim() !== selectedClient.name) setClientId("");
                  }}
                  onSelect={(c) => {
                    setClientId(c.id);
                    setClientQuery(null);
                  }}
                  onCreated={(c) => {
                    addClient(c);
                    toast(`Client « ${c.name} » créé`);
                  }}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="reference">Numéro de document</Label>
                <Input id="reference" value={reference} onChange={(e) => setReference(e.target.value)} />
              </div>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Date d'émission <span className="text-red-500">*</span></Label>
                <DatePicker date={date} setDate={setDate} />
              </div>
              <div className="space-y-1.5">
                <Label>Date d'échéance</Label>
                <DatePicker date={dueDate} setDate={setDueDate} placeholder="Sélectionner une date" />
              </div>
            </div>
          </div>

          <hr className="border-gray-100" />

          {/* Invoice Items */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-900">Articles / Services</h3>
              {products.length > 0 && <span className="text-xs text-gray-500">{products.length} produit{products.length > 1 ? "s" : ""} du stock</span>}
            </div>
            
            <div className="space-y-4">
              {items.map((item, index) => (
                <div key={item.id} className="p-4 bg-white border border-gray-200 rounded-xl shadow-sm flex flex-col gap-4 relative group">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">Article {index + 1}</span>
                    <button 
                      type="button"
                      onClick={() => handleRemoveItem(item.id)}
                      className="text-gray-400 hover:text-red-500 transition-colors"
                      aria-label={`Retirer l'article ${index + 1}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  
                  <div className="space-y-1.5">
                    <Label className="text-xs text-gray-500">Nom de l'article</Label>
                    <ProductNameField
                      value={item.description}
                      products={products}
                      onChange={(v) => handleItemChange(item.id, "description", v)}
                      onPick={(p) => pickProduct(item.id, p)}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <Label className="text-xs text-gray-500">Qté</Label>
                      <Input type="number" min="1" value={item.quantity || ""} onChange={(e) => handleItemChange(item.id, "quantity", parseInt(e.target.value) || 0)} />
                    </div>
                    <div>
                      <Label className="text-xs text-gray-500">Prix U.</Label>
                      <Input type="number" min="0" value={item.unitPrice || ""} onChange={(e) => handleItemChange(item.id, "unitPrice", parseInt(e.target.value) || 0)} />
                    </div>
                    <div>
                      <Label className="text-xs text-gray-500">Total</Label>
                      <div className="h-10 px-3 py-2 bg-gray-50 border border-gray-200 rounded-md text-sm font-semibold flex items-center justify-end text-gray-900">
                        {formatCurrency(item.total)}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
              
              <Button type="button" variant="outline" onClick={handleAddItem} className="w-full border-dashed border-2 py-6 text-gray-500 hover:text-sky-600 hover:bg-sky-50 hover:border-sky-200">
                <Plus className="h-4 w-4 mr-2" /> Ajouter un article
              </Button>
            </div>
          </div>

          <div className="space-y-3 bg-gray-50 p-4 rounded-xl border border-gray-200">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={vatOn}
                onChange={(e) => setVatChoice(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 accent-sky-600"
              />
              Appliquer la TVA ({formatRate(vatRate)})
            </label>
            {vatOn && (
              <>
                <div className="flex justify-between text-sm text-gray-600">
                  <span>Total HT</span>
                  <span className="font-medium">{formatCurrency(subtotal)}</span>
                </div>
                <div className="flex justify-between text-sm text-gray-600">
                  <span>TVA ({formatRate(vatRate)})</span>
                  <span className="font-medium">{formatCurrency(taxAmount)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between text-lg font-bold text-gray-900 pt-2 border-t border-gray-200 mt-2">
              <span>{vatOn ? "Total TTC" : "Total"}</span>
              <span>{formatCurrency(totalAmount)}</span>
            </div>
          </div>
        </div>

        {/* Enregistrer : toujours visible (au-dessus du bouton Caisse sur téléphone). */}
        <div className="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 mx-3 mb-3 flex items-center gap-2 rounded-2xl border border-gray-200 bg-white/95 p-2.5 shadow-lg backdrop-blur md:bottom-3 lg:static lg:m-0 lg:rounded-none lg:border-x-0 lg:border-b-0 lg:p-4 lg:shadow-none">
          {!initialData?.id && (
            <Button type="button" variant="outline" className="shrink-0" onClick={() => saveInvoice("brouillon")} disabled={isSaving}>
              Brouillon
            </Button>
          )}
          <Button type="button" className="flex-1 gap-2 bg-sky-600 hover:bg-sky-700" onClick={() => saveInvoice(saveStatus)} disabled={isSaving}>
            <Save className="h-4 w-4" /> {isSaving ? "Enregistrement…" : `Enregistrer ${docLabel}`}
          </Button>
        </div>
      </div>

      {/* RIGHT PANE: Preview & Actions */}
      <div className={`w-full lg:w-1/2 flex flex-col ${!showPreviewMobile ? 'hidden lg:flex' : 'flex'}`}>
        
        {/* Action Buttons Header */}
        <div className="flex items-center justify-between mb-4 bg-white p-4 rounded-xl border border-gray-200 shadow-sm flex-wrap gap-2">
          <Button variant="outline" size="sm" className="gap-2 bg-white" onClick={printPreview}>
            <Printer className="h-4 w-4" /> Imprimer
          </Button>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" className="h-8 text-xs font-medium" onClick={() => saveInvoice("brouillon")} disabled={isSaving}>
              Enregistrer Brouillon
            </Button>
            <Button size="sm" className="h-8 text-xs bg-sky-600 hover:bg-sky-700 gap-1.5" onClick={() => saveInvoice(saveStatus)} disabled={isSaving}>
              <Send className="h-3.5 w-3.5" /> Envoyer {documentType}
            </Button>
          </div>
        </div>

        {/* Real-time Preview */}
        <div className="flex-grow overflow-y-auto [scrollbar-gutter:stable] scrollbar-thin scrollbar-thumb-gray-300 rounded-xl border border-gray-200 bg-gray-50 shadow-sm p-4 sm:p-6">
          <div className="overflow-hidden rounded-lg shadow-sm">
            <FitToWidth innerId="invoice-preview-container">
              <InvoicePreview invoice={invoiceData} client={selectedClient ?? (clientQuery?.trim() ? { id: "", name: clientQuery.trim() } : undefined)} />
            </FitToWidth>
          </div>
        </div>
      </div>
    </div>
  );
}
