"use client";

import { useId, useMemo, useState } from "react";
import { UserRound, UserPlus, Check } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { friendlyError } from "@/lib/org-context";

export interface ClientOption {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

/** Client déjà enregistré portant exactement ce nom (sans tenir compte des accents ni majuscules). */
export function findClientByName(clients: ClientOption[], name: string) {
  const q = norm(name);
  return q ? clients.find((c) => norm(c.name) === q) ?? null : null;
}

/** Crée un client à partir d'un nom (et, si on les a, téléphone et email). */
export async function createClient(fields: { name: string; phone?: string; email?: string }) {
  const payload = {
    name: fields.name.trim(),
    phone: fields.phone?.trim() || null,
    email: fields.email?.trim() || null,
  };
  const { data, error } = await supabase.from("clients").insert([payload]).select().single();
  if (error || !data) throw new Error(friendlyError(error?.message));
  return data as ClientOption;
}

/**
 * Champ « Client » : la liste des clients s'ouvre dès qu'on touche le champ et se filtre en tapant.
 * Si le nom n'existe pas, on crée le client sur place (téléphone et email facultatifs).
 */
export function ClientField({
  id,
  clients,
  value,
  selectedId,
  onQueryChange,
  onSelect,
  onCreated,
  placeholder = "Tapez le nom du client…",
}: {
  id?: string;
  clients: ClientOption[];
  /** Texte affiché dans le champ */
  value: string;
  selectedId: string;
  onQueryChange: (q: string) => void;
  onSelect: (c: ClientOption) => void;
  onCreated: (c: ClientOption) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [creating, setCreating] = useState(false);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const listId = useId();

  const q = value.trim();
  const exact = findClientByName(clients, q);
  const matches = useMemo(() => {
    const n = norm(value);
    const list = n ? clients.filter((c) => norm(`${c.name} ${c.phone ?? ""} ${c.email ?? ""}`).includes(n)) : clients;
    return list.slice(0, 50);
  }, [value, clients]);
  // Dernière ligne de la liste : créer le client quand le nom tapé n'existe pas encore.
  const canCreate = q.length > 1 && !exact;
  const count = matches.length + (canCreate ? 1 : 0);
  const show = open && !creating && count > 0;

  const pick = (c: ClientOption) => {
    onSelect(c);
    setOpen(false);
  };
  const startCreate = () => {
    setOpen(false);
    setCreating(true);
    setError("");
  };
  const choose = (i: number) => (i < matches.length ? pick(matches[i]) : startCreate());

  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const c = await createClient({ name: q, phone, email });
      onCreated(c);
      setCreating(false);
      setPhone("");
      setEmail("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setBusy(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!show) {
      if (e.key === "ArrowDown") setOpen(true);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, count - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      choose(Math.min(active, count - 1));
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const linked = !!selectedId && !!exact && exact.id === selectedId;

  return (
    <div className={`relative ${show ? "z-40" : ""}`}>
      <div className="relative">
        <input
          id={id}
          value={value}
          onChange={(e) => {
            onQueryChange(e.target.value);
            setActive(0);
            setOpen(true);
            setCreating(false);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
          placeholder={clients.length ? "Choisir ou créer un client…" : placeholder}
          role="combobox"
          aria-expanded={show}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          className="flex h-10 w-full rounded-md border border-gray-300 bg-white py-2 pl-9 pr-9 text-sm text-gray-900 placeholder:text-gray-400 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        />
        <UserRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
        {linked && <Check className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-cash" aria-label="Client enregistré" />}
      </div>

      {show && (
        <ul
          id={listId}
          role="listbox"
          onMouseDown={(e) => e.preventDefault()}
          className="fade-in absolute inset-x-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 shadow-xl"
        >
          {matches.length > 0 && (
            <li className="px-2.5 pb-1 pt-1.5 text-[11px] font-semibold text-gray-500">
              {q ? `${matches.length} client${matches.length > 1 ? "s" : ""} trouvé${matches.length > 1 ? "s" : ""}` : "Vos clients"}
            </li>
          )}
          {matches.map((c, i) => (
            <li
              key={c.id}
              role="option"
              aria-selected={i === active}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(c)}
              className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 ${i === active ? "bg-sky-50" : ""}`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-100 text-xs font-bold text-sky-700">
                {c.name.charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">{c.name}</span>
                {(c.phone || c.email) && <span className="block truncate text-xs text-gray-500">{c.phone || c.email}</span>}
              </span>
              {c.id === selectedId && <Check className="h-4 w-4 shrink-0 text-sky-600" aria-hidden />}
            </li>
          ))}
          {canCreate && (
            <li
              role="option"
              aria-selected={active === matches.length}
              onMouseEnter={() => setActive(matches.length)}
              onClick={startCreate}
              className={`mt-0.5 flex cursor-pointer items-center gap-2.5 rounded-lg border-t border-gray-100 px-2.5 py-2.5 ${active === matches.length ? "bg-sky-50" : ""}`}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-wax-light text-wax-dark">
                <UserPlus className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1 text-sm text-ink">
                Créer le client <b className="font-semibold">« {q} »</b>
              </span>
            </li>
          )}
        </ul>
      )}

      {creating && (
        <div className="mt-2 space-y-2 rounded-xl border border-sky-200 bg-sky-50 p-3">
          <p className="text-sm font-semibold text-ink">
            Nouveau client : <span className="text-sky-800">{q}</span>
          </p>
          <div className="grid grid-cols-1 gap-2">
            <input
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Téléphone (facultatif)"
              className="h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm"
            />
            <input
              type="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email (facultatif)"
              className="h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm"
            />
          </div>
          {error && <p className="text-sm text-red-700">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={create}
              disabled={busy || q.length < 2}
              className="h-10 flex-1 whitespace-nowrap rounded-lg bg-sky-600 px-3 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
            >
              {busy ? "Création…" : "Créer le client"}
            </button>
            <button type="button" onClick={() => setCreating(false)} className="h-10 flex-1 rounded-lg px-3 text-sm font-semibold text-gray-600 hover:bg-white">
              Annuler
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
