"use client";

import { useState, useEffect } from "react";
import { Plus } from "lucide-react";
import Link from "next/link";
import { PageSkeleton } from "@/components/ui/PageSkeleton";
import { InvoiceTable } from "@/components/invoices/InvoiceTable";
import { supabase } from "@/lib/supabase";
import { Invoice } from "@/lib/types";
import { useOrg } from "@/lib/org-context";
import { inStore } from "@/lib/store-scope";

export default function InvoicesPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const { storeFilter, stores, allStores } = useOrg();

  useEffect(() => {
    const fetchInvoices = async () => {
      const { data, error } = await inStore(storeFilter, (sid) => {
        let q = supabase.from("invoices").select("*").order("created_at", { ascending: false });
        if (sid) q = q.eq("store_id", sid);
        return q;
      });

      if (!error && data) {
        setInvoices(
          data.map((inv: any) => ({
            id: inv.id,
            reference: inv.reference,
            clientId: inv.client_id ?? "",
            customer: inv.customer,
            salesman: inv.salesman ?? "",
            amount: inv.amount,
            subtotal: inv.subtotal,
            taxAmount: inv.tax_amount,
            status: inv.status,
            date: inv.date,
            dueDate: inv.due_date ?? inv.date,
            invoiceNumber: inv.invoice_number ?? null,
            items: Array.isArray(inv.items) ? inv.items : [],
            documentType: inv.document_type || "Facture",
            storeName: allStores ? stores.find((st) => st.id === inv.store_id)?.name : undefined,
          }))
        );
      }
      setLoading(false);
    };
    fetchInvoices();
  }, [storeFilter, stores, allStores]);

  return (
    <div className="mx-auto max-w-7xl space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink">Factures</h1>
          {!loading && <p className="text-sm text-gray-500">{invoices.length} facture{invoices.length > 1 ? "s" : ""} au total</p>}
        </div>
        <Link href="/invoices/new" className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white hover:bg-sky-700">
          <Plus className="h-4 w-4" /> Nouvelle<span className="hidden sm:inline"> facture</span>
        </Link>
      </div>

      {loading ? <PageSkeleton /> : <InvoiceTable invoices={invoices} />}
    </div>
  );
}
