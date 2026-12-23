"use client";

import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { Invoice, Client } from "@/lib/types";
import { formatCurrency, formatDate } from "@/lib/utils";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { supabase } from "@/lib/supabase";
import { useOrg } from "@/lib/org-context";
import { companyVatRate, formatRate, useCompanySettings, useInvoiceColor } from "@/lib/company";
import { readableOnWhite, tint } from "@/lib/brand-color";

interface InvoicePreviewProps {
  invoice: Partial<Invoice> & { documentType?: string };
  client?: Client | null;
}

/** Largeur d'une page A4 à l'écran (210 mm à 96 ppp). */
export const A4_WIDTH = 794;

/**
 * Document au format A4 fixe : identique à l'écran, en PDF et à l'impression.
 * Sur téléphone, il est réduit à la largeur de l'écran par <FitToWidth>.
 */
export function InvoicePreview({ invoice, client }: InvoicePreviewProps) {
  const { org } = useOrg();
  const { company } = useCompanySettings(org?.id);
  const [fetchedClient, setFetchedClient] = useState<Client | null>(null);
  // Couleur de l'entreprise (Paramètres → Couleur des factures, ou couleur du logo).
  const color = useInvoiceColor(company);
  const ink = readableOnWhite(color);

  // Fiche du client quand la page ne la fournit pas (page de la facture).
  useEffect(() => {
    if (client || !invoice.clientId) return;
    supabase
      .from("clients")
      .select("id, name, email, phone, address")
      .eq("id", invoice.clientId)
      .maybeSingle()
      .then(({ data }) => {
        if (data) setFetchedClient(data as Client);
      });
  }, [client, invoice.clientId]);

  const shown = client ?? fetchedClient;
  const customerName = shown?.name || invoice.customer;
  const title = (invoice.documentType || "Facture").toUpperCase();
  const companyName = company?.legal_name || org?.name || "WURE";
  // La TVA n'apparaît que si le document en contient (taux retrouvé à partir des montants).
  const subtotal = invoice.subtotal || 0;
  const tax = invoice.taxAmount || 0;
  const hasVat = tax > 0;
  const vatRate = hasVat && subtotal > 0 ? Math.round((tax / subtotal) * 1000) / 10 : companyVatRate(company);

  return (
    <div className="paper relative flex min-h-[1060px] w-full flex-col bg-white px-12 pb-10 pt-12 text-[15px] text-gray-900 [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
      <div className="absolute left-0 top-0 h-2 w-full" style={{ backgroundColor: color }} />

      <div className="flex items-start justify-between gap-6 border-b border-gray-100 pb-8">
        <div>
          <h2 className="text-3xl font-bold tracking-tight" style={{ color: ink }}>{title}</h2>
          <p className="mt-2 font-medium text-gray-500">
            N° <span className="text-gray-900">{invoice.reference || "Brouillon"}</span>
          </p>
        </div>
        <div className="max-w-[320px] text-right">
          {company?.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={company.logo_url} alt={companyName} crossOrigin="anonymous" className="mb-2 ml-auto h-14 object-contain" />
          ) : (
            <p className="text-2xl font-black tracking-tight" style={{ color: ink }}>{companyName}</p>
          )}
          <div className="mt-2 space-y-0.5 text-sm text-gray-500">
            {company?.logo_url && <p className="font-semibold text-gray-800">{companyName}</p>}
            {company?.social_address && <p>{company.social_address}</p>}
            {company?.email && <p>{company.email}</p>}
            {company?.pro_phone && <p>{company.pro_phone}</p>}
          </div>
        </div>
      </div>

      <div className="flex justify-between gap-8 border-b border-gray-100 py-8">
        <div>
          <h3 className="mb-3 text-sm font-semibold text-gray-400">Facturé à</h3>
          {customerName ? (
            <div className="space-y-0.5">
              <p className="text-lg font-bold">{customerName}</p>
              {shown?.address && <p className="text-gray-600">{shown.address}</p>}
              {shown?.email && <p className="text-gray-600">{shown.email}</p>}
              {shown?.phone && <p className="text-gray-600">{shown.phone}</p>}
            </div>
          ) : (
            <p className="italic text-gray-400">Choisissez un client</p>
          )}
        </div>
        <div className="min-w-[200px] space-y-4">
          <div>
            <h3 className="mb-1 text-sm font-semibold text-gray-400">Date d&apos;émission</h3>
            <p className="font-semibold">{invoice.date ? formatDate(invoice.date) : "-"}</p>
          </div>
          <div>
            <h3 className="mb-1 text-sm font-semibold text-gray-400">Date d&apos;échéance</h3>
            <p className="font-semibold">{invoice.dueDate ? formatDate(invoice.dueDate) : "-"}</p>
          </div>
          {invoice.status && <StatusBadge status={invoice.status} />}
        </div>
      </div>

      <div className="flex-grow py-8">
        <table className="w-full text-left">
          <thead className="border-y" style={{ backgroundColor: tint(color, 0.08), borderColor: tint(color, 0.3) }}>
            <tr>
              <th className="px-4 py-3 text-sm font-semibold text-gray-600">Description</th>
              <th className="w-20 px-4 py-3 text-center text-sm font-semibold text-gray-600">Qté</th>
              <th className="w-36 px-4 py-3 text-right text-sm font-semibold text-gray-600">Prix unitaire</th>
              <th className="w-36 px-4 py-3 text-right text-sm font-semibold text-gray-600">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {invoice.items && invoice.items.length > 0 ? (
              invoice.items.map((item, index) => (
                <tr key={item.id || index}>
                  <td className="px-4 py-4 text-gray-900">{item.description || "-"}</td>
                  <td className="px-4 py-4 text-center text-gray-600">{item.quantity || 0}</td>
                  <td className="px-4 py-4 text-right text-gray-600">{formatCurrency(item.unitPrice || 0)}</td>
                  <td className="px-4 py-4 text-right font-medium text-gray-900">{formatCurrency(item.total || 0)}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={4} className="py-8 text-center italic text-gray-400">Aucune ligne ajoutée.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex justify-end border-t border-gray-200 pt-6">
        <div className="w-[300px] space-y-3">
          {hasVat && (
            <>
              <div className="flex justify-between text-gray-600">
                <span>Total HT</span>
                <span>{formatCurrency(subtotal)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>TVA ({formatRate(vatRate)})</span>
                <span>{formatCurrency(tax)}</span>
              </div>
            </>
          )}
          <div className={`flex justify-between text-xl font-bold text-gray-900 ${hasVat ? "border-t border-gray-200 pt-3" : ""}`}>
            <span>{hasVat ? "Total TTC" : "Total"}</span>
            <span style={{ color: ink }}>{formatCurrency(invoice.amount || 0)}</span>
          </div>
        </div>
      </div>

      <div className="mt-12 border-t border-gray-100 pt-8 text-center text-sm text-gray-400">
        <p>Merci pour votre confiance.</p>
        <p>Les factures sont payables à réception sauf accord contraire.</p>
        {company && (company.ninea || company.rccm) && (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-xs">
            {company.ninea && <span>NINEA : {company.ninea}</span>}
            {company.rccm && <span>RCCM : {company.rccm}</span>}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Affiche un contenu de largeur fixe (page A4) réduit à la largeur disponible,
 * sans barre de défilement horizontale : on voit toute la facture d'un coup d'œil.
 */
export function FitToWidth({ width = A4_WIDTH, children, innerId }: { width?: number; children: React.ReactNode; innerId?: string }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState<number | undefined>(undefined);

  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const update = () => {
      const s = Math.min(1, o.clientWidth / width);
      setScale((prev) => (Math.abs(prev - s) < 0.002 ? prev : s));
      setHeight((prev) => {
        const h = Math.round(i.offsetHeight * s);
        return prev !== undefined && Math.abs(prev - h) < 2 ? prev : h;
      });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(o);
    ro.observe(i);
    return () => ro.disconnect();
  }, [width]);

  return (
    <div ref={outer} className="w-full overflow-hidden" style={{ height }}>
      <div ref={inner} id={innerId} style={{ width, transform: `scale(${scale})`, transformOrigin: "top left" }}>
        {children}
      </div>
    </div>
  );
}
