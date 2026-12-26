"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Client, Invoice, InvoiceStatus } from "@/lib/types";
import { InvoicePreview } from "@/components/invoices/InvoicePreview";
import { useCompanySettings } from "@/lib/company";
import { documentFileName, elementToPdf } from "@/lib/pdf";
import { downloadBlob } from "@/lib/share";
import { formatCurrency, formatDate, currencySymbol } from "@/lib/utils";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Download, Search, FileText, MoreVertical, Eye, Edit2, Trash2, CheckCircle, Clock, Send, X, ChevronRight, Ban } from "lucide-react";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { supabase } from "@/lib/supabase";
import { useOrg, friendlyError } from "@/lib/org-context";
import { useToast } from "@/components/ui/Toast";

interface InvoiceTableProps {
  invoices: Invoice[];
}

type Tab = "Toutes" | "Payées" | "Non payées" | "En retard" | "Brouillons";
type Sort = "recent" | "ancien" | "montant" | "client";

const STATUS_LABEL: Record<InvoiceStatus, string> = {
  brouillon: "Brouillon",
  envoyée: "Envoyée",
  payée: "Payée",
  "en retard": "En retard",
  annulée: "Annulée",
};

function inTab(i: Invoice, tab: Tab) {
  if (tab === "Payées") return i.status === "payée";
  if (tab === "Non payées") return i.status === "envoyée" || i.status === "en retard";
  if (tab === "En retard") return i.status === "en retard";
  if (tab === "Brouillons") return i.status === "brouillon";
  return true;
}

export function InvoiceTable({ invoices: initialInvoices }: InvoiceTableProps) {
  const toast = useToast();
  const router = useRouter();
  const { canWrite, org } = useOrg();
  const { company, ready: companyReady } = useCompanySettings(org?.id);
  // PDF fabriqué sans ouvrir la facture : elle est dessinée hors de l'écran puis capturée.
  const [pdfJob, setPdfJob] = useState<{ inv: Invoice; client: Client | null } | null>(null);
  const pdfRef = useRef<HTMLDivElement>(null);
  const [invoices, setInvoices] = useState(initialInvoices);
  // Nouvelle liste reçue (ex. changement de boutique) : elle remplace la copie locale.
  const [sourceList, setSourceList] = useState(initialInvoices);
  if (sourceList !== initialInvoices) {
    setSourceList(initialInvoices);
    setInvoices(initialInvoices);
  }
  const [tab, setTab] = useState<Tab>("Toutes");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [actionTarget, setActionTarget] = useState<Invoice | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);

  const q = search.trim().toLowerCase();
  const filtered = useMemo(() => {
    const list = invoices.filter(
      (i) => inTab(i, tab) && (!q || i.customer.toLowerCase().includes(q) || i.reference.toLowerCase().includes(q)),
    );
    const byDate = (i: Invoice) => new Date(i.date).getTime() || 0;
    return list.sort((a, b) =>
      sort === "recent" ? byDate(b) - byDate(a)
      : sort === "ancien" ? byDate(a) - byDate(b)
      : sort === "montant" ? Number(b.amount) - Number(a.amount)
      : a.customer.localeCompare(b.customer, "fr"),
    );
  }, [invoices, tab, q, sort]);

  const downloadPdf = async (inv: Invoice) => {
    if (pdfJob) return;
    let client: Client | null = null;
    if (inv.clientId) {
      const { data } = await supabase.from("clients").select("id, name, email, phone, address").eq("id", inv.clientId).maybeSingle();
      client = (data as Client | null) ?? null;
    }
    setPdfJob({ inv, client });
  };

  useEffect(() => {
    if (!pdfJob || !companyReady) return;
    let alive = true;
    (async () => {
      // Laisse la facture s'afficher (logo, couleur) avant la capture.
      await new Promise((r) => setTimeout(r, 450));
      const el = pdfRef.current?.firstElementChild as HTMLElement | null;
      try {
        if (!el) throw new Error("aperçu absent");
        const blob = await elementToPdf(el);
        const docType = pdfJob.inv.documentType || "Facture";
        downloadBlob(blob, `${documentFileName(company?.legal_name || org?.name || "", docType, pdfJob.inv.reference)}.pdf`);
        if (alive) toast(`PDF de ${pdfJob.inv.reference} téléchargé`);
      } catch (err) {
        console.error("PDF", err);
        if (alive) toast("Le PDF n'a pas pu être créé. Ouvrez la facture puis « Imprimer ».", "error");
      } finally {
        if (alive) setPdfJob(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, [pdfJob, companyReady, company?.legal_name, org?.name, toast]);

  const tabs: { key: Tab; count: number }[] = [
    { key: "Toutes", count: invoices.length },
    { key: "Non payées", count: invoices.filter((i) => inTab(i, "Non payées")).length },
    { key: "Payées", count: invoices.filter((i) => i.status === "payée").length },
    { key: "En retard", count: invoices.filter((i) => i.status === "en retard").length },
    { key: "Brouillons", count: invoices.filter((i) => i.status === "brouillon").length },
  ];

  const changeStatus = async (inv: Invoice, status: InvoiceStatus) => {
    setActionTarget(null);
    if (status === inv.status) return;
    const { error } = await supabase.from("invoices").update({ status }).eq("id", inv.id);
    if (error) return toast(`Statut non modifié : ${friendlyError(error.message)}`, "error");
    setInvoices((list) => list.map((i) => (i.id === inv.id ? { ...i, status } : i)));
    toast(
      status === "annulée"
        ? `Facture ${inv.reference} annulée : articles remis en stock`
        : `Facture ${inv.reference} : ${STATUS_LABEL[status].toLowerCase()}`,
    );
  };

  const confirmDelete = async () => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!target) return;
    const { error, count } = await supabase.from("invoices").delete({ count: "exact" }).eq("id", target.id);
    if (error) return toast(`Suppression impossible : ${friendlyError(error.message)}`, "error");
    if (count === 0) return toast("Suppression impossible : votre rôle ne le permet pas.", "error");
    setInvoices((list) => list.filter((i) => i.id !== target.id));
    toast(`Facture ${target.reference} supprimée`);
  };

  /** Export de la liste affichée (fichier CSV lisible par Excel). */
  const exportCsv = () => {
    if (filtered.length === 0) return toast("Aucune facture à exporter", "error");
    const esc = (v: string | number) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["Référence", "Client", "Commercial", `Montant (${currencySymbol()})`, "Date", "Échéance", "Statut"],
      ...filtered.map((i) => [i.reference, i.customer, i.salesman, Number(i.amount), i.date, i.dueDate, STATUS_LABEL[i.status] ?? i.status]),
    ];
    const csv = "﻿" + rows.map((r) => r.map(esc).join(";")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `factures-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast(`${filtered.length} facture(s) exportée(s)`);
  };

  return (
    <div className="space-y-4">
      {/* Filtres */}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 hide-scrollbar sm:mx-0 sm:px-0" role="tablist" aria-label="Filtrer les factures">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`h-9 shrink-0 rounded-full px-3.5 text-sm font-semibold ${
              tab === t.key ? "bg-sky-600 text-white" : "border border-gray-200 bg-white text-ink"
            }`}
          >
            {t.key} <span className={tab === t.key ? "text-sky-100" : "text-gray-400"}>{t.count}</span>
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            placeholder="Client ou référence"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Rechercher une facture"
            className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-base focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100 sm:text-sm"
          />
        </div>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
          aria-label="Trier"
          className="h-11 w-28 shrink-0 rounded-xl border border-gray-200 bg-white px-2 text-sm text-ink sm:w-40"
        >
          <option value="recent">Récentes</option>
          <option value="ancien">Anciennes</option>
          <option value="montant">Montant</option>
          <option value="client">Client A-Z</option>
        </select>
        <button
          onClick={exportCsv}
          className="flex h-11 w-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-ink hover:bg-gray-50 sm:w-auto sm:px-4"
          aria-label="Exporter la liste (Excel)"
        >
          <Download className="h-4 w-4" /> <span className="hidden sm:inline">Exporter</span>
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-4 py-14 text-center">
          <FileText className="mx-auto mb-3 h-10 w-10 text-gray-300" />
          <p className="font-medium text-gray-600">{invoices.length === 0 ? "Aucune facture pour le moment." : "Aucune facture ne correspond."}</p>
          {invoices.length > 0 && (
            <button onClick={() => { setTab("Toutes"); setSearch(""); }} className="mt-2 text-sm font-semibold text-sky-700 underline">
              Tout afficher
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Téléphone : une ligne par facture */}
          <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white md:hidden">
            {filtered.map((inv) => (
              <li key={inv.id}>
               <div className="flex items-center">
                <Link href={`/invoices/${inv.id}`} className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 pr-1 active:bg-gray-50">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="truncate font-semibold text-ink">{inv.customer || "Client"}</p>
                      <p className="shrink-0 whitespace-nowrap font-display font-bold text-ink">{formatCurrency(Number(inv.amount))}</p>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="truncate text-xs text-gray-500">{inv.reference} · {formatDate(inv.date)}{inv.storeName ? ` · ${inv.storeName}` : ""}</p>
                      <StatusBadge status={inv.status} className="shrink-0 rounded-full" />
                    </div>
                  </div>
                </Link>
                <button
                  onClick={() => setActionTarget(inv)}
                  className="flex h-14 w-11 shrink-0 items-center justify-center text-gray-400"
                  aria-label={`Actions pour la facture ${inv.reference}`}
                >
                  <MoreVertical className="h-5 w-5" />
                </button>
               </div>
               <div className="flex gap-2 px-4 pb-3">
                <RowBtn onClick={() => downloadPdf(inv)} icon={Download} busy={pdfJob?.inv.id === inv.id} disabled={!!pdfJob}>PDF</RowBtn>
                {canWrite && (
                  <>
                    <RowBtn onClick={() => router.push(`/invoices/${inv.id}/edit`)} icon={Edit2}>Modifier</RowBtn>
                    <RowBtn onClick={() => setDeleteTarget(inv)} icon={Trash2} danger>Supprimer</RowBtn>
                  </>
                )}
               </div>
              </li>
            ))}
          </ul>

          {/* Ordinateur : tableau */}
          <div className="hidden overflow-x-auto rounded-2xl border border-gray-200 bg-white md:block">
            <table className="w-full min-w-[760px] text-left text-sm text-gray-700">
              <thead className="bg-gray-50 text-xs font-semibold text-gray-500">
                <tr>
                  <th className="px-5 py-3">Référence</th>
                  <th className="px-4 py-3">Client</th>
                  <th className="px-4 py-3">Commercial</th>
                  <th className="px-4 py-3 text-right">Montant</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Statut</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filtered.map((inv) => (
                  <tr key={inv.id} className="hover:bg-sky-50/30">
                    <td className="px-5 py-3 font-semibold text-ink">
                      <Link href={`/invoices/${inv.id}`} className="hover:underline">{inv.reference}</Link>
                    </td>
                    <td className="px-4 py-3 font-medium text-ink">
                      {inv.customer}
                      {inv.storeName && <span className="ml-2 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">{inv.storeName}</span>}
                    </td>
                    <td className="px-4 py-3 text-gray-500">{inv.salesman || "—"}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-bold text-ink">{formatCurrency(Number(inv.amount))}</td>
                    <td className="px-4 py-3 text-gray-500">{formatDate(inv.date)}</td>
                    <td className="px-4 py-3"><StatusBadge status={inv.status} className="rounded-full" /></td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Link href={`/invoices/${inv.id}`} className="rounded-lg p-2 text-gray-400 hover:bg-sky-50 hover:text-sky-700" aria-label="Voir">
                          <Eye className="h-4 w-4" />
                        </Link>
                        <button
                          onClick={() => downloadPdf(inv)}
                          disabled={!!pdfJob}
                          className="rounded-lg p-2 text-gray-400 hover:bg-sky-50 hover:text-sky-700 disabled:opacity-50"
                          aria-label={`Télécharger le PDF de ${inv.reference}`}
                          title="Télécharger le PDF"
                        >
                          {pdfJob?.inv.id === inv.id ? <span className="block h-4 w-4 animate-spin rounded-full border-2 border-sky-600 border-t-transparent" /> : <Download className="h-4 w-4" />}
                        </button>
                        {canWrite && (
                          <>
                            <Link href={`/invoices/${inv.id}/edit`} className="rounded-lg p-2 text-gray-400 hover:bg-amber-50 hover:text-amber-700" aria-label={`Modifier ${inv.reference}`} title="Modifier">
                              <Edit2 className="h-4 w-4" />
                            </Link>
                            <button onClick={() => setDeleteTarget(inv)} className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600" aria-label={`Supprimer ${inv.reference}`} title="Supprimer">
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </>
                        )}
                        <button onClick={() => setActionTarget(inv)} className="rounded-lg p-2 text-gray-400 hover:bg-gray-100 hover:text-ink" aria-label="Plus d'actions">
                          <MoreVertical className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Actions d'une facture : feuille en bas sur téléphone, fenêtre au centre sur ordinateur */}
      {actionTarget && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label={`Facture ${actionTarget.reference}`}>
          <div className="fade-in absolute inset-0 bg-ink/50" onClick={() => setActionTarget(null)} />
          <div className="sheet-up relative w-full max-w-sm rounded-t-3xl bg-white pb-[max(1rem,env(safe-area-inset-bottom))] sm:rounded-3xl">
            <div className="flex items-start justify-between gap-3 border-b border-gray-100 px-5 py-4">
              <div className="min-w-0">
                <p className="truncate font-display text-lg font-bold text-ink">{actionTarget.reference}</p>
                <p className="truncate text-sm text-gray-500">{actionTarget.customer} · {formatCurrency(Number(actionTarget.amount))}</p>
              </div>
              <button onClick={() => setActionTarget(null)} className="rounded-full bg-gray-100 p-2" aria-label="Fermer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-2">
              <SheetAction icon={Eye} label="Voir et partager" onClick={() => router.push(`/invoices/${actionTarget.id}`)} />
              {canWrite && (
                <>
                  <SheetAction icon={Edit2} label="Modifier" onClick={() => router.push(`/invoices/${actionTarget.id}/edit`)} />
                  <p className="px-3 pb-1 pt-3 text-xs font-semibold text-gray-500">Changer le statut</p>
                  {actionTarget.status !== "envoyée" && <SheetAction icon={Send} label="Marquer envoyée" onClick={() => changeStatus(actionTarget, "envoyée")} />}
                  {actionTarget.status !== "payée" && <SheetAction icon={CheckCircle} label="Marquer payée" tone="text-green-700" onClick={() => changeStatus(actionTarget, "payée")} />}
                  {actionTarget.status !== "en retard" && <SheetAction icon={Clock} label="Marquer en retard" tone="text-amber-700" onClick={() => changeStatus(actionTarget, "en retard")} />}
                  {actionTarget.status !== "brouillon" && <SheetAction icon={FileText} label={actionTarget.status === "annulée" ? "Réactiver (brouillon)" : "Remettre en brouillon"} onClick={() => changeStatus(actionTarget, "brouillon")} />}
                  {actionTarget.status !== "annulée" && <SheetAction icon={Ban} label="Annuler la facture (articles remis en stock)" tone="text-red-600" onClick={() => changeStatus(actionTarget, "annulée")} />}
                  <div className="my-1 h-px bg-gray-100" />
                  <SheetAction icon={Trash2} label="Supprimer" tone="text-red-600" onClick={() => { setDeleteTarget(actionTarget); setActionTarget(null); }} />
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={!!deleteTarget}
        title="Supprimer la facture ?"
        message={`La facture ${deleteTarget?.reference} sera supprimée définitivement. Ses articles sont remis en stock.`}
        confirmLabel="Supprimer"
        cancelLabel="Garder"
        variant="danger"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {pdfJob && (
        <div ref={pdfRef} aria-hidden="true" className="pointer-events-none fixed top-0" style={{ left: -10000, width: 794 }}>
          <InvoicePreview invoice={pdfJob.inv} client={pdfJob.client} />
        </div>
      )}
    </div>
  );
}

function RowBtn({ onClick, icon: Icon, children, danger, busy, disabled }: { onClick: () => void; icon: typeof Eye; children: React.ReactNode; danger?: boolean; busy?: boolean; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold disabled:opacity-50 ${
        danger ? "border-red-100 text-red-600 active:bg-red-50" : "border-gray-200 text-ink active:bg-gray-50"
      }`}
    >
      {busy ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-sky-600 border-t-transparent" /> : <Icon className="h-3.5 w-3.5" />}
      {busy ? "Création…" : children}
    </button>
  );
}

function SheetAction({ icon: Icon, label, onClick, tone = "text-ink" }: { icon: typeof Eye; label: string; onClick: () => void; tone?: string }) {
  return (
    <button onClick={onClick} className={`flex h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold hover:bg-gray-50 active:bg-gray-100 ${tone}`}>
      <Icon className="h-5 w-5 shrink-0" />
      <span className="flex-1">{label}</span>
      <ChevronRight className="h-4 w-4 text-gray-300" />
    </button>
  );
}
