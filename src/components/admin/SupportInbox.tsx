"use client";

import { useState } from "react";
import { ChevronDown, Bug, HelpCircle, Lightbulb, Mail, Building2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { friendlyError } from "@/lib/org-context";
import { useToast } from "@/components/ui/Toast";
import { Attachments } from "@/components/support/Attachments";
import { CATEGORY_LABEL, STATUS_LABEL, STATUS_STYLE, notifySupport, type TicketCategory, type TicketStatus } from "@/lib/support";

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
}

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
  const [reply, setReply] = useState(t.admin_reply ?? "");
  const [saving, setSaving] = useState<TicketStatus | null>(null);
  const Icon = ICON[t.category];

  const save = async (status: TicketStatus) => {
    setSaving(status);
    const { data, error } = await supabase.rpc("admin_update_ticket", { p_id: t.id, p_status: status, p_reply: reply });
    setSaving(null);
    if (error) return toast(friendlyError(error.message), "error");
    onChange({ ...t, ...(data as Partial<AdminTicket>) });
    toast(status === "résolu" ? `Demande #${t.number} marquée résolue` : `Réponse envoyée pour la demande #${t.number}`);
    notifySupport(t.id, "update");
  };

  return (
    <li className={`rounded-2xl border bg-white ${t.status === "ouvert" ? "border-sky-200" : "border-gray-200"}`}>
      <button onClick={onToggle} aria-expanded={expanded} className="flex w-full items-center gap-3 px-4 py-3.5 text-left">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700" title={CATEGORY_LABEL[t.category]}>
          <Icon className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-ink">{t.subject}</span>
          <span className="block truncate text-xs text-gray-500">
            #{t.number} · {t.full_name || t.email} · {fmt(t.created_at)}
            {t.attachments?.length ? ` · ${t.attachments.length} capture(s)` : ""}
          </span>
        </span>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLE[t.status]}`}>{STATUS_LABEL[t.status]}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>

      {expanded && (
        <div className="space-y-3 border-t border-gray-100 px-4 py-4">
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
            <a href={`mailto:${t.email}?subject=${encodeURIComponent(`Votre demande #${t.number}`)}`} className="inline-flex items-center gap-1 font-medium text-sky-700">
              <Mail className="h-3.5 w-3.5" /> {t.email}
            </a>
            {t.organization_name && (
              <span className="inline-flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5" /> {t.organization_name}
              </span>
            )}
          </div>
          <p className="whitespace-pre-wrap text-sm text-ink">{t.message}</p>
          <Attachments paths={t.attachments} />
          {t.page && <p className="truncate text-[11px] text-gray-400" title={t.page}>Appareil : {t.page}</p>}

          <label className="block">
            <span className="text-xs font-semibold text-gray-500">Réponse (visible par l&apos;utilisateur, envoyée par email)</span>
            <textarea
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              rows={3}
              maxLength={4000}
              placeholder="Ex. : C'est corrigé, rechargez la page. Merci !"
              className="mt-1.5 w-full rounded-xl border border-gray-200 px-3.5 py-3 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100"
            />
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              onClick={() => save("résolu")}
              disabled={saving !== null}
              className="h-11 flex-1 rounded-xl bg-sky-600 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
            >
              {saving === "résolu" ? "Enregistrement…" : "Marquer résolu"}
            </button>
            <button
              onClick={() => save("en_cours")}
              disabled={saving !== null || (!reply.trim() && t.status === "en_cours")}
              className="h-11 flex-1 rounded-xl border border-gray-200 text-sm font-semibold text-ink hover:bg-gray-50 disabled:opacity-50"
            >
              {saving === "en_cours" ? "Envoi…" : t.status === "résolu" ? "Rouvrir" : "Répondre · en cours"}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
