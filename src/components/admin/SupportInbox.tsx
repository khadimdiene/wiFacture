"use client";

import { useState } from "react";
import { ChevronDown, Bug, HelpCircle, Lightbulb, Mail, Building2, Phone, MessageCircle, MessagesSquare } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { friendlyError } from "@/lib/org-context";
import { useToast } from "@/components/ui/Toast";
import { TicketThread } from "@/components/support/TicketThread";
import { whatsappShareUrl } from "@/lib/share";
import { CATEGORY_LABEL, STATUS_STYLE, notifySupport, refreshAdminPending, type TicketCategory, type TicketStatus } from "@/lib/support";

export interface AdminTicket {
  id: string;
  number: number;
  organization_id: string | null;
  organization_name: string | null;
  email: string;
  full_name: string | null;
  category: TicketCategory;
  subject: string;
  message: string;
  page: string | null;
  status: TicketStatus;
  admin_reply: string | null;
  created_at: string;
  replied_at: string | null;
  resolved_at: string | null;
  attachments?: string[];
  messages_count?: number;
  last_client_message_at?: string | null;
  phone?: string | null;
}

/** Libellés vus par l'équipe (le client voit « Envoyé » pour « ouvert »). */
const ADMIN_STATUS: Record<TicketStatus, string> = { ouvert: "À traiter", en_cours: "En cours", résolu: "Résolu" };

const ICON = { bug: Bug, question: HelpCircle, idee: Lightbulb } as const;
const fmt = (d: string) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

type Filter = "todo" | "résolu" | "all";

/** Boîte de réception du support : répondre, passer « en cours », marquer « résolu ». */
export function SupportInbox({ tickets, onChange }: { tickets: AdminTicket[]; onChange: (t: AdminTicket) => void }) {
  const [filter, setFilter] = useState<Filter>("todo");
  const [open, setOpen] = useState<string | null>(null);

  const count = (f: Filter) => tickets.filter((t) => match(t, f)).length;
  const visible = tickets.filter((t) => match(t, filter));

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {(
          [
            ["todo", "À traiter"],
            ["résolu", "Résolues"],
            ["all", "Toutes"],
          ] as [Filter, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            onClick={() => setFilter(id)}
            className={`h-9 rounded-full px-3.5 text-sm font-medium ${filter === id ? "bg-sky-600 text-white" : "border border-gray-200 bg-white text-ink"}`}
          >
            {label} <span className="opacity-70">{count(id)}</span>
          </button>
        ))}
      </div>

      <ul className="space-y-2.5">
        {visible.map((t) => (
          <TicketRow key={t.id} t={t} expanded={open === t.id} onToggle={() => setOpen(open === t.id ? null : t.id)} onChange={onChange} />
        ))}
      </ul>
      {visible.length === 0 && (
        <p className="py-10 text-center text-sm text-gray-500">{filter === "todo" ? "Rien à traiter. Tout est à jour." : "Aucune demande."}</p>
      )}
    </div>
  );
}

function match(t: AdminTicket, f: Filter) {
  if (f === "todo") return t.status !== "résolu";
  if (f === "résolu") return t.status === "résolu";
  return true;
}

function TicketRow({ t, expanded, onToggle, onChange }: { t: AdminTicket; expanded: boolean; onToggle: () => void; onChange: (t: AdminTicket) => void }) {
  const toast = useToast();
  const [saving, setSaving] = useState<TicketStatus | null>(null);
  const Icon = ICON[t.category];
  const name = t.full_name || t.email;
  const waText = `Bonjour${t.full_name ? ` ${t.full_name}` : ""}, c'est l'équipe WiFacture à propos de votre demande #${t.number} (« ${t.subject} »).`;
  const waUrl = t.phone && t.phone.replace(/\D/g, "").length >= 9 ? whatsappShareUrl(waText, t.phone) : null;

  const setStatus = async (status: TicketStatus) => {
    setSaving(status);
    const { data, error } = await supabase.rpc("admin_update_ticket", { p_id: t.id, p_status: status, p_reply: null });
    setSaving(null);
    if (error) return toast(friendlyError(error.message), "error");
    onChange({ ...t, ...(data as Partial<AdminTicket>) });
    refreshAdminPending();
    toast(status === "résolu" ? `Demande #${t.number} marquée résolue : le client est prévenu` : `Demande #${t.number} rouverte`);
    if (status === "résolu") notifySupport(t.id, "update");
  };

  return (
    <li className={`rounded-2xl border bg-white ${t.status === "ouvert" ? "border-wax ring-1 ring-wax/40" : "border-gray-200"}`}>
      <button onClick={onToggle} aria-expanded={expanded} className="flex w-full items-center gap-3 px-4 py-3.5 text-left">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700" title={CATEGORY_LABEL[t.category]}>
          <Icon className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-ink">{t.subject}</span>
          <span className="block truncate text-xs text-gray-500">
            #{t.number} · {name}
            {t.organization_name ? ` · ${t.organization_name}` : ""} · {fmt(t.last_client_message_at ?? t.created_at)}
          </span>
        </span>
        {(t.messages_count ?? 0) > 0 && (
          <span className="hidden shrink-0 items-center gap-1 text-xs text-gray-500 sm:inline-flex">
            <MessagesSquare className="h-3.5 w-3.5" /> {t.messages_count}
          </span>
        )}
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${t.status === "ouvert" ? "bg-wax text-ink" : STATUS_STYLE[t.status]}`}>{ADMIN_STATUS[t.status]}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-gray-100 px-4 py-4">
          <div className="flex flex-wrap gap-2 text-xs">
            {t.phone && (
              <a href={`tel:${t.phone.replace(/[^\d+]/g, "")}`} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-gray-200 px-3 font-semibold text-ink">
                <Phone className="h-3.5 w-3.5" /> {t.phone}
              </a>
            )}
            {waUrl && (
              <a href={waUrl} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-gray-200 px-3 font-semibold text-ink">
                <MessageCircle className="h-3.5 w-3.5 text-[#25D366]" /> WhatsApp
              </a>
            )}
            <a href={`mailto:${t.email}?subject=${encodeURIComponent(`Votre demande #${t.number}`)}`} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-gray-200 px-3 font-semibold text-sky-700">
              <Mail className="h-3.5 w-3.5" /> {t.email}
            </a>
            {t.organization_name && (
              <span className="inline-flex h-9 items-center gap-1.5 px-1 text-gray-500">
                <Building2 className="h-3.5 w-3.5" /> {t.organization_name}
              </span>
            )}
          </div>

          <TicketThread
            ticket={t}
            viewer="admin"
            authorName={name}
            onSent={() => {
              refreshAdminPending();
              onChange({ ...t, status: t.status === "ouvert" ? "en_cours" : t.status, messages_count: (t.messages_count ?? 0) + 1, replied_at: new Date().toISOString() });
            }}
          />
          {t.page && <p className="truncate text-[11px] text-gray-400" title={t.page}>Appareil : {t.page}</p>}

          <div className="flex flex-col gap-2 sm:flex-row">
            {t.status !== "résolu" ? (
              <button
                onClick={() => setStatus("résolu")}
                disabled={saving !== null}
                className="h-11 flex-1 rounded-xl bg-ink text-sm font-semibold text-white hover:bg-ink/90 disabled:opacity-60"
              >
                {saving === "résolu" ? "Enregistrement…" : "Marquer résolu et prévenir le client"}
              </button>
            ) : (
              <button
                onClick={() => setStatus("en_cours")}
                disabled={saving !== null}
                className="h-11 flex-1 rounded-xl border border-gray-200 text-sm font-semibold text-ink hover:bg-gray-50 disabled:opacity-50"
              >
                {saving === "en_cours" ? "Enregistrement…" : "Rouvrir la demande"}
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
