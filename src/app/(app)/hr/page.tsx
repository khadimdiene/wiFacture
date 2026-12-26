"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { UserPlus, Trash2, Mail, Copy, Check, Store as StoreIcon, MessageCircle, X, Pencil } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useOrg, friendlyError } from "@/lib/org-context";
import { ROLE_LABELS } from "@/lib/plans";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { useToast } from "@/components/ui/Toast";

interface Member {
  user_id: string;
  email: string;
  full_name: string | null;
  role: string;
  store_id: string | null;
}
interface Invite {
  id: string;
  email: string;
  role: string;
  store_id: string | null;
  token: string;
  created_at: string;
}

const ROLE_HELP: Record<string, string> = {
  admin: "Tout gérer, sauf supprimer le propriétaire",
  comptable: "Factures, achats, rapports et comptabilité",
  commercial: "Ventes, devis, clients, caisse et stock",
  caissier: "Caisse et stock de la boutique choisie",
  lecture: "Consulter sans rien modifier",
};
const ASSIGNABLE = ["admin", "comptable", "commercial", "caissier", "lecture"];
const ALL_STORES = "";

const selectClass = "h-11 w-full rounded-xl border border-gray-300 bg-white px-3 text-sm text-ink";

export default function TeamPage() {
  const toast = useToast();
  const { isAdmin, userId, stores, plan, usage, org, refresh } = useOrg();
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("caissier");
  const [storeId, setStoreId] = useState<string>(ALL_STORES);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<Member | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [justCreated, setJustCreated] = useState<Invite | null>(null);
  // Modification en cours : un membre (user_id) ou une invitation (id), avec les valeurs choisies.
  const [editing, setEditing] = useState<{ kind: "member" | "invite"; id: string; role: string; store: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const multiStore = stores.length > 1;
  const storeName = (id: string | null) => (id ? stores.find((s) => s.id === id)?.name ?? "Boutique supprimée" : null);

  const load = useCallback(async () => {
    const [{ data: m }, { data: i }] = await Promise.all([
      supabase.rpc("org_members"),
      isAdmin
        ? supabase.from("organization_invites").select("id, email, role, store_id, token, created_at").order("created_at")
        : Promise.resolve({ data: [] }),
    ]);
    setMembers((m ?? []) as Member[]);
    setInvites((i ?? []) as Invite[]);
  }, [isAdmin]);

  useEffect(() => {
    load();
  }, [load]);

  const seats = members.length + invites.length;
  const full = plan?.max_users != null && seats >= plan.max_users;

  const inviteLink = (inv: Invite) => (typeof window !== "undefined" ? `${window.location.origin}/login?invite=${inv.token}` : "");
  const inviteMessage = (inv: Invite) => {
    const store = storeName(inv.store_id);
    return (
      `Bonjour, ${org?.name ?? "notre entreprise"} vous invite sur WURE comme ${ROLE_LABELS[inv.role]?.toLowerCase() ?? inv.role}` +
      `${store ? ` (boutique ${store})` : ""}. Créez votre compte avec ce lien : ${inviteLink(inv)}`
    );
  };

  const copyLink = async (inv: Invite) => {
    try {
      await navigator.clipboard.writeText(inviteLink(inv));
      setCopiedId(inv.id);
      setTimeout(() => setCopiedId(null), 2000);
      toast("Lien copié");
    } catch {
      toast("Copie impossible : appuyez longuement sur le lien pour le copier.", "error");
    }
  };

  const shareWhatsApp = (inv: Invite) => {
    window.open(`https://wa.me/?text=${encodeURIComponent(inviteMessage(inv))}`, "_blank", "noopener,noreferrer");
  };

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!org || !email.trim()) return;
    // Un caissier travaille dans une boutique précise.
    if (role === "caissier" && multiStore && !storeId) {
      setError("Choisissez la boutique dans laquelle ce caissier va encaisser.");
      return;
    }
    setBusy(true);
    setError("");
    const chosenStore = multiStore ? storeId || null : role === "caissier" ? stores[0]?.id ?? null : null;
    const { data, error: err } = await supabase
      .from("organization_invites")
      .insert({ organization_id: org.id, email: email.trim().toLowerCase(), role, store_id: chosenStore, invited_by: userId })
      .select("id, email, role, store_id, token, created_at")
      .single();
    setBusy(false);
    if (err) {
      if (err.message.includes("organization_invites_org_email_idx") || err.code === "23505")
        return setError("Cette personne a déjà une invitation en attente : copiez son lien ci-dessus.");
      return setError(friendlyError(err.message));
    }
    setJustCreated(data as Invite);
    toast("Invitation créée : envoyez-lui le lien");
    setEmail("");
    load();
  };

  const startEdit = (kind: "member" | "invite", id: string, r: string, store: string | null) =>
    setEditing({ kind, id, role: r, store: store ?? ALL_STORES });

  const saveEdit = async () => {
    if (!editing) return;
    if (editing.role === "caissier" && multiStore && !editing.store) {
      return toast("Choisissez la boutique dans laquelle ce caissier va encaisser.", "error");
    }
    const store = multiStore ? editing.store || null : editing.role === "caissier" ? stores[0]?.id ?? null : null;
    setSaving(true);
    let err: { message: string } | null = null;
    if (editing.kind === "member") {
      ({ error: err } = await supabase.rpc("org_update_member", { p_user: editing.id, p_role: editing.role, p_store: store }));
    } else {
      const inv = invites.find((i) => i.id === editing.id);
      const res = await supabase.from("organization_invites").update({ role: editing.role, store_id: store }).eq("id", editing.id).select("id");
      err = res.error;
      // Base pas encore mise à jour (modification non autorisée) : on recrée l'invitation avec le même lien.
      if (!err && (res.data ?? []).length === 0 && inv && org) {
        const del = await supabase.from("organization_invites").delete().eq("id", inv.id);
        err = del.error;
        if (!err) {
          const ins = await supabase
            .from("organization_invites")
            .insert({ organization_id: org.id, email: inv.email, role: editing.role, store_id: store, invited_by: userId, token: inv.token });
          err = ins.error;
        }
      }
    }
    setSaving(false);
    if (err) return toast(`Modification non enregistrée : ${friendlyError(err.message)}`, "error");
    toast(editing.kind === "member" ? "Accès enregistré : il s'applique dès sa prochaine action" : "Invitation modifiée : le lien reste le même");
    setEditing(null);
    load();
  };

  /** Formulaire de modification (rôle + boutique) avec Enregistrer / Annuler. */
  const editor = (label: string) =>
    editing && (
      <div className="mt-3 w-full space-y-3 rounded-xl border border-sky-200 bg-sky-50/50 p-3">
        <div className={`grid gap-2 ${multiStore ? "sm:grid-cols-2" : ""}`}>
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-gray-600">Fonction</span>
            <select
              value={editing.role}
              onChange={(e) => {
                const r = e.target.value;
                setEditing((ed) => ed && { ...ed, role: r, store: r === "caissier" && multiStore && !ed.store ? stores[0]?.id ?? "" : ed.store });
              }}
              className={selectClass}
              aria-label={`Fonction de ${label}`}
            >
              {ASSIGNABLE.map((r) => (
                <option key={r} value={r}>{ROLE_LABELS[r]}</option>
              ))}
            </select>
          </label>
          {multiStore && (
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-gray-600">Boutique</span>
              <select value={editing.store} onChange={(e) => setEditing((ed) => ed && { ...ed, store: e.target.value })} className={selectClass} aria-label={`Boutique de ${label}`}>
                {editing.role === "caissier" ? <option value={ALL_STORES} disabled>Choisir la boutique…</option> : <option value={ALL_STORES}>Toutes les boutiques</option>}
                {stores.map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
              </select>
            </label>
          )}
        </div>
        <p className="text-xs text-gray-500">
          {ROLE_HELP[editing.role]}
          {multiStore && editing.store ? ` · Ne verra que la boutique ${storeName(editing.store)}.` : multiStore ? " · Voit toutes les boutiques." : ""}
        </p>
        <div className="flex gap-2">
          <Button type="button" onClick={saveEdit} disabled={saving} className="h-10 flex-1 rounded-xl bg-sky-600 hover:bg-sky-700 sm:flex-none sm:px-5">
            {saving ? "Enregistrement…" : "Enregistrer"}
          </Button>
          <button type="button" onClick={() => setEditing(null)} className="h-10 flex-1 rounded-xl border border-gray-200 bg-white px-4 text-sm font-semibold text-ink sm:flex-none">
            Annuler
          </button>
        </div>
      </div>
    );

  const remove = async () => {
    if (!removeTarget) return;
    const { error: err } = await supabase.rpc("org_remove_member", { p_user: removeTarget.user_id });
    setRemoveTarget(null);
    if (err) return toast(friendlyError(err.message), "error");
    toast("Membre retiré de l'équipe");
    load();
    refresh();
  };

  const cancelInvite = async (id: string) => {
    const { error: err } = await supabase.from("organization_invites").delete().eq("id", id);
    if (err) return toast(friendlyError(err.message), "error");
    if (justCreated?.id === id) setJustCreated(null);
    toast("Invitation annulée");
    load();
  };

  const onRoleChange = (r: string) => {
    setRole(r);
    setError("");
    // Caissier : boutique obligatoire. Autres rôles : toutes les boutiques par défaut.
    if (r === "caissier" && multiStore && !storeId) setStoreId(stores[0]?.id ?? ALL_STORES);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h2 className="font-display text-2xl font-bold text-ink">Équipe</h2>
        <p className="text-sm text-gray-500">
          {usage.users} membre{usage.users > 1 ? "s" : ""}
          {plan?.max_users != null ? ` sur ${plan.max_users} avec le forfait ${plan.name}` : " · utilisateurs illimités"}
        </p>
      </div>

      <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white">
        {members.map((m) => {
          const editable = isAdmin && m.role !== "owner" && m.user_id !== userId;
          return (
            <li key={m.user_id} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-100 font-semibold text-sky-800">
                {(m.full_name || m.email).charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink">
                  {m.full_name || m.email} {m.user_id === userId && <span className="text-xs font-normal text-gray-500">(vous)</span>}
                </p>
                <p className="truncate text-xs text-gray-500">{m.email}</p>
                <p className="mt-1 flex flex-wrap gap-1.5">
                  <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700">{ROLE_LABELS[m.role] ?? m.role}</span>
                  {multiStore && (
                    <span className="rounded-full bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-800">{storeName(m.store_id) ?? "Toutes les boutiques"}</span>
                  )}
                </p>
              </div>
              {editable && !(editing?.kind === "member" && editing.id === m.user_id) && (
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => startEdit("member", m.user_id, m.role, m.store_id)}
                    className="flex h-9 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-xs font-semibold text-ink hover:bg-gray-50"
                    aria-label={`Modifier les droits de ${m.email}`}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Modifier
                  </button>
                  <button onClick={() => setRemoveTarget(m)} className="rounded-lg p-2 text-red-500 hover:bg-red-50" aria-label={`Retirer ${m.email}`}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              )}
              {editing?.kind === "member" && editing.id === m.user_id && editor(m.email)}
            </li>
          );
        })}
        {invites.map((i) => (
          <li key={i.id} className="space-y-3 px-4 py-3.5">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-wax-light text-amber-800">
                <Mail className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink">{i.email}</p>
                <p className="truncate text-xs text-gray-500">
                  En attente · {ROLE_LABELS[i.role]} · {storeName(i.store_id) ?? "Toutes les boutiques"}
                </p>
              </div>
              {!(editing?.kind === "invite" && editing.id === i.id) && (
                <button
                  onClick={() => startEdit("invite", i.id, i.role, i.store_id)}
                  className="flex h-9 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-xs font-semibold text-ink hover:bg-gray-50"
                  aria-label={`Modifier l'invitation de ${i.email}`}
                >
                  <Pencil className="h-3.5 w-3.5" /> Modifier
                </button>
              )}
              <button onClick={() => cancelInvite(i.id)} className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600" aria-label={`Annuler l'invitation de ${i.email}`}>
                <X className="h-4 w-4" />
              </button>
            </div>
            {editing?.kind === "invite" && editing.id === i.id && editor(i.email)}
            <div className="grid grid-cols-2 gap-2 sm:ml-[3.25rem] sm:flex">
              <button
                type="button"
                onClick={() => copyLink(i)}
                className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-xs font-semibold text-ink hover:bg-gray-50"
              >
                {copiedId === i.id ? <Check className="h-4 w-4 text-cash" /> : <Copy className="h-4 w-4" />}
                {copiedId === i.id ? "Copié" : "Copier le lien"}
              </button>
              <button
                type="button"
                onClick={() => shareWhatsApp(i)}
                className="flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#25D366] px-3 text-xs font-semibold text-white hover:bg-[#1ebe5b]"
              >
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </button>
            </div>
          </li>
        ))}
      </ul>

      {isAdmin && justCreated && invites.some((i) => i.id === justCreated.id) && (
        <div className="fade-in rounded-2xl border border-cash/30 bg-emerald-50 p-4">
          <p className="font-semibold text-ink">Invitation prête pour {justCreated.email}</p>
          <p className="mt-1 text-sm text-gray-600">
            Envoyez-lui ce lien : en créant son compte, il rejoindra {org?.name} comme {ROLE_LABELS[justCreated.role]?.toLowerCase()}
            {storeName(justCreated.store_id) ? ` de la boutique ${storeName(justCreated.store_id)}` : ""}. Le lien ne sert qu&apos;une fois.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button type="button" onClick={() => copyLink(justCreated)} className="h-11 rounded-xl border border-gray-200 bg-white text-ink hover:bg-gray-50">
              {copiedId === justCreated.id ? <Check className="mr-1.5 h-4 w-4 text-cash" /> : <Copy className="mr-1.5 h-4 w-4" />}
              {copiedId === justCreated.id ? "Copié" : "Copier"}
            </Button>
            <Button type="button" onClick={() => shareWhatsApp(justCreated)} className="h-11 rounded-xl bg-[#25D366] text-white hover:bg-[#1ebe5b]">
              <MessageCircle className="mr-1.5 h-4 w-4" /> WhatsApp
            </Button>
          </div>
        </div>
      )}

      {isAdmin && (
        <form onSubmit={invite} className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5">
          <h3 className="flex items-center gap-2 font-display text-base font-bold text-ink">
            <UserPlus className="h-5 w-5 text-sky-700" /> Inviter un collaborateur
          </h3>
          {full ? (
            <p className="rounded-xl bg-wax-light px-4 py-3 text-sm text-amber-900">
              Le forfait {plan?.name} permet {plan?.max_users} utilisateur{plan!.max_users! > 1 ? "s" : ""}.{" "}
              <Link href="/settings?tab=billing" className="font-semibold underline">Passer à un forfait supérieur</Link>
            </p>
          ) : (
            <>
              <label className="block space-y-1.5">
                <span className="text-sm font-medium text-gray-700">Email du collaborateur</span>
                <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@exemple.com" className="h-11 rounded-xl text-base" />
              </label>
              <div className={`grid gap-3 ${multiStore ? "sm:grid-cols-2" : ""}`}>
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium text-gray-700">Rôle</span>
                  <select value={role} onChange={(e) => onRoleChange(e.target.value)} className={selectClass}>
                    {ASSIGNABLE.map((r) => (
                      <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                    ))}
                  </select>
                </label>
                {multiStore && (
                  <label className="block space-y-1.5">
                    <span className="flex items-center gap-1.5 text-sm font-medium text-gray-700">
                      <StoreIcon className="h-4 w-4 text-gray-400" /> Boutique
                    </span>
                    <select value={storeId} onChange={(e) => { setStoreId(e.target.value); setError(""); }} className={selectClass}>
                      {role === "caissier" ? (
                        <option value={ALL_STORES} disabled>Choisir la boutique…</option>
                      ) : (
                        <option value={ALL_STORES}>Toutes les boutiques</option>
                      )}
                      {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </label>
                )}
              </div>
              <p className="text-xs text-gray-500">
                {ROLE_HELP[role]}
                {multiStore && storeId ? ` · Il ne verra que la boutique ${storeName(storeId)}.` : ""}
              </p>
              {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
              <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl bg-sky-600 hover:bg-sky-700 sm:w-auto">
                {busy ? "Création…" : "Créer le lien d'invitation"}
              </Button>
              <p className="text-xs text-gray-500">
                Chaque invitation a son propre lien. En l&apos;ouvrant, la personne voit le nom de votre entreprise et rejoint votre équipe, sans créer de nouvelle entreprise.
              </p>
            </>
          )}
        </form>
      )}

      <ConfirmModal
        isOpen={!!removeTarget}
        title="Retirer ce membre ?"
        message={`${removeTarget?.email} n'aura plus accès à votre entreprise. Son compte WURE reste actif.`}
        confirmLabel="Retirer"
        onConfirm={remove}
        onCancel={() => setRemoveTarget(null)}
      />
    </div>
  );
}
