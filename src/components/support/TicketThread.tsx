"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Send } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { friendlyError } from "@/lib/org-context";
import { useToast } from "@/components/ui/Toast";
import { Attachments } from "@/components/support/Attachments";
import { notifySupport } from "@/lib/support";

export interface ThreadMessage {
  id: string;
  from_admin: boolean;
  body: string;
  attachments: string[] | null;
  created_at: string;
}

const fmt = (d: string) => new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * Conversation d'une demande de support, partagée par le client (page Support) et l'équipe (administration).
 * Le premier message est la demande elle-même ; les suivants viennent de support_messages.
 */
export function TicketThread({
  ticket, viewer, authorName, onSent,
}: {
  ticket: { id: string; number: number; message: string; created_at: string; attachments?: string[] | null; status: string };
  viewer: "client" | "admin";
  /** Nom du client (affiché côté équipe). */
  authorName?: string;
  onSent?: (m: ThreadMessage) => void;
}) {
  const toast = useToast();
  const [messages, setMessages] = useState<ThreadMessage[] | null>(null);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLLIElement>(null);

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("support_messages")
      .select("id, from_admin, body, attachments, created_at")
      .eq("ticket_id", ticket.id)
      .order("created_at");
    setMessages((data ?? []) as ThreadMessage[]);
  }, [ticket.id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages?.length]);

  const send = async () => {
    const text = body.trim();
    if (!text) return;
    setSending(true);
    const { data, error } = await supabase.rpc("support_send_message", { p_ticket: ticket.id, p_body: text });
    setSending(false);
    if (error) return toast(friendlyError(error.message), "error");
    const m = data as ThreadMessage;
    setMessages((list) => [...(list ?? []), m]);
    setBody("");
    onSent?.(m);
    notifySupport(ticket.id, viewer === "admin" ? "update" : "reply");
    toast(viewer === "admin" ? `Réponse envoyée au client (demande #${ticket.number})` : "Message envoyé à l'équipe WiFacture");
  };

  const mine = (fromAdmin: boolean) => (viewer === "admin" ? fromAdmin : !fromAdmin);
  const who = (fromAdmin: boolean) =>
    fromAdmin ? (viewer === "admin" ? "Vous (équipe)" : "Équipe WiFacture") : viewer === "admin" ? authorName || "Client" : "Vous";

  const bubble = (key: string, fromAdmin: boolean, text: string, at: string, files?: string[] | null) => (
    <li key={key} className={`flex ${mine(fromAdmin) ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 ${mine(fromAdmin) ? "rounded-br-md bg-sky-600 text-white" : "rounded-bl-md bg-gray-100 text-ink"}`}>
        <p className={`text-[11px] font-semibold ${mine(fromAdmin) ? "text-white/75" : "text-gray-500"}`}>
          {who(fromAdmin)} · {fmt(at)}
        </p>
        <p className="mt-0.5 whitespace-pre-wrap break-words text-sm">{text}</p>
        {files && files.length > 0 && (
          <div className="mt-2">
            <Attachments paths={files} />
          </div>
        )}
      </div>
    </li>
  );

  return (
    <div className="space-y-3">
      <ul className="max-h-[50vh] space-y-2 overflow-y-auto overscroll-contain pr-1">
        {bubble("first", false, ticket.message, ticket.created_at, ticket.attachments)}
        {messages === null ? (
          <li className="skeleton h-12 w-2/3 rounded-2xl" />
        ) : (
          messages.map((m) => bubble(m.id, m.from_admin, m.body, m.created_at, m.attachments))
        )}
        {messages !== null && messages.length === 0 && viewer === "client" && (
          <li className="text-center text-xs text-gray-500">Bien reçu. Nous vous répondons ici et par email.</li>
        )}
        <li ref={endRef} aria-hidden />
      </ul>
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value.slice(0, 4000))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              send();
            }
          }}
          rows={2}
          placeholder={viewer === "admin" ? "Répondre au client…" : ticket.status === "résolu" ? "Le problème revient ? Écrivez ici, la demande sera rouverte." : "Ajouter un message…"}
          aria-label="Votre message"
          className="min-h-[3rem] flex-1 resize-y rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100"
        />
        <button
          disabled={sending || !body.trim()}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50"
          aria-label="Envoyer le message"
        >
          <Send className="h-5 w-5" />
        </button>
      </form>
    </div>
  );
}
