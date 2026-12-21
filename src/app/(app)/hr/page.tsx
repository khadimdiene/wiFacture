"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { UserPlus, Trash2, Mail, Copy, Check } from "lucide-react";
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
  created_at: string;
}

const ROLE_HELP: Record<string, string> = {
  admin: "Tout gérer, sauf supprimer le propriétaire",
  comptable: "Factures, achats, rapports et comptabilité",
  commercial: "Ventes, devis, clients, caisse et stock",
  caissier: "Caisse et stock d'une boutique",
  lecture: "Consulter sans rien modifier",
};
const ASSIGNABLE = ["admin", "comptable", "commercial", "caissier", "lecture"];

export default function TeamPage() {
  const toast = useToast();
  const { isAdmin, userId, stores, plan, usage, org, refresh } = useOrg();
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("caissier");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<Member | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const [{ data: m }, { data: i }] = await Promise.all([
      supabase.rpc("org_members"),
      isAdmin ? supabase.from("organization_invites").select("id, email, role, created_at").order("created_at") : Promise.resolve({ data: [] }),
    ]);
    setMembers((m ?? []) as Member[]);
    setInvites((i ?? []) as Invite[]);
  }, [isAdmin]);

  useEffect(() => {
    load();
  }, [load]);

  const seats = members.length + invites.length;
  const full = plan?.max_users != null && seats >= plan.max_users;

  const invite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!org || !email.trim()) return;
    setBusy(true);
    setError("");
    const { error: err } = await supabase.from("organization_invites").insert({ organization_id: org.id, email: email.trim().toLowerCase(), role, invited_by: userId });
    setBusy(false);
    if (err) return setError(friendlyError(err.message));
    toast(`Invitation enregistrée pour ${email.trim().toLowerCase()}`);
    setEmail("");
    load();
  };

  const changeRole = async (m: Member, newRole: string, storeId: string | null = m.store_id) => {
    const { error: err } = await supabase.rpc("org_update_member", { p_user: m.user_id, p_role: newRole, p_store: newRole === "caissier" ? storeId : null });
    if (err) return toast(friendlyError(err.message), "error");
    toast("Rôle mis à jour");
    load();
  };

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
    await supabase.from("organization_invites").delete().eq("id", id);
    load();
  };

  const signupLink = typeof window !== "undefined" ? `${window.location.origin}/login?tab=register` : "";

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
        {members.map((m) => (
          <li key={m.user_id} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-100 font-semibold text-sky-800">
              {(m.full_name || m.email).charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-ink">
                {m.full_name || m.email} {m.user_id === userId && <span className="text-xs font-normal text-gray-500">(vous)</span>}
              </p>
              <p className="truncate text-xs text-gray-500">{m.email}</p>
            </div>
            {isAdmin && m.role !== "owner" && m.user_id !== userId ? (
              <div className="flex w-full items-center gap-2 sm:w-auto">
                <select
                  value={m.role}
                  onChange={(e) => changeRole(m, e.target.value, m.store_id ?? stores[0]?.id ?? null)}
                  className="h-9 flex-1 rounded-lg border border-gray-200 bg-white px-2 text-sm sm:flex-none"
                  aria-label={`Rôle de ${m.email}`}
                >
                  {ASSIGNABLE.map((r) => (
                    <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                  ))}
                </select>
                {m.role === "caissier" && stores.length > 1 && (
                  <select
                    value={m.store_id ?? ""}
                    onChange={(e) => changeRole(m, "caissier", e.target.value || null)}
                    className="h-9 flex-1 rounded-lg border border-gray-200 bg-white px-2 text-sm sm:flex-none"
                    aria-label="Boutique du caissier"
                  >
                    <option value="">Toutes les boutiques</option>
                    {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                )}
                <button onClick={() => setRemoveTarget(m)} className="rounded-lg p-2 text-red-500 hover:bg-red-50" aria-label={`Retirer ${m.email}`}>
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700">{ROLE_LABELS[m.role] ?? m.role}</span>
            )}
          </li>
        ))}
        {invites.map((i) => (
          <li key={i.id} className="flex items-center gap-3 px-4 py-3.5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-wax-light text-amber-800">
              <Mail className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-ink">{i.email}</p>
              <p className="text-xs text-gray-500">Invitation en attente · {ROLE_LABELS[i.role]}</p>
            </div>
            <button onClick={() => cancelInvite(i.id)} className="text-xs font-medium text-red-600 hover:underline">
              Annuler
            </button>
          </li>
        ))}
      </ul>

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
              <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
                <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@exemple.com" className="h-11 rounded-xl" aria-label="Email" />
                <select value={role} onChange={(e) => setRole(e.target.value)} className="h-11 rounded-xl border border-gray-300 bg-white px-3 text-sm" aria-label="Rôle">
                  {ASSIGNABLE.map((r) => (
                    <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                  ))}
                </select>
              </div>
              <p className="text-xs text-gray-500">{ROLE_HELP[role]}</p>
              {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
              <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl bg-sky-600 hover:bg-sky-700 sm:w-auto">
                {busy ? "Envoi…" : "Inviter"}
              </Button>
              <div className="rounded-xl bg-gray-50 p-3 text-sm text-gray-600">
                Envoyez-lui ensuite ce lien pour créer son compte avec cet email : il rejoindra directement votre entreprise.
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(signupLink);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  className="mt-2 flex w-full items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-left text-xs text-ink"
                >
                  <span className="truncate">{signupLink}</span>
                  {copied ? <Check className="h-4 w-4 shrink-0 text-cash" /> : <Copy className="h-4 w-4 shrink-0" />}
                </button>
              </div>
            </>
          )}
        </form>
      )}

      <ConfirmModal
        isOpen={!!removeTarget}
        title="Retirer ce membre ?"
        message={`${removeTarget?.email} n'aura plus accès à votre entreprise. Son compte WiFacture reste actif.`}
        confirmLabel="Retirer"
        onConfirm={remove}
        onCancel={() => setRemoveTarget(null)}
      />
    </div>
  );
}
