"use client";

import { FitToWidth, InvoicePreview } from "@/components/invoices/InvoicePreview";
import { Edit2, Trash2, Send, Download, CheckCircle, Clock, Share2, Printer, MessageCircle, Mail, X, Ban, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter, useParams } from "next/navigation";
import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/components/ui/Toast";
import { useOrg, friendlyError } from "@/lib/org-context";
import { formatCurrency } from "@/lib/utils";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import type { Client, Invoice } from "@/lib/types";
import { printHtml } from "@/lib/print";
import { documentFileName, elementToPdf } from "@/lib/pdf";
import { useCompanySettings } from "@/lib/company";
import { nativeShare, whatsappShareUrl, emailShareUrl, downloadBlob, canNativeShare } from "@/lib/share";

type InvoiceView = Invoice & { documentType: string };
const PREVIEW_ID = "invoice-preview-container";

export default function InvoiceDetailPage() {
  // Next.js 16 : les paramètres de route se lisent avec useParams() dans un composant client.
  const params = useParams<{ id: string }>();
  const toast = useToast();
  const router = useRouter();
  const { org, canWrite } = useOrg();
  const { company } = useCompanySettings(org?.id);

  const [invoice, setInvoice] = useState<InvoiceView | null>(null);
  const [client, setClient] = useState<Client | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"" | "pdf" | "share">("");
  const [shareOpen, setShareOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  useEffect(() => {
    const fetchInvoice = async () => {
      const { data, error } = await supabase.from("invoices").select("*").eq("id", params.id).maybeSingle();
      if (error || !data) {
        setLoading(false);
        return;
      }
      setInvoice({
        id: data.id,
        reference: data.reference,
        clientId: data.client_id ?? "",
        customer: data.customer,
        salesman: data.salesman ?? "",
        amount: data.amount,
        subtotal: data.subtotal,
        taxAmount: data.tax_amount,
        status: data.status,
        date: data.date,
        dueDate: data.due_date ?? data.date,
        invoiceNumber: data.invoice_number ?? null,
        items: Array.isArray(data.items) ? data.items : [],
        documentType: data.document_type || "Facture",
      });
      if (data.client_id) {
        const { data: c } = await supabase.from("clients").select("id, name, email, phone, address").eq("id", data.client_id).maybeSingle();
        if (c) setClient(c as Client);
      }
      setLoading(false);
    };
    fetchInvoice();
  }, [params.id]);

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <div className="skeleton h-12 rounded-xl" />
        <div className="skeleton h-[70vh] rounded-xl" />
      </div>
    );
  }

  if (!invoice) {
    return (
      <div className="mx-auto max-w-7xl space-y-4 pt-20 text-center">
        <h2 className="font-display text-2xl font-bold text-ink">Facture introuvable</h2>
        <p className="text-sm text-gray-500">Elle a peut-être été supprimée, ou elle appartient à une autre entreprise.</p>
        <Link href="/invoices" className="font-semibold text-sky-700 underline">Voir toutes les factures</Link>
      </div>
    );
  }

  const docLabel = invoice.documentType.toLowerCase();
  const companyName = company?.legal_name || org?.name || "";
  // « Bamba Technologie - Facture INV-556647 » : nom du PDF et du fichier imprimé.
  const docTitle = documentFileName(companyName, invoice.documentType, invoice.reference);
  const fileName = `${docTitle}.pdf`;
  const message = [
    `Bonjour${client?.name ? ` ${client.name}` : ""},`,
    "",
    `Voici votre ${docLabel} ${invoice.reference} d'un montant de ${formatCurrency(invoice.amount)}.`,
    invoice.status !== "payée" && invoice.dueDate ? `À régler avant le ${new Date(invoice.dueDate).toLocaleDateString("fr-FR")}.` : null,
    "",
    "Merci de votre confiance.",
    companyName,
  ]
    .filter((l) => l !== null)
    .join("\n");

  const previewEl = () => document.getElementById(PREVIEW_ID)?.firstElementChild as HTMLElement | null;

  /** Fabrique le PDF de la page A4 affichée. */
  const makePdf = async (): Promise<Blob | null> => {
    const el = previewEl();
    if (!el) return null;
    return elementToPdf(el);
  };

  const downloadPdf = async () => {
    setBusy("pdf");
    try {
      const blob = await makePdf();
      if (blob) {
        downloadBlob(blob, fileName);
        toast("PDF téléchargé");
      }
    } catch (err) {
      console.error("PDF", err);
      toast("Le PDF n'a pas pu être créé. Utilisez « Imprimer » puis « Enregistrer en PDF ».", "error");
    } finally {
      setBusy("");
    }
  };

  /** Partage du PDF lui-même (WhatsApp, Telegram, email…) depuis la feuille de partage du téléphone. */
  const sharePdf = async () => {
    setBusy("share");
    try {
      const blob = await makePdf();
      if (blob) {
        const file = new File([blob], fileName, { type: "application/pdf" });
        const shared = await nativeShare({ files: [file], title: `${invoice.documentType} ${invoice.reference}`, text: message });
        if (!shared) setShareOpen(true);
      }
    } catch (err) {
      console.error("PDF", err);
      setShareOpen(true);
    } finally {
      setBusy("");
    }
  };

  const printInvoice = () => {
    const el = previewEl();
    if (!el) return;
    printHtml(el.outerHTML, "a4", docTitle);
  };

  const handleDelete = async () => {
    setConfirmDelete(false);
    const { error, count } = await supabase.from("invoices").delete({ count: "exact" }).eq("id", invoice.id);
    if (error || count === 0) {
      toast("Suppression impossible : votre rôle ne le permet pas.", "error");
      return;
    }
    toast(`Facture ${invoice.reference} supprimée`);
    router.push("/invoices");
  };

  const handleStatusChange = async (newStatus: Invoice["status"]) => {
    const { error } = await supabase.from("invoices").update({ status: newStatus }).eq("id", invoice.id);
    if (error) {
      toast(`Statut non modifié : ${friendlyError(error.message)}`, "error");
      return;
    }
    setInvoice({ ...invoice, status: newStatus });
    toast(
      newStatus === "annulée"
        ? `${invoice.documentType} ${invoice.reference} annulée : articles remis en stock`
        : `${invoice.documentType} marquée « ${newStatus} »`,
    );
  };

  const statusActions = canWrite && (
    <>
      {invoice.status === "brouillon" && (
        <ActionBtn onClick={() => handleStatusChange("envoyée")} icon={Send} tone="primary">Marquer envoyée</ActionBtn>
      )}
      {(invoice.status === "envoyée" || invoice.status === "en retard") && (
        <ActionBtn onClick={() => handleStatusChange("payée")} icon={CheckCircle} tone="primary">Marquer payée</ActionBtn>
      )}
      {invoice.status === "envoyée" && (
        <ActionBtn onClick={() => handleStatusChange("en retard")} icon={Clock}>En retard</ActionBtn>
      )}
      {invoice.status === "annulée" && (
        <ActionBtn onClick={() => handleStatusChange("brouillon")} icon={RotateCcw}>Réactiver</ActionBtn>
      )}
    </>
  );

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-28 md:pb-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-gray-500">{invoice.documentType} · {client?.name || invoice.customer}</p>
          <h2 className="truncate font-display text-2xl font-bold text-ink">{invoice.reference}</h2>
          <p className="font-display text-lg font-bold text-sky-700">{formatCurrency(invoice.amount)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {statusActions}
          {canWrite && (
            <>
              <ActionBtn onClick={() => router.push(`/invoices/${invoice.id}/edit`)} icon={Edit2}>Modifier</ActionBtn>
              {invoice.status !== "annulée" && (
                <button onClick={() => setConfirmCancel(true)} className="flex h-10 items-center gap-2 rounded-xl border border-gray-200 bg-white px-3.5 text-sm font-semibold text-red-600 hover:bg-red-50">
                  <Ban className="h-4 w-4" /> Annuler
                </button>
              )}
              <button onClick={() => setConfirmDelete(true)} className="flex h-10 w-10 items-center justify-center rounded-xl border border-gray-200 bg-white text-red-600 hover:bg-red-50" aria-label="Supprimer la facture">
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Actions d'envoi — ordinateur */}
      <div className="hidden flex-wrap gap-2 md:flex">
        <ActionBtn onClick={sharePdf} icon={Share2} tone="primary" disabled={!!busy}>{busy === "share" ? "Préparation…" : "Partager le PDF"}</ActionBtn>
        <ActionBtn onClick={() => window.open(whatsappShareUrl(message, client?.phone), "_blank", "noopener,noreferrer")} icon={MessageCircle}>WhatsApp</ActionBtn>
        <ActionBtn onClick={() => (window.location.href = emailShareUrl(`${invoice.documentType} ${invoice.reference}`, message, client?.email ?? ""))} icon={Mail}>Email</ActionBtn>
        <ActionBtn onClick={printInvoice} icon={Printer}>Imprimer</ActionBtn>
        <ActionBtn onClick={downloadPdf} icon={Download} disabled={!!busy}>{busy === "pdf" ? "Création…" : "Télécharger le PDF"}</ActionBtn>
      </div>

      <div className="mx-auto max-w-[794px] overflow-hidden rounded-xl border border-gray-200 shadow-sm">
        <FitToWidth innerId={PREVIEW_ID}>
          <InvoicePreview invoice={invoice} client={client} />
        </FitToWidth>
      </div>

      {/* Actions d'envoi — téléphone : toujours à portée de pouce */}
      <div className="fixed inset-x-0 bottom-[4.5rem] z-30 px-3 pb-[env(safe-area-inset-bottom)] md:hidden">
        <div className="grid grid-cols-[1fr_auto_auto] gap-2 rounded-2xl bg-white p-2 shadow-xl ring-1 ring-gray-200">
          <button onClick={sharePdf} disabled={!!busy} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-sky-600 text-sm font-semibold text-white disabled:opacity-60">
            <Share2 className="h-4 w-4" /> {busy === "share" ? "Préparation…" : "Envoyer"}
          </button>
          <button onClick={printInvoice} className="flex h-12 w-12 items-center justify-center rounded-xl border border-gray-200 text-ink" aria-label="Imprimer">
            <Printer className="h-5 w-5" />
          </button>
          <button onClick={downloadPdf} disabled={!!busy} className="flex h-12 w-12 items-center justify-center rounded-xl border border-gray-200 text-ink disabled:opacity-60" aria-label="Télécharger le PDF">
            <Download className="h-5 w-5" />
          </button>
        </div>
      </div>

      {shareOpen && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Envoyer la facture">
          <div className="fade-in absolute inset-0 bg-ink/50" onClick={() => setShareOpen(false)} />
          <div className="sheet-up relative w-full max-w-md rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:rounded-3xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-ink">Envoyer {invoice.reference}</h2>
              <button onClick={() => setShareOpen(false)} className="rounded-full bg-gray-100 p-2" aria-label="Fermer"><X className="h-5 w-5" /></button>
            </div>
            <p className="mt-1 text-sm text-gray-500">
              {canNativeShare() ? "Le partage du fichier n'est pas possible ici." : "Sur ordinateur,"} téléchargez le PDF puis joignez-le au message.
            </p>
            <div className="mt-4 grid gap-2">
              <a href={whatsappShareUrl(message, client?.phone)} target="_blank" rel="noreferrer" className="flex h-12 items-center gap-3 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-ink">
                <MessageCircle className="h-5 w-5 text-[#25D366]" /> WhatsApp{client?.phone ? ` · ${client.phone}` : ""}
              </a>
              <a href={emailShareUrl(`${invoice.documentType} ${invoice.reference}`, message, client?.email ?? "")} className="flex h-12 items-center gap-3 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-ink">
                <Mail className="h-5 w-5" /> Email{client?.email ? ` · ${client.email}` : ""}
              </a>
              <button onClick={downloadPdf} className="flex h-12 items-center gap-3 rounded-xl border border-gray-200 px-4 text-sm font-semibold text-ink">
                <Download className="h-5 w-5" /> Télécharger le PDF
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={confirmDelete}
        title="Supprimer cette facture ?"
        message={`La facture ${invoice.reference} sera définitivement supprimée. Ses articles sont remis en stock.`}
        confirmLabel="Supprimer"
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
      <ConfirmModal
        isOpen={confirmCancel}
        title={`Annuler ${invoice.documentType.toLowerCase() === "facture" ? "cette facture" : "ce document"} ?`}
        message={`${invoice.reference} reste visible avec la mention « Annulée »${invoice.documentType === "Facture" ? " et ses articles sont remis en stock" : ""}. Vous pourrez la réactiver.`}
        confirmLabel={invoice.documentType === "Facture" ? "Annuler la facture" : "Annuler le document"}
        cancelLabel="Garder"
        onConfirm={() => {
          setConfirmCancel(false);
          handleStatusChange("annulée");
        }}
        onCancel={() => setConfirmCancel(false)}
      />
    </div>
  );
}

function ActionBtn({
  onClick, icon: Icon, children, tone, disabled,
}: { onClick: () => void; icon: typeof Send; children: React.ReactNode; tone?: "primary"; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`flex h-10 items-center gap-2 rounded-xl px-3.5 text-sm font-semibold disabled:opacity-60 ${
        tone === "primary" ? "bg-sky-600 text-white hover:bg-sky-700" : "border border-gray-200 bg-white text-ink hover:bg-gray-50"
      }`}
    >
      <Icon className="h-4 w-4" /> {children}
    </button>
  );
}
