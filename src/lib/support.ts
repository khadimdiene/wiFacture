// Demandes de support (bugs, questions, idées) envoyées par les utilisateurs.
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export type TicketCategory = "bug" | "question" | "idee";
export type TicketStatus = "ouvert" | "en_cours" | "résolu";

export interface Ticket {
  id: string;
  number: number;
  category: TicketCategory;
  subject: string;
  message: string;
  page: string | null;
  status: TicketStatus;
  admin_reply: string | null;
  created_at: string;
  replied_at: string | null;
  resolved_at: string | null;
  seen_at: string | null;
  attachments?: string[];
}

export const CATEGORY_LABEL: Record<TicketCategory, string> = {
  bug: "Un problème",
  question: "Une question",
  idee: "Une idée",
};

export const STATUS_LABEL: Record<TicketStatus, string> = {
  ouvert: "Envoyé",
  en_cours: "En cours",
  résolu: "Résolu",
};

export const STATUS_STYLE: Record<TicketStatus, string> = {
  ouvert: "bg-gray-100 text-gray-700",
  en_cours: "bg-wax-light text-amber-900",
  résolu: "bg-sky-50 text-sky-800",
};

export function isUnread(t: Ticket) {
  return Boolean(t.replied_at && (!t.seen_at || new Date(t.seen_at) < new Date(t.replied_at)));
}

/** Prévient l'équipe (ou l'utilisateur) par email. Sans clé email configurée, ne fait rien. */
export async function notifySupport(id: string, event: "new" | "update" | "reply") {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return;
    await fetch("/api/support/notify", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ id, event }),
    });
  } catch {
    // L'email est un bonus : la demande est déjà enregistrée.
  }
}

// Nombre de réponses non lues, partagé entre le menu latéral et le menu mobile (une seule requête).
let unreadCache: { at: number; value: Promise<number> } | null = null;
function fetchUnread(): Promise<number> {
  if (unreadCache && Date.now() - unreadCache.at < 60_000) return unreadCache.value;
  const value = Promise.resolve(supabase.rpc("support_unread_count")).then(({ data, error }) =>
    !error && typeof data === "number" ? data : 0,
  ).catch(() => 0);
  unreadCache = { at: Date.now(), value };
  return value;
}

export function useSupportUnread() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    fetchUnread().then((n) => alive && setCount(n));
    const onSeen = () => {
      unreadCache = { at: Date.now(), value: Promise.resolve(0) };
      setCount(0);
    };
    window.addEventListener("support:seen", onSeen);
    return () => {
      alive = false;
      window.removeEventListener("support:seen", onSeen);
    };
  }, []);
  return count;
}

// Super administrateur : nombre de demandes à traiter (pastille du menu Administration).
let pendingCache: { at: number; value: Promise<number> } | null = null;
function fetchPending(force = false): Promise<number> {
  if (!force && pendingCache && Date.now() - pendingCache.at < 60_000) return pendingCache.value;
  const value = Promise.resolve(supabase.rpc("admin_support_pending"))
    .then(({ data, error }) => (!error && typeof data === "number" ? data : 0))
    .catch(() => 0);
  pendingCache = { at: Date.now(), value };
  return value;
}

/** À appeler après avoir traité une demande : les pastilles se mettent à jour. */
export function refreshAdminPending() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("admin-support:changed"));
}

export function useAdminPending(enabled: boolean) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const run = (force = false) => fetchPending(force).then((n) => alive && setCount(n));
    run();
    const onChange = () => run(true);
    const timer = setInterval(() => run(true), 120_000);
    window.addEventListener("admin-support:changed", onChange);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("admin-support:changed", onChange);
    };
  }, [enabled]);
  return enabled ? count : 0;
}
