"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Building, Store as StoreIcon, CreditCard, Users, Upload, X, ImageIcon, CheckCircle2, Pencil, Trash2, Plus, Check } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useOrg, friendlyError } from "@/lib/org-context";
import { PLANS, planByCode, whatsappLink, formatFcfa } from "@/lib/plans";
import { paymentConfig, paymentStatus, startCheckout, type PaymentConfig, type PayProvider } from "@/lib/billing-client";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ConfirmModal } from "@/components/ui/ConfirmModal";
import { BRAND_PRESETS, DEFAULT_BRAND, extractLogoColor, isHexColor, readableOnWhite, tint } from "@/lib/brand-color";
import { companyChanged, companyVatRate } from "@/lib/company";
import { COUNTRY_GROUPS, CURRENCIES, countryByCode, setActiveCurrency } from "@/lib/currency";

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
      <div className="grid grid-cols-4 gap-1 rounded-2xl border border-gray-200 bg-white p-1 sm:inline-grid sm:auto-cols-max sm:grid-flow-col sm:grid-cols-none" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => select(t.id)}
            className={`flex flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-[12px] font-semibold sm:flex-row sm:gap-2 sm:px-4 sm:text-sm ${
              tab === t.id ? "bg-sky-600 text-white" : "text-gray-600 hover:bg-gray-50"
            }`}
          >
            <t.icon className="h-4 w-4" /> {t.label}
          </button>
        ))}
        <Link href="/hr" className="flex flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-[12px] font-semibold text-gray-600 hover:bg-gray-50 sm:flex-row sm:gap-2 sm:px-4 sm:text-sm">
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

const emptyCompany = { legal_name: "", logo_url: "", ninea: "", rccm: "", social_address: "", email: "", pro_phone: "", country: "SN", region: "Dakar", currency: "XOF", brand_color: "", vat_enabled: false, vat_rate: "18" };
type CompanyForm = typeof emptyCompany;
type TextKey = { [K in keyof CompanyForm]: CompanyForm[K] extends string ? K : never }[keyof CompanyForm];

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
          const loaded = Object.fromEntries(Object.keys(emptyCompany).map((k) => [k, data[k] ?? (emptyCompany as any)[k]])) as CompanyForm;
          setForm({ ...loaded, vat_enabled: data.vat_enabled === true, vat_rate: String(companyVatRate(data)) });
        } else {
          setForm((f) => ({ ...f, legal_name: org?.name ?? "" }));
        }
        setLoading(false);
      });
  }, [org?.name]);

  const set = (k: TextKey, v: string) => {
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
    const url = supabase.storage.from("logos").getPublicUrl(data.path).data.publicUrl;
    set("logo_url", url);
    // Nouveau logo : les factures prennent sa couleur (modifiable ci-dessous).
    const hex = await extractLogoColor(url);
    if (hex) set("brand_color", hex);
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    const rate = Number(form.vat_rate.replace(",", "."));
    if (form.vat_enabled && !(rate > 0 && rate <= 100)) {
      setSaving(false);
      return setError("Taux de TVA invalide : entrez un nombre entre 0 et 100, par exemple 18.");
    }
    const payload = {
      ...form,
      brand_color: isHexColor(form.brand_color) ? form.brand_color : null,
      vat_rate: rate > 0 && rate <= 100 ? rate : 18,
    };
    const write = (p: Partial<typeof payload>) =>
      settingsId ? supabase.from("company_settings").update(p).eq("id", settingsId) : supabase.from("company_settings").insert(p);
    let { error: err } = await write(payload);
    // Base pas encore mise à jour (colonnes récentes absentes) : on enregistre le reste.
    if (err && /brand_color|country|vat_enabled|vat_rate/.test(err.message)) {
      const { brand_color: _color, country: _country, vat_enabled: _vat, vat_rate: _rate, ...rest } = payload;
      void _color;
      void _country;
      void _vat;
      void _rate;
      ({ error: err } = await write(rest));
      if (!err) setError("Informations enregistrées. Le pays, la couleur des factures et la TVA seront gardés après la mise à jour de la base de données.");
    }
    setActiveCurrency(form.currency);
    companyChanged();
    if (!err && org && form.legal_name && form.legal_name !== org.name) {
      const { error: nameErr } = await supabase.from("organizations").update({ name: form.legal_name }).eq("id", org.id);
      if (nameErr) setError(`Informations enregistrées, mais le nom de l'espace n'a pas changé : ${friendlyError(nameErr.message)}`);
      refresh();
    }
    setSaving(false);
    if (err) return setError(friendlyError(err.message));
    refresh();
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

      <InvoiceColorPicker
        value={form.brand_color}
        logoUrl={form.logo_url}
        disabled={!isAdmin}
        onChange={(v) => set("brand_color", v)}
      />

      <fieldset disabled={!isAdmin} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Nom de l'entreprise" className="sm:col-span-2">
          <Input value={form.legal_name} onChange={(e) => set("legal_name", e.target.value)} />
        </Field>
        <Field label="NINEA / N° fiscal">
          <Input value={form.ninea} onChange={(e) => set("ninea", e.target.value)} />
        </Field>
        <Field label="RCCM / Registre du commerce">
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
        <Field label="Pays">
          <select
            value={form.country}
            onChange={(e) => {
              const c = countryByCode(e.target.value);
              setForm((f) => ({
                ...f,
                country: e.target.value,
                // Nouveau pays : sa monnaie et sa capitale sont proposées (modifiables).
                currency: c?.currency ?? f.currency,
                region: c?.cities?.includes(f.region) ? f.region : c?.cities?.[0] ?? f.region,
              }));
              setSaved(false);
            }}
            className="h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm"
          >
            {COUNTRY_GROUPS.map((g) => (
              <optgroup key={g.fr} label={g.fr}>
                {g.countries.map((c) => (
                  <option key={c.code} value={c.code}>{c.fr}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>
        <Field label="Ville">
          <Input list="company-cities" value={form.region} onChange={(e) => set("region", e.target.value)} />
          <datalist id="company-cities">
            {(countryByCode(form.country)?.cities ?? []).map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </Field>
        <Field label="Devise des montants" className="sm:col-span-2">
          <select value={form.currency} onChange={(e) => set("currency", e.target.value)} className="h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm">
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>{c.fr}</option>
            ))}
          </select>
          <p className="mt-1 text-xs text-gray-500">Factures, devis, caisse et rapports s&apos;affichent dans cette devise. Votre abonnement WURE reste en FCFA.</p>
        </Field>
      </fieldset>

      <fieldset disabled={!isAdmin} className="rounded-xl border border-gray-200 p-4">
        <label className="flex cursor-pointer items-start justify-between gap-4">
          <span>
            <span className="block font-semibold text-ink">Facturer la TVA</span>
            <span className="block text-sm text-gray-500">
              {form.vat_enabled
                ? "La TVA est ajoutée au total de vos nouvelles factures et devis."
                : "Vos factures et devis sont sans TVA. Activez-la si votre entreprise y est assujettie."}
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={form.vat_enabled}
            onChange={(e) => {
              setForm((f) => ({ ...f, vat_enabled: e.target.checked }));
              setSaved(false);
            }}
            className="peer sr-only"
          />
          <span
            aria-hidden
            className="relative mt-1 h-6 w-11 shrink-0 rounded-full bg-gray-300 transition-colors peer-checked:bg-sky-600 peer-focus-visible:ring-2 peer-focus-visible:ring-sky-400 peer-focus-visible:ring-offset-2 after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5"
          />
        </label>
        {form.vat_enabled && (
          <div className="mt-4 max-w-[220px]">
            <Field label="Taux de TVA (%)">
              <Input inputMode="decimal" value={form.vat_rate} onChange={(e) => set("vat_rate", e.target.value.replace(/[^0-9.,]/g, ""))} />
            </Field>
            <p className="mt-1 text-xs text-gray-500">18 % au Sénégal et dans l&apos;UEMOA. Modifiable selon votre pays.</p>
          </div>
        )}
      </fieldset>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {isAdmin ? (
        <div className="flex items-center justify-end gap-3">
          {saved && (
            <span className="flex items-center gap-1 text-sm font-medium text-cash">
              <CheckCircle2 className="h-4 w-4" /> Enregistré
            </span>
          )}
          <Button type="submit" disabled={saving} className="h-11 rounded-xl bg-sky-600 px-5 hover:bg-sky-700">
            {saving ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-gray-500">Seul le propriétaire ou un administrateur peut modifier ces informations.</p>
      )}
    </form>
  );
}

/** Couleur des factures : celle du logo, une couleur proposée ou une couleur au choix. */
function InvoiceColorPicker({ value, logoUrl, disabled, onChange }: { value: string; logoUrl: string; disabled: boolean; onChange: (v: string) => void }) {
  const [logoHex, setLogoHex] = useState<{ url: string; hex: string | null } | null>(null);
  useEffect(() => {
    if (!logoUrl) return;
    let alive = true;
    extractLogoColor(logoUrl).then((hex) => alive && setLogoHex({ url: logoUrl, hex }));
    return () => {
      alive = false;
    };
  }, [logoUrl]);
  const fromLogo = logoUrl && logoHex?.url === logoUrl ? logoHex.hex : null;
  const shown = isHexColor(value) ? value : fromLogo ?? DEFAULT_BRAND;
  const options = [...(fromLogo ? [{ hex: fromLogo, label: "Couleur du logo" }] : []), ...BRAND_PRESETS.filter((p) => p.hex !== fromLogo)];

  return (
    <section className="space-y-3 rounded-2xl border border-gray-200 p-4" aria-labelledby="invoice-color">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 id="invoice-color" className="font-display font-bold text-ink">Couleur des factures</h3>
          <p className="text-sm text-gray-500">
            {logoUrl ? "Reprise de votre logo par défaut. Choisissez-en une autre si vous préférez." : "Ajoutez votre logo pour reprendre sa couleur, ou choisissez-en une."}
          </p>
        </div>
        {/* Aperçu de l'en-tête de facture */}
        <div className="paper w-40 overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm" aria-hidden>
          <div className="h-1.5" style={{ backgroundColor: shown }} />
          <div className="flex items-center justify-between px-2.5 pt-2">
            <span className="text-[11px] font-bold" style={{ color: readableOnWhite(shown) }}>FACTURE</span>
            <span className="h-1.5 w-8 rounded bg-gray-200" />
          </div>
          <div className="mx-2.5 mt-2 h-2.5 rounded-sm" style={{ backgroundColor: tint(shown, 0.12) }} />
          <div className="mx-2.5 my-2 flex justify-end">
            <span className="text-[10px] font-bold" style={{ color: readableOnWhite(shown) }}>125 000 F</span>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Couleur des factures">
        {options.map((o) => {
          const active = shown.toLowerCase() === o.hex.toLowerCase();
          return (
            <button
              key={o.hex + o.label}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              title={o.label}
              aria-label={o.label}
              onClick={() => onChange(o.label === "Couleur du logo" ? "" : o.hex)}
              className={`flex h-10 items-center gap-2 rounded-full border pl-1 pr-3 text-xs font-semibold disabled:opacity-60 ${active ? "border-ink ring-2 ring-ink/15" : "border-gray-200"}`}
            >
              <span className="h-8 w-8 rounded-full" style={{ backgroundColor: o.hex }} />
              {o.label === "Couleur du logo" ? "Logo" : active ? <Check className="h-3.5 w-3.5" /> : null}
            </button>
          );
        })}
        <label className={`flex h-10 cursor-pointer items-center gap-2 rounded-full border border-dashed border-gray-300 pl-1 pr-3 text-xs font-semibold text-gray-600 ${disabled ? "pointer-events-none opacity-60" : ""}`}>
          <input
            type="color"
            value={shown}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            className="h-8 w-8 cursor-pointer rounded-full border-0 bg-transparent p-0"
            aria-label="Autre couleur"
          />
          Autre
        </label>
      </div>
    </section>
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
                <span className="rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700">Active</span>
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
                <Button type="submit" disabled={busy || !name.trim()} className="h-11 gap-2 rounded-xl bg-sky-600 px-5 hover:bg-sky-700">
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

interface PaymentRow {
  id: string;
  plan: string;
  billing_cycle: string;
  months: number;
  amount: number;
  provider: string;
  status: string;
  created_at: string;
  paid_at: string | null;
}

const PAY_STATUS: Record<string, { label: string; cls: string }> = {
  payé: { label: "Payé", cls: "bg-sky-50 text-sky-800" },
  en_attente: { label: "En attente", cls: "bg-wax-light text-amber-900" },
  échoué: { label: "Non abouti", cls: "bg-gray-100 text-gray-600" },
  expiré: { label: "Abandonné", cls: "bg-gray-100 text-gray-600" },
};

function BillingTab() {
  const { org, plan, usage, isAdmin, refresh } = useOrg();
  const [cycle, setCycle] = useState<"mensuel" | "annuel">("annuel");
  const [online, setOnline] = useState<PaymentConfig | null>(null);
  const [provider, setProvider] = useState<PayProvider>("saspay");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [payments, setPayments] = useState<PaymentRow[]>([]);

  useEffect(() => {
    paymentConfig().then((c) => {
      setOnline(c);
      setProvider(c.saspay ? "saspay" : "wave");
    });
  }, []);

  useEffect(() => {
    if (!org || !isAdmin) return;
    supabase
      .from("payments")
      .select("id, plan, billing_cycle, months, amount, provider, status, created_at, paid_at")
      .eq("organization_id", org.id)
      .order("created_at", { ascending: false })
      .limit(20)
      .then(({ data }) => setPayments((data ?? []) as PaymentRow[]));
  }, [org, isAdmin]);

  if (!org || !plan) return null;

  const current = planByCode(plan.code);
  const expiresAt = org.plan_expires_at ? new Date(org.plan_expires_at) : null;
  const expires = expiresAt?.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  const expired = org.plan !== "gratuit" && org.effective_plan === "gratuit";
  const daysLeft = expiresAt ? Math.ceil((expiresAt.getTime() - new Date().getTime()) / 86_400_000) : null;

  // Forfait à renouveler : l'essai se transforme en Entreprise annuel, sinon le forfait en cours.
  const renewPlan = org.plan === "gratuit" ? null : org.is_trial ? "entreprise" : org.plan;
  const renewCycle: "mensuel" | "annuel" = renewPlan === "entreprise" ? "annuel" : org.billing_cycle;
  const showRenew = isAdmin && renewPlan && (expired || (daysLeft !== null && daysLeft <= 15));

  const whatsappRequest = (code: string, c: "mensuel" | "annuel") => {
    const p = planByCode(code);
    const price = c === "annuel" ? p.priceYearly : p.priceMonthly;
    return whatsappLink(`Bonjour, je souhaite payer le forfait ${p.name} (${c}${price ? `, ${formatFcfa(price)}` : ""}) pour « ${org.name} ».`);
  };

  const onlineOn = Boolean(online?.wave || online?.saspay);
  const pay = async (code: string, c: "mensuel" | "annuel") => {
    setError("");
    if (!onlineOn) {
      window.open(whatsappRequest(code, c), "_blank", "noopener");
      return;
    }
    setBusy(`${code}-${c}`);
    try {
      window.location.href = await startCheckout(code, c, provider);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(null);
    }
  };

  const priceOf = (code: string, c: "mensuel" | "annuel") => {
    const p = planByCode(code);
    return c === "annuel" ? p.priceYearly : p.priceMonthly;
  };

  return (
    <div className="space-y-5">
      <PaymentReturn onPaid={refresh} />

      <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-gray-500">Forfait actuel</p>
            <p className="mt-0.5 font-display text-2xl font-extrabold text-ink">
              {org.is_trial && !expired ? `Essai ${current.name}` : current.name}
            </p>
            <p className={`mt-1 text-sm ${expired || (daysLeft !== null && daysLeft <= 7) ? "font-semibold text-amber-800" : "text-gray-500"}`}>
              {expired
                ? `Terminé le ${expires} : votre espace est passé au forfait Gratuit.`
                : org.effective_plan === "gratuit"
                  ? "Gratuit, sans limite de durée."
                  : expires
                    ? `${org.is_trial ? "Essai" : "Actif"} jusqu'au ${expires}${daysLeft !== null && daysLeft <= 15 ? ` (encore ${daysLeft} jour${daysLeft > 1 ? "s" : ""})` : ""}`
                    : "Sans date de fin"}
            </p>
          </div>
          {showRenew && renewPlan && (
            <button
              onClick={() => pay(renewPlan, renewCycle)}
              disabled={busy !== null}
              className="w-full rounded-xl bg-wax px-5 py-3 text-sm font-bold text-ink hover:bg-wax-dark disabled:opacity-60 sm:w-auto"
            >
              {busy === `${renewPlan}-${renewCycle}`
                ? "Ouverture du paiement…"
                : `${org.is_trial ? "Garder" : expired ? "Réactiver" : "Renouveler"} ${planByCode(renewPlan).name} · ${formatFcfa(priceOf(renewPlan, renewCycle) ?? 0)}`}
            </button>
          )}
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Usage label="Boutiques" used={usage.stores} max={plan.max_stores} />
          <Usage label="Utilisateurs" used={usage.users} max={plan.max_users} />
          <Usage label="Produits" used={usage.products} max={plan.max_products} />
          <Usage label="Factures ce mois" used={usage.invoices_month} max={plan.max_invoices_month} />
        </dl>
      </div>

      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-bold text-ink">Choisir un forfait</h2>
        <div className="inline-flex rounded-full border border-gray-200 bg-white p-1 text-sm" role="radiogroup" aria-label="Période de facturation">
          {(["mensuel", "annuel"] as const).map((c) => (
            <button
              key={c}
              role="radio"
              aria-checked={cycle === c}
              onClick={() => setCycle(c)}
              className={`rounded-full px-3.5 py-1.5 font-semibold capitalize ${cycle === c ? "bg-sky-600 text-white" : "text-gray-600"}`}
            >
              {c}
            </button>
          ))}
        </div>
      </div>

      {online?.wave && online.saspay && isAdmin && (
        <div className="flex flex-wrap items-center gap-2 text-sm" role="radiogroup" aria-label="Moyen de paiement">
          <span className="text-gray-500">Payer avec</span>
          {([
            ["saspay", "Mobile Money"],
            ["wave", "Wave"],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              role="radio"
              aria-checked={provider === id}
              onClick={() => setProvider(id)}
              className={`rounded-full px-3.5 py-1.5 font-semibold ${provider === id ? "bg-ink text-white" : "border border-gray-200 bg-white text-ink"}`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-3">
        {PLANS.map((p) => {
          const price = priceOf(p.code, cycle);
          const isCurrent = p.code === org.effective_plan && !org.is_trial;
          const featured = p.code === "entreprise";
          // Entreprise : uniquement à l'année.
          const payCycle: "mensuel" | "annuel" = p.code === "entreprise" ? "annuel" : cycle;
          const payPrice = priceOf(p.code, payCycle);
          return (
            <div key={p.code} className={`flex flex-col rounded-2xl border p-5 ${featured ? "border-sky-300 bg-sky-50/60" : "border-gray-200 bg-white"}`}>
              <p className="font-display text-lg font-bold text-ink">{p.name}</p>
              <p className="text-sm text-gray-500">{p.tagline}</p>
              <p className="mt-4 font-display text-2xl font-extrabold text-ink">
                {price === null ? formatFcfa(p.priceYearly ?? 0) : price === 0 ? "0 FCFA" : formatFcfa(price)}
                {(price ?? p.priceYearly) ? (
                  <span className="text-sm font-medium text-gray-500"> / {price === null || cycle === "annuel" ? "an" : "mois"}</span>
                ) : null}
              </p>
              {cycle === "annuel" && p.code === "pro" && <p className="text-xs font-semibold text-sky-700">2 mois offerts</p>}
              {p.code === "entreprise" && <p className="text-xs text-gray-500">Paiement annuel · soit 12 500 FCFA par mois</p>}
              <ul className="mt-4 flex-1 space-y-2">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2 text-sm text-ink">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" /> {f}
                  </li>
                ))}
              </ul>
              {p.code === "gratuit" ? (
                <span className="mt-5 py-3 text-center text-xs text-gray-500">
                  {isCurrent ? "Votre forfait actuel" : "Appliqué automatiquement à la fin d'un forfait payant"}
                </span>
              ) : !isAdmin ? (
                <span className="mt-5 py-3 text-center text-xs text-gray-500">Seul le propriétaire peut changer de forfait</span>
              ) : (
                <button
                  onClick={() => pay(p.code, payCycle)}
                  disabled={busy !== null || online === null}
                  className={`mt-5 rounded-xl py-3 text-center text-sm font-bold disabled:opacity-60 ${
                    featured ? "bg-wax text-ink hover:bg-wax-dark" : "bg-sky-600 text-white hover:bg-sky-700"
                  }`}
                >
                  {busy === `${p.code}-${payCycle}`
                    ? "Ouverture du paiement…"
                    : `${isCurrent ? "Prolonger" : "Choisir"} ${p.name} · ${formatFcfa(payPrice ?? 0)}`}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="rounded-2xl border border-gray-200 bg-white p-4 text-sm text-gray-600">
        {onlineOn && provider === "saspay" && online?.saspay ? (
          <>
            Le paiement se fait sur la page sécurisée de <b className="text-ink">SasPay</b> : Wave, Orange Money, Free Money ou Wizall au Sénégal,
            et le Mobile Money des autres pays (MTN, Moov, Orange…). Votre forfait est activé dès que le paiement est confirmé ; une période renouvelée s&apos;ajoute à la fin de la période en cours.{" "}
          </>
        ) : onlineOn ? (
          <>
            Le paiement se fait sur la page sécurisée de <b className="text-ink">Wave</b>. Votre forfait est activé dès que Wave confirme le paiement ;
            une période renouvelée s&apos;ajoute à la fin de la période en cours.{" "}
          </>
        ) : (
          <>Le paiement en ligne arrive bientôt. En attendant, envoyez votre demande sur WhatsApp : votre forfait est activé dès réception du paiement. </>
        )}
        <a href={whatsappLink(`Bonjour, je souhaite payer mon abonnement WURE pour « ${org.name} » par Wave, Orange Money ou en espèces.`)} target="_blank" rel="noreferrer" className="font-semibold text-sky-700 underline">
          Payer par {online?.wave || online?.saspay ? "" : "Wave, Orange Money ou "}{online?.wave || online?.saspay ? "virement ou en espèces" : "en espèces"}
        </a>
      </div>

      {isAdmin && payments.length > 0 && (
        <section>
          <h2 className="mb-2 font-display text-lg font-bold text-ink">Historique des paiements</h2>
          <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white">
            {payments.map((pm) => {
              const st = PAY_STATUS[pm.status] ?? PAY_STATUS["échoué"];
              return (
                <li key={pm.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink">
                      {planByCode(pm.plan).name} · {pm.months >= 12 ? `${pm.months / 12} an${pm.months >= 24 ? "s" : ""}` : `${pm.months} mois`}
                    </p>
                    <p className="text-xs text-gray-500">
                      {new Date(pm.paid_at ?? pm.created_at).toLocaleDateString("fr-FR")} · {pm.provider === "manuel" ? "Espèces / virement" : pm.provider === "wave" ? "Wave" : pm.provider === "saspay" ? "Mobile Money" : pm.provider === "fedapay" ? "Mobile Money / carte" : "Orange Money"}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-bold text-ink">{formatFcfa(pm.amount)}</p>
                    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.cls}`}>{st.label}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Au retour de la page de paiement : vérifie le paiement et affiche le résultat. */
function PaymentReturn({ onPaid }: { onPaid: () => Promise<void> }) {
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("paiement");
  const [state, setState] = useState<{ status: string; period_end?: string | null; error?: string }>({ status: "en_attente" });

  useEffect(() => {
    if (!id) return;
    let stop = false;
    let tries = 0;
    const check = async () => {
      try {
        const res = await paymentStatus(id);
        if (stop) return;
        setState({ status: res.status, period_end: res.period_end });
        if (res.status === "payé") {
          await onPaid();
          return;
        }
        if (res.status !== "en_attente") return;
      } catch (err) {
        if (!stop) setState({ status: "erreur", error: err instanceof Error ? err.message : String(err) });
        return;
      }
      if (++tries < 20) setTimeout(check, 3000);
    };
    check();
    return () => {
      stop = true;
    };
  }, [id, onPaid]);

  if (!id) return null;
  const close = () => router.replace("/settings?tab=billing", { scroll: false });

  const view =
    state.status === "payé"
      ? {
          cls: "border-sky-200 bg-sky-50 text-sky-900",
          icon: <CheckCircle2 className="h-5 w-5 shrink-0 text-sky-600" />,
          text: `Paiement reçu, merci ! Votre forfait est actif${state.period_end ? ` jusqu'au ${new Date(state.period_end).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}` : ""}.`,
        }
      : state.status === "en_attente"
        ? {
            cls: "border-gray-200 bg-white text-ink",
            icon: <span className="h-5 w-5 shrink-0 animate-spin rounded-full border-2 border-sky-600 border-t-transparent" />,
            text: "Vérification du paiement…",
          }
        : {
            cls: "border-amber-200 bg-wax-light text-amber-900",
            icon: <X className="h-5 w-5 shrink-0" />,
            text: state.error ?? "Le paiement n'a pas abouti. Aucun montant n'a été activé : vous pouvez réessayer.",
          };

  return (
    <div className={`flex items-start gap-3 rounded-2xl border p-4 text-sm ${view.cls}`} role="status">
      {view.icon}
      <p className="flex-1">{view.text}</p>
      {state.status !== "en_attente" && (
        <button onClick={close} className="shrink-0 text-xs font-semibold underline">
          Fermer
        </button>
      )}
    </div>
  );
}

function Usage({ label, used, max }: { label: string; used: number; max: number | null }) {
  const pct = max ? Math.min(100, (used / max) * 100) : 0;
  return (
    <div className="rounded-xl bg-gray-50 p-3">
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="mt-1 font-display text-lg font-bold text-ink">
        {used}
        <span className="text-sm font-medium text-gray-400"> / {max ?? "∞"}</span>
      </dd>
      {max != null && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-200">
          <div className={`h-full rounded-full ${pct >= 100 ? "bg-red-500" : "bg-sky-600"}`} style={{ width: `${pct}%` }} />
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
