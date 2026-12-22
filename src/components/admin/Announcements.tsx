"use client";

import { useCallback, useEffect, useState } from "react";
import { Megaphone, Trash2, Mail } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { friendlyError } from "@/lib/org-context";
import { useToast } from "@/components/ui/Toast";
import { ConfirmModal } from "@/components/ui/ConfirmModal";

interface Row {
  id: string;
  title: string;
  body: string;
  link: string | null;
  created_at: string;
  emailed_at: string | null;
}

const fmt = (d: string) => new Date(d).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Annonces : une nouveauté publiée ici apparaît dans la cloche de tous les utilisateurs (et par email si demandé). */
export function Announcements() {
  const toast = useToast();
  const [list, setList] = useState<Row[] | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [email, setEmail] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState<Row | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from("announcements").select("id, title, body, link, created_at, emailed_at").order("created_at", { ascending: false }).limit(50);
    setList((data ?? []) as Row[]);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const sendEmail = async (id: string) => {
    const { data: sess } = await supabase.auth.getSession();
    const res = await fetch("/api/admin/announce", {
      method: "POST",
      headers: { Authorization: `Bearer ${sess.session?.access_token ?? ""}`, "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) return toast(out.error ?? "Envoi des emails impossible.", "error");
    toast(`Annonce envoyée par email à ${out.sent} propriétaire(s)${out.failed ? `, ${out.failed} échec(s)` : ""}`, out.failed ? "error" : undefined);
    load();
  };

  const publish = async (e: React.FormEvent) => {
    e.preventDefault();
    const l = link.trim();
    if (l && !/^(https:\/\/|\/)/.test(l)) return toast("Le lien doit commencer par https:// ou / (page de l'application)", "error");
    setBusy(true);
    const { data, error } = await supabase.rpc("admin_publish_announcement", { p_title: title, p_body: body, p_link: l || null });
    if (error) {
      setBusy(false);
      return toast(friendlyError(error.message), "error");
    }
    toast("Annonce publiée : tous les utilisateurs la voient dans leurs notifications");
    setTitle("");
    setBody("");
    setLink("");
    if (email) await sendEmail((data as Row).id);
    setBusy(false);
    load();
  };

  const remove = async (r: Row) => {
    setToDelete(null);
    const { error } = await supabase.rpc("admin_delete_announcement", { p_id: r.id });
    if (error) return toast(friendlyError(error.message), "error");
    toast("Annonce supprimée");
    load();
  };

  const input = "w-full rounded-xl border border-gray-200 px-3.5 text-sm focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100";
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
      <form onSubmit={publish} className="space-y-3 rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
        <p className="flex items-center gap-2 font-display text-lg font-bold text-ink">
          <Megaphone className="h-5 w-5 text-sky-600" /> Annoncer une mise à jour
        </p>
        <p className="text-sm text-gray-500">Le message apparaît dans la cloche de notifications de tous les utilisateurs.</p>
        <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 120))} placeholder="Titre, ex. : Nouvelle clôture de caisse" required minLength={3} className={`${input} h-11`} aria-label="Titre" />
        <textarea value={body} onChange={(e) => setBody(e.target.value.slice(0, 2000))} rows={5} required placeholder="Ce qui change pour vos clients, en deux ou trois phrases." className={`${input} py-3`} aria-label="Message" />
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Lien facultatif, ex. : /pos" className={`${input} h-11`} aria-label="Lien" />
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} className="h-4 w-4 rounded border-gray-300 text-sky-600" />
          Envoyer aussi par email aux propriétaires
        </label>
        <button disabled={busy || title.trim().length < 3 || !body.trim()} className="h-11 w-full rounded-xl bg-sky-600 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50">
          {busy ? "Publication…" : "Publier l'annonce"}
        </button>
      </form>

      <section>
        <h3 className="mb-2 font-display text-lg font-bold text-ink">Annonces publiées</h3>
        {list === null ? (
          <div className="skeleton h-24 rounded-2xl" />
        ) : list.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500">Aucune annonce pour l&apos;instant.</p>
        ) : (
          <ul className="space-y-2">
            {list.map((r) => (
              <li key={r.id} className="rounded-2xl border border-gray-200 bg-white p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink">{r.title}</p>
                    <p className="text-xs text-gray-500">
                      {fmt(r.created_at)}
                      {r.emailed_at ? ` · envoyée par email le ${fmt(r.emailed_at)}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    {!r.emailed_at && (
                      <button onClick={() => sendEmail(r.id)} className="flex h-9 w-9 items-center justify-center rounded-lg text-sky-700 hover:bg-sky-50" aria-label="Envoyer par email" title="Envoyer par email">
                        <Mail className="h-4 w-4" />
                      </button>
                    )}
                    <button onClick={() => setToDelete(r)} className="flex h-9 w-9 items-center justify-center rounded-lg text-red-600 hover:bg-red-50" aria-label="Supprimer l'annonce">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm text-gray-600">{r.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <ConfirmModal
        isOpen={!!toDelete}
        title="Supprimer cette annonce ?"
        message={`« ${toDelete?.title ?? ""} » disparaîtra des notifications de tous les utilisateurs. Cette action est définitive.`}
        confirmLabel="Supprimer"
        onConfirm={() => toDelete && remove(toDelete)}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
