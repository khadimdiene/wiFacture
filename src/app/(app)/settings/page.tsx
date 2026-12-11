"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Building, Store as StoreIcon, CreditCard, Users, Upload, X, ImageIcon, CheckCircle2, Pencil, Trash2, Plus, Check } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useOrg, friendlyError } from "@/lib/org-context";
import { PLANS, planByCode, whatsappLink, formatFcfa, TRIAL_DAYS } from "@/lib/plans";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ConfirmModal } from "@/components/ui/ConfirmModal";

const TABS = [
  { id: "company", label: "Entreprise", icon: Building },
  { id: "stores", label: "Boutiques", icon: StoreIcon },
  { id: "billing", label: "Abonnement", icon: CreditCard },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default function SettingsPage() {
  return (
    <Suspense fallback={null}>
      <SettingsContent />
    </Suspense>
  );
}

function SettingsContent() {
  const params = useSearchParams();
  const router = useRouter();
  const initial = (params.get("tab") as Tab) ?? "company";
  const [tab, setTab] = useState<Tab>(TABS.some((t) => t.id === initial) ? initial : "company");

  const select = (id: Tab) => {
    setTab(id);
    router.replace(`/settings?tab=${id}`, { scroll: false });
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 hide-scrollbar sm:mx-0 sm:px-0" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => select(t.id)}
            className={`flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-medium ${
              tab === t.id ? "bg-sky-800 text-white" : "border border-gray-200 bg-white text-ink"
            }`}
          >
            <t.icon className="h-4 w-4" /> {t.label}
          </button>
        ))}
        <Link href="/hr" className="flex h-10 shrink-0 items-center gap-2 rounded-full border border-gray-200 bg-white px-4 text-sm font-medium text-ink">
          <Users className="h-4 w-4" /> Équipe
        </Link>
      </div>

      {tab === "company" && <CompanyTab />}
      {tab === "stores" && <StoresTab />}
      {tab === "billing" && <BillingTab />}
    </div>
  );
}

/* ─────────────── Entreprise ─────────────── */

const emptyCompany = { legal_name: "", logo_url: "", ninea: "", rccm: "", social_address: "", email: "", pro_phone: "", region: "Dakar", currency: "XOF" };

function CompanyTab() {
  const { org, isAdmin, refresh } = useOrg();
  const [form, setForm] = useState(emptyCompany);
  const [settingsId, setSettingsId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    supabase
      .from("company_settings")
      .select("*")
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setSettingsId(data.id);
          setForm(Object.fromEntries(Object.keys(emptyCompany).map((k) => [k, data[k] ?? (emptyCompany as any)[k]])) as typeof emptyCompany);
        } else {
          setForm((f) => ({ ...f, legal_name: org?.name ?? "" }));
        }
        setLoading(false);
      });
  }, [org?.name]);

  const set = (k: keyof typeof emptyCompany, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setSaved(false);
  };

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !org) return;
    if (file.size > 2 * 1024 * 1024) return setError("Le logo doit faire moins de 2 Mo.");
    setUploading(true);
    const ext = file.name.split(".").pop();
    const { data, error: err } = await supabase.storage.from("logos").upload(`${org.id}/logo_${Date.now()}.${ext}`, file, { upsert: true });
    setUploading(false);
    if (err || !data) return setError(friendlyError(err?.message));
    set("logo_url", supabase.storage.from("logos").getPublicUrl(data.path).data.publicUrl);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    const { error: err } = settingsId
      ? await supabase.from("company_settings").update(form).eq("id", settingsId)
      : await supabase.from("company_settings").insert(form);
    if (!err && org && form.legal_name && form.legal_name !== org.name) {
      await supabase.from("organizations").update({ name: form.legal_name }).eq("id", org.id);
      refresh();
    }
    setSaving(false);
    if (err) return setError(friendlyError(err.message));
    setSaved(true);
  };

  if (loading) return <p className="py-10 text-center text-sm text-gray-500">Chargement…</p>;

  return (
    <form onSubmit={save} className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
      <div>
        <h2 className="font-display text-lg font-bold text-ink">Informations de l'entreprise</h2>
        <p className="text-sm text-gray-500">Elles apparaissent sur vos factures, devis et tickets.</p>
      </div>

      <div className="flex items-center gap-4">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-gray-200 bg-gray-50">
          {form.logo_url ? <img src={form.logo_url} alt="Logo" className="h-full w-full object-contain" /> : <ImageIcon className="h-8 w-8 text-gray-300" />}
        </div>
        {isAdmin && (
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={() => fileRef.current?.click()} disabled={uploading} className="gap-2 rounded-xl">
              <Upload className="h-4 w-4" /> {uploading ? "Envoi…" : "Changer le logo"}
            </Button>
            {form.logo_url && (
              <button type="button" onClick={() => set("logo_url", "")} className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-500" aria-label="Retirer le logo">
                <X className="h-4 w-4" />
              </button>
            )}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={upload} />
          </div>
        )}
      </div>

      <fieldset disabled={!isAdmin} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Nom de l'entreprise" className="sm:col-span-2">
          <Input value={form.legal_name} onChange={(e) => set("legal_name", e.target.value)} />
        </Field>
        <Field label="NINEA">
          <Input value={form.ninea} onChange={(e) => set("ninea", e.target.value)} />
        </Field>
        <Field label="RCCM">
          <Input value={form.rccm} onChange={(e) => set("rccm", e.target.value)} />
        </Field>
        <Field label="Adresse" className="sm:col-span-2">
          <Input value={form.social_address} onChange={(e) => set("social_address", e.target.value)} />
        </Field>
        <Field label="Email">
          <Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
        </Field>
        <Field label="Téléphone">
          <Input type="tel" value={form.pro_phone} onChange={(e) => set("pro_phone", e.target.value)} />
        </Field>
        <Field label="Ville">
          <select value={form.region} onChange={(e) => set("region", e.target.value)} className="h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm">
            {["Dakar", "Thiès", "Saint-Louis", "Touba", "Ziguinchor", "Kaolack", "Abidjan", "Bamako", "Lomé", "Cotonou", "Ouagadougou"].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </Field>
        <Field label="Devise">
          <select value={form.currency} onChange={(e) => set("currency", e.target.value)} className="h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm">
            <option value="XOF">Franc CFA (XOF)</option>
            <option value="EUR">Euro</option>
            <option value="USD">Dollar US</option>
          </select>
        </Field>
      </fieldset>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {isAdmin ? (
        <div className="flex items-center justify-end gap-3">
          {saved && (
            <span className="flex items-center gap-1 text-sm font-medium text-cash">
              <CheckCircle2 className="h-4 w-4" /> Enregistré
            </span>
          )}
          <Button type="submit" disabled={saving} className="h-11 rounded-xl bg-sky-700 px-5 hover:bg-sky-800">
            {saving ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-gray-500">Seul le propriétaire ou un administrateur peut modifier ces informations.</p>
      )}
    </form>
  );
}

/* ─────────────── Boutiques ─────────────── */

function StoresTab() {
  const { stores, plan, isAdmin, refresh, setCurrentStoreId, currentStore } = useOrg();
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const max = plan?.max_stores;
  const full = max != null && stores.length >= max;

  const reset = () => {
    setName("");
    setLocation("");
    setEditId(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError("");
    const payload = { name: name.trim(), location: location.trim() || null };
    const { error: err } = editId
      ? await supabase.from("stores").update(payload).eq("id", editId)
      : await supabase.from("stores").insert(payload);
    setBusy(false);
    if (err) return setError(friendlyError(err.message));
    reset();
    refresh();
  };

  const remove = async () => {
    if (!deleteTarget) return;
    const { error: err } = await supabase.from("stores").delete().eq("id", deleteTarget.id);
    setDeleteTarget(null);
    if (err) return setError(friendlyError(err.message));
    refresh();
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-ink">Mes boutiques</h2>
          <p className="text-sm text-gray-500">
            {stores.length} {max == null ? "· illimité" : `sur ${max} avec le forfait ${plan?.name}`}
          </p>
        </div>
        <p className="mt-1 text-sm text-gray-500">Chaque boutique a son propre stock et sa propre caisse. Le tableau de bord additionne toutes les boutiques.</p>

        <ul className="mt-4 divide-y divide-gray-100">
          {stores.map((s) => (
            <li key={s.id} className="flex items-center gap-3 py-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                <StoreIcon className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink">{s.name}</p>
                <p className="truncate text-xs text-gray-500">{s.location || "Adresse non renseignée"}</p>
              </div>
              {currentStore?.id === s.id ? (
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">Active</span>
              ) : (
                <button onClick={() => setCurrentStoreId(s.id)} className="rounded-full border border-gray-200 px-2.5 py-1 text-xs font-medium text-ink">
                  Utiliser
                </button>
              )}
              {isAdmin && (
                <>
                  <button
                    onClick={() => {
                      setEditId(s.id);
                      setName(s.name);
                      setLocation(s.location ?? "");
                    }}
                    className="rounded-lg p-2 text-gray-500 hover:bg-gray-50"
                    aria-label={`Modifier ${s.name}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  {stores.length > 1 && (
                    <button onClick={() => setDeleteTarget(s)} className="rounded-lg p-2 text-red-500 hover:bg-red-50" aria-label={`Supprimer ${s.name}`}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      </div>

      {isAdmin && (
        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
          <h3 className="font-display text-base font-bold text-ink">{editId ? "Modifier la boutique" : "Ajouter une boutique"}</h3>
          {full && !editId ? (
            <p className="rounded-xl bg-wax-light px-4 py-3 text-sm text-amber-900">
              Le forfait {plan?.name} permet {max} boutique{max! > 1 ? "s" : ""}. Le forfait Entreprise donne des boutiques illimitées.{" "}
              <Link href="/settings?tab=billing" className="font-semibold underline">Voir les forfaits</Link>
            </p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Nom">
                  <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Boutique Sandaga" />
                </Field>
                <Field label="Adresse (facultatif)">
                  <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Marché Sandaga, Dakar" />
                </Field>
              </div>
              {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
              <div className="flex justify-end gap-2">
                {editId && (
                  <Button type="button" variant="ghost" onClick={reset}>
                    Annuler
                  </Button>
                )}
                <Button type="submit" disabled={busy || !name.trim()} className="h-11 gap-2 rounded-xl bg-sky-700 px-5 hover:bg-sky-800">
                  {editId ? "Enregistrer" : <><Plus className="h-4 w-4" /> Ajouter la boutique</>}
                </Button>
              </div>
            </>
          )}
        </form>
      )}

      <ConfirmModal
        isOpen={!!deleteTarget}
        title="Supprimer cette boutique ?"
        message={`« ${deleteTarget?.name} » et tous ses produits seront supprimés. Les ventes passées restent dans vos rapports.`}
        confirmLabel="Supprimer"
        onConfirm={remove}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

/* ─────────────── Abonnement ─────────────── */

function BillingTab() {
  const { org, plan, usage, isAdmin } = useOrg();
  const [cycle, setCycle] = useState<"mensuel" | "annuel">("annuel");
  if (!org || !plan) return null;

  const current = planByCode(plan.code);
  const expires = org.plan_expires_at ? new Date(org.plan_expires_at).toLocaleDateString("fr-FR") : null;

  const requestLink = (code: string) => {
    const p = planByCode(code);
    const price = cycle === "annuel" ? p.priceYearly : p.priceMonthly;
    return whatsappLink(
      `Bonjour, je souhaite activer le forfait ${p.name} (${cycle}${price ? `, ${formatFcfa(price)}` : ""}) pour mon entreprise « ${org.name} ».`,
    );
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-sky-900 p-5 text-white sm:p-6">
        <p className="text-sm text-sky-300">Forfait actuel</p>
        <p className="mt-1 font-display text-2xl font-bold">
          {org.is_trial && org.effective_plan === org.plan ? `Essai ${current.name}` : current.name}
        </p>
        <p className="mt-1 text-sm text-sky-200">
          {org.effective_plan === "gratuit"
            ? "Gratuit, sans limite de durée."
            : expires
              ? `${org.is_trial ? "Essai" : "Valable"} jusqu'au ${expires}`
              : `Facturation ${org.billing_cycle}`}
        </p>
        <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Usage label="Boutiques" used={usage.stores} max={plan.max_stores} />
          <Usage label="Utilisateurs" used={usage.users} max={plan.max_users} />
          <Usage label="Produits" used={usage.products} max={plan.max_products} />
          <Usage label="Factures ce mois" used={usage.invoices_month} max={plan.max_invoices_month} />
        </dl>
      </div>

      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold text-ink">Changer de forfait</h2>
        <div className="inline-flex rounded-full border border-gray-200 bg-white p-1 text-sm" role="radiogroup" aria-label="Période de facturation">
          {(["mensuel", "annuel"] as const).map((c) => (
            <button
              key={c}
              role="radio"
              aria-checked={cycle === c}
              onClick={() => setCycle(c)}
              className={`rounded-full px-3 py-1.5 font-medium capitalize ${cycle === c ? "bg-sky-800 text-white" : "text-gray-600"}`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {PLANS.map((p) => {
          const price = cycle === "annuel" ? p.priceYearly : p.priceMonthly;
          const isCurrent = p.code === plan.code && !org.is_trial;
          const featured = p.code === "entreprise";
          return (
            <div key={p.code} className={`flex flex-col rounded-2xl border p-5 ${featured ? "border-wax bg-wax-light/40" : "border-gray-200 bg-white"}`}>
              <p className="font-display text-lg font-bold text-ink">{p.name}</p>
              <p className="text-sm text-gray-500">{p.tagline}</p>
              <p className="mt-4 font-display text-2xl font-bold text-ink">
                {price === null ? "Annuel uniquement" : price === 0 ? "0 FCFA" : formatFcfa(price)}
                {price ? <span className="text-sm font-medium text-gray-500"> / {cycle === "annuel" ? "an" : "mois"}</span> : null}
              </p>
              {cycle === "annuel" && p.code === "pro" && <p className="text-xs text-cash">2 mois offerts</p>}
              {p.code === "entreprise" && <p className="text-xs text-gray-500">soit 12 500 FCFA par mois</p>}
              <ul className="mt-4 flex-1 space-y-2">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2 text-sm text-ink">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-cash" /> {f}
                  </li>
                ))}
              </ul>
              {isCurrent ? (
                <span className="mt-5 rounded-xl bg-gray-100 py-3 text-center text-sm font-semibold text-gray-600">Votre forfait</span>
              ) : p.code === "gratuit" ? (
                <span className="mt-5 py-3 text-center text-xs text-gray-500">Appliqué automatiquement à la fin d'un forfait payant</span>
              ) : isAdmin ? (
                <a
                  href={requestLink(p.code)}
                  target="_blank"
                  rel="noreferrer"
                  className={`mt-5 rounded-xl py-3 text-center text-sm font-semibold ${featured ? "bg-wax text-ink hover:bg-wax-dark" : "bg-sky-700 text-white hover:bg-sky-800"}`}
                >
                  Passer au forfait {p.name}
                </a>
              ) : (
                <span className="mt-5 py-3 text-center text-xs text-gray-500">Demandez au propriétaire de l'entreprise</span>
              )}
            </div>
          );
        })}
      </div>

      <p className="text-sm text-gray-500">
        Paiement par Wave, Orange Money ou virement. Envoyez votre demande sur WhatsApp : votre forfait est activé dès réception du paiement.
        Chaque nouvelle entreprise profite de {TRIAL_DAYS} jours d'essai du forfait Entreprise.
      </p>
    </div>
  );
}

function Usage({ label, used, max }: { label: string; used: number; max: number | null }) {
  const pct = max ? Math.min(100, (used / max) * 100) : 0;
  return (
    <div className="rounded-xl bg-sky-800/60 p-3">
      <dt className="text-xs text-sky-300">{label}</dt>
      <dd className="mt-1 font-display text-lg font-bold">
        {used}
        <span className="text-sm font-medium text-sky-300"> / {max ?? "∞"}</span>
      </dd>
      {max != null && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sky-950">
          <div className={`h-full rounded-full ${pct >= 100 ? "bg-red-400" : "bg-wax"}`} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}

function Field({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block space-y-1.5 ${className ?? ""}`}>
      <span className="text-sm font-medium text-gray-700">{label}</span>
      {children}
    </label>
  );
}
