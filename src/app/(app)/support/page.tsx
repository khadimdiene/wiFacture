"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Search, LifeBuoy, ChevronDown, Bug, HelpCircle, Lightbulb, MessageCircle, ImagePlus, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useOrg, friendlyError } from "@/lib/org-context";
import { whatsappLink } from "@/lib/plans";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { Attachments } from "@/components/support/Attachments";
import { compressImage } from "@/lib/images";

const MAX_SHOTS = 3;
import {
  CATEGORY_LABEL,
  STATUS_LABEL,
  STATUS_STYLE,
  isUnread,
  notifySupport,
  type Ticket,
  type TicketCategory,
} from "@/lib/support";

const fmt = (d: string) =>
  new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const CATEGORY_ICON = { bug: Bug, question: HelpCircle, idee: Lightbulb } as const;

export default function SupportPage() {
  const { userId } = useOrg();
  const toast = useToast();

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("support_tickets")
      .select("id, number, category, subject, message, page, status, admin_reply, created_at, replied_at, resolved_at, seen_at, attachments")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });
    if (error) {
      // Base pas encore mise à jour (script SQL à relancer) : on oriente vers WhatsApp.
      setUnavailable(true);
      setLoading(false);
      return;
    }
    const list = (data ?? []) as Ticket[];
    setTickets(list);
    setLoading(false);
    // Les nouvelles réponses sont affichées : on les marque comme lues (la pastille du menu disparaît).
    if (list.some(isUnread)) {
      setOpen(list.find(isUnread)?.id ?? null);
      await supabase.rpc("support_mark_seen");
      window.dispatchEvent(new Event("support:seen"));
    }
  }, [userId]);

  useEffect(() => {
    // Chargement initial des demandes (la mise à jour de l'état arrive après la réponse du serveur).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (userId) load();
  }, [userId, load]);

  const q = search.trim().toLowerCase();
  const visible = tickets.filter((t) => !q || t.subject.toLowerCase().includes(q) || String(t.number) === q.replace("#", ""));

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold text-ink">Support</h2>
          <p className="text-sm text-gray-500">Un problème, une question ? Écrivez-nous : la réponse arrive ici.</p>
        </div>
        <button
          onClick={() => setCreating(true)}
          disabled={unavailable}
          className="hidden h-11 items-center gap-2 rounded-xl bg-sky-600 px-5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-50 sm:inline-flex"
        >
          <Plus className="h-4 w-4" /> Nouvelle demande
        </button>
      </div>

      {tickets.length > 0 && !unavailable && (
        <button
          onClick={() => setCreating(true)}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-sky-600 text-sm font-semibold text-white sm:hidden"
        >
          <Plus className="h-5 w-5" /> Nouvelle demande
        </button>
      )}

      {(tickets.length > 0 || loading) && (
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par sujet ou numéro"
            className="h-11 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100"
          />
        </div>
      )}

      {unavailable ? (
        <div className="rounded-3xl border border-gray-200 bg-white px-6 py-10 text-center">
          <p className="font-display text-lg font-bold text-ink">Le support en ligne arrive très bientôt</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-gray-500">En attendant, écrivez-nous sur WhatsApp : nous répondons vite.</p>
          <a
            href={whatsappLink("Bonjour, j'ai besoin d'aide sur WiFacture.")}
            target="_blank"
            rel="noreferrer"
            className="mt-6 inline-flex h-12 items-center gap-2 rounded-xl bg-wax px-6 text-sm font-semibold text-ink hover:bg-wax-dark"
          >
            <MessageCircle className="h-4 w-4" /> Écrire sur WhatsApp
          </a>
        </div>
      ) : loading ? (
        <div className="space-y-3" aria-label="Chargement">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-[4.5rem]" />
          ))}
        </div>
      ) : tickets.length === 0 ? (
        <div className="rounded-3xl border border-gray-200 bg-white px-6 py-12 text-center">
          <span className="icon-glow mx-auto flex h-14 w-14 items-center justify-center text-sky-600">
            <LifeBuoy className="h-8 w-8" />
          </span>
          <p className="mt-4 font-display text-lg font-bold text-ink">Aucune demande pour l&apos;instant</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-gray-500">
            Quelque chose ne marche pas comme prévu ? Décrivez-le en deux phrases, nous le corrigeons.
          </p>
          <button
            onClick={() => setCreating(true)}
            className="mt-6 inline-flex h-12 items-center gap-2 rounded-xl bg-wax px-6 text-sm font-semibold text-ink hover:bg-wax-dark"
          >
            <Plus className="h-4 w-4" /> Signaler un problème
          </button>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {visible.map((t) => {
            const Icon = CATEGORY_ICON[t.category];
            const expanded = open === t.id;
            const unread = isUnread(t);
            return (
              <li key={t.id} className={`rounded-2xl border bg-white ${unread ? "border-sky-300" : "border-gray-200"}`}>
                <button
                  onClick={() => setOpen(expanded ? null : t.id)}
                  aria-expanded={expanded}
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-semibold text-ink">{t.subject}</span>
                      {unread && <span className="h-2 w-2 shrink-0 rounded-full bg-wax" aria-label="Nouvelle réponse" />}
                    </span>
                    <span className="block text-xs text-gray-500">
                      #{t.number} · {fmt(t.created_at)}
                    </span>
                  </span>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLE[t.status]}`}>
                    {STATUS_LABEL[t.status]}
                  </span>
                  <ChevronDown className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${expanded ? "rotate-180" : ""}`} />
                </button>
                {expanded && (
                  <div className="space-y-3 border-t border-gray-100 px-4 py-4">
                    <div>
                      <p className="text-xs font-semibold text-gray-500">Votre message</p>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-ink">{t.message}</p>
                      <div className="mt-2"><Attachments paths={t.attachments} /></div>
                    </div>
                    {t.admin_reply ? (
                      <div className="rounded-xl bg-sky-50 p-3.5">
                        <p className="text-xs font-semibold text-sky-800">
                          Réponse de l&apos;équipe{t.replied_at ? ` · ${fmt(t.replied_at)}` : ""}
                        </p>
                        <p className="mt-1 whitespace-pre-wrap text-sm text-ink">{t.admin_reply}</p>
                      </div>
                    ) : (
                      <p className="text-sm text-gray-500">Bien reçu. Nous vous répondons ici et par email.</p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
          {visible.length === 0 && <p className="py-8 text-center text-sm text-gray-500">Aucune demande ne correspond.</p>}
        </ul>
      )}

      <a
        href={whatsappLink("Bonjour, j'ai besoin d'aide sur WiFacture.")}
        target="_blank"
        rel="noreferrer"
        className="flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-medium text-gray-500 hover:text-sky-700"
      >
        <MessageCircle className="h-4 w-4" /> C&apos;est urgent ? Écrivez-nous sur WhatsApp
      </a>

      <NewTicketModal
        isOpen={creating}
        onClose={() => setCreating(false)}
        onCreated={(t) => {
          setCreating(false);
          setTickets((list) => [t, ...list]);
          setOpen(t.id);
          toast(`Demande #${t.number} envoyée. Nous vous répondons ici et par email.`);
          notifySupport(t.id, "new");
        }}
      />
    </div>
  );
}

function NewTicketModal({ isOpen, onClose, onCreated }: { isOpen: boolean; onClose: () => void; onCreated: (t: Ticket) => void }) {
  const { userId } = useOrg();
  const [shots, setShots] = useState<{ blob: Blob; preview: string }[]>([]);
  const [category, setCategory] = useState<TicketCategory>("bug");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError("");
    const device = typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 160) : null;
    // Les captures vont dans un dossier privé à votre nom : seuls vous et l'équipe WiFacture les voient.
    const paths: string[] = [];
    for (const s of shots) {
      const path = `${userId}/${crypto.randomUUID()}.jpg`;
      const { error: upErr } = await supabase.storage.from("support").upload(path, s.blob, { contentType: "image/jpeg" });
      if (upErr) {
        setSending(false);
        return setError(`La capture n'a pas pu être envoyée : ${friendlyError(upErr.message)}. Réessayez ou retirez-la.`);
      }
      paths.push(path);
    }
    const args: Record<string, unknown> = { p_category: category, p_subject: subject, p_message: message, p_page: device };
    if (paths.length) args.p_attachments = paths;
    const { data, error: err } = await supabase.rpc("support_create_ticket", args);
    setSending(false);
    if (err) return setError(friendlyError(err.message));
    shots.forEach((s) => URL.revokeObjectURL(s.preview));
    setShots([]);
    setSubject("");
    setMessage("");
    setCategory("bug");
    onCreated(data as Ticket);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Nouvelle demande">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Type de demande">
          {(Object.keys(CATEGORY_LABEL) as TicketCategory[]).map((c) => {
            const Icon = CATEGORY_ICON[c];
            const active = category === c;
            return (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setCategory(c)}
                className={`flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-xs font-semibold ${
                  active ? "border-sky-500 bg-sky-50 text-sky-800" : "border-gray-200 text-gray-600"
                }`}
              >
                <Icon className="h-5 w-5" />
                {CATEGORY_LABEL[c]}
              </button>
            );
          })}
        </div>

        <label className="block">
          <span className="text-sm font-semibold text-ink">Sujet</span>
          <input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            required
            minLength={3}
            maxLength={140}
            placeholder={category === "bug" ? "Ex. : la caisse ne valide pas la vente" : "En quelques mots"}
            className="mt-1.5 h-12 w-full rounded-xl border border-gray-200 px-3.5 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100"
          />
        </label>

        <label className="block">
          <span className="text-sm font-semibold text-ink">{category === "bug" ? "Que s'est-il passé ?" : "Votre message"}</span>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            required
            minLength={5}
            maxLength={4000}
            rows={5}
            placeholder={category === "bug" ? "Ce que vous avez fait, puis ce qui s'est affiché." : ""}
            className="mt-1.5 w-full rounded-xl border border-gray-200 px-3.5 py-3 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-100"
          />
        </label>

        <div className="space-y-2">
          <p className="text-sm font-semibold text-ink">
            Captures d&apos;écran <span className="font-normal text-gray-400">({category === "bug" ? "très utile" : "facultatif"}, {MAX_SHOTS} maximum)</span>
          </p>
          {category === "bug" && (
            <p className="rounded-xl bg-wax-light px-3.5 py-2.5 text-xs leading-relaxed text-amber-900">
              Faites une capture de l&apos;écran où le problème apparaît, puis joignez-la ici. Sur Android : bouton marche + volume bas.
              Sur iPhone : bouton latéral + volume haut. Sur ordinateur : touche Impr. écran ou Windows + Maj + S.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {shots.map((s, i) => (
              <div key={s.preview} className="relative h-20 w-20 overflow-hidden rounded-lg border border-gray-200">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.preview} alt={`Capture ${i + 1}`} className="h-full w-full object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(s.preview);
                    setShots((l) => l.filter((x) => x !== s));
                  }}
                  className="absolute right-1 top-1 rounded-full bg-ink/70 p-1 text-white"
                  aria-label={`Retirer la capture ${i + 1}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
            {shots.length < MAX_SHOTS && (
              <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-gray-300 text-[11px] font-medium text-gray-600 hover:border-sky-400">
                <ImagePlus className="h-5 w-5" /> Joindre
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  onChange={async (e) => {
                    const files = Array.from(e.target.files ?? []).slice(0, MAX_SHOTS - shots.length);
                    e.target.value = "";
                    for (const f of files) {
                      try {
                        const blob = await compressImage(f, 1600, 0.85);
                        setShots((l) => (l.length >= MAX_SHOTS ? l : [...l, { blob, preview: URL.createObjectURL(blob) }]));
                      } catch (er) {
                        setError(er instanceof Error ? er.message : "Image illisible");
                      }
                    }
                  }}
                />
              </label>
            )}
          </div>
        </div>

        {error && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</p>}

        <button
          type="submit"
          disabled={sending}
          className="h-12 w-full rounded-xl bg-sky-600 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
        >
          {sending ? (shots.length ? "Envoi des captures…" : "Envoi…") : "Envoyer la demande"}
        </button>
      </form>
    </Modal>
  );
}
