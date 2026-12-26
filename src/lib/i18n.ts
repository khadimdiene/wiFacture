"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { MESSAGES, type MessageKey, type Messages } from "./i18n-messages";
import { setActiveLocale } from "./currency";

/**
 * Langue de l'interface (français par défaut).
 * Le choix est gardé sur l'appareil ; sans choix, on suit la langue du téléphone.
 * Français et anglais sont intégrés ; les autres langues sont de petits fichiers
 * téléchargés seulement quand on les choisit (rien de plus à charger pour les autres).
 */
export const LANGS = [
  { code: "fr", label: "Français", short: "FR", flag: "fr" },
  { code: "en", label: "English", short: "EN", flag: "gb" },
  { code: "es", label: "Español", short: "ES", flag: "es" },
  { code: "pt", label: "Português", short: "PT", flag: "pt" },
  { code: "it", label: "Italiano", short: "IT", flag: "it" },
  { code: "de", label: "Deutsch", short: "DE", flag: "de" },
  { code: "nl", label: "Nederlands", short: "NL", flag: "nl" },
  { code: "ro", label: "Română", short: "RO", flag: "ro" },
  { code: "pl", label: "Polski", short: "PL", flag: "pl" },
  { code: "tr", label: "Türkçe", short: "TR", flag: "tr" },
  { code: "ru", label: "Русский", short: "RU", flag: "ru" },
  { code: "uk", label: "Українська", short: "UK", flag: "ua" },
  { code: "ar", label: "العربية", short: "AR", flag: "sa" },
  { code: "bn", label: "বাংলা", short: "BN", flag: "bd" },
  { code: "hi", label: "हिन्दी", short: "HI", flag: "in" },
  { code: "zh", label: "中文", short: "ZH", flag: "cn" },
  { code: "ja", label: "日本語", short: "JA", flag: "jp" },
  { code: "ko", label: "한국어", short: "KO", flag: "kr" },
  { code: "id", label: "Bahasa Indonesia", short: "ID", flag: "id" },
  { code: "vi", label: "Tiếng Việt", short: "VI", flag: "vn" },
  { code: "sw", label: "Kiswahili", short: "SW", flag: "ke" },
] as const;

export type Lang = (typeof LANGS)[number]["code"];
const CODES = LANGS.map((l) => l.code) as readonly string[];
const isLang = (v: string | null | undefined): v is Lang => !!v && CODES.includes(v);

/** Fichiers de langue, chargés à la demande (un petit fichier par langue). */
const LOADERS: Partial<Record<Lang, () => Promise<{ default: Partial<Messages> }>>> = {
  es: () => import("./locales/es.json"),
  pt: () => import("./locales/pt.json"),
  it: () => import("./locales/it.json"),
  de: () => import("./locales/de.json"),
  nl: () => import("./locales/nl.json"),
  ro: () => import("./locales/ro.json"),
  pl: () => import("./locales/pl.json"),
  tr: () => import("./locales/tr.json"),
  ru: () => import("./locales/ru.json"),
  uk: () => import("./locales/uk.json"),
  ar: () => import("./locales/ar.json"),
  bn: () => import("./locales/bn.json"),
  hi: () => import("./locales/hi.json"),
  zh: () => import("./locales/zh.json"),
  ja: () => import("./locales/ja.json"),
  ko: () => import("./locales/ko.json"),
  id: () => import("./locales/id.json"),
  vi: () => import("./locales/vi.json"),
  sw: () => import("./locales/sw.json"),
};

const loaded: Partial<Record<Lang, Partial<Messages>>> = { fr: MESSAGES.fr, en: MESSAGES.en };
const loading = new Set<Lang>();
let version = 0;

const KEY = "wure.lang";
const EVENT = "wure:lang";

export function readLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (isLang(saved)) return saved;
  } catch {
    /* stockage indisponible */
  }
  const nav = (typeof navigator !== "undefined" ? navigator.language : "").toLowerCase().split("-")[0];
  return isLang(nav) ? nav : "fr";
}

/** Télécharge la langue si besoin, puis rafraîchit l'affichage. */
function ensureLoaded(lang: Lang) {
  if (loaded[lang] || loading.has(lang)) return;
  const load = LOADERS[lang];
  if (!load) return;
  loading.add(lang);
  load()
    .then((m) => {
      loaded[lang] = m.default;
      version++;
      window.dispatchEvent(new Event(EVENT));
    })
    .catch(() => {
      /* hors ligne : on garde l'anglais en attendant */
    })
    .finally(() => loading.delete(lang));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

function applyDocument(lang: Lang) {
  document.documentElement.lang = lang;
  setActiveLocale(lang);
}

export function setLang(lang: Lang) {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* stockage indisponible */
  }
  applyDocument(lang);
  ensureLoaded(lang);
  window.dispatchEvent(new Event(EVENT));
}

export function useLang(): Lang {
  return useSyncExternalStore(subscribe, readLang, () => "fr");
}

/** Remplace {nom} par la valeur donnée. */
function fill(text: string, vars?: Record<string, string | number>) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : `{${k}}`));
}

export function translate(lang: Lang, key: MessageKey, vars?: Record<string, string | number>) {
  if (!loaded[lang] && typeof window !== "undefined") ensureLoaded(lang);
  // Texte manquant ou langue en cours de téléchargement : anglais (ou français pour le français).
  const text = loaded[lang]?.[key] ?? (lang === "fr" ? MESSAGES.fr[key] : MESSAGES.en[key] ?? MESSAGES.fr[key]);
  return fill(text, vars);
}

const readVersion = () => version;

export function useT() {
  const lang = useLang();
  // Re-rend dès qu'un fichier de langue arrive.
  const v = useSyncExternalStore(subscribe, readVersion, () => 0);
  useEffect(() => {
    applyDocument(lang);
    ensureLoaded(lang);
  }, [lang]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const t = useCallback((key: MessageKey, vars?: Record<string, string | number>) => translate(lang, key, vars), [lang, v]);
  return { t, lang, setLang };
}

export type { MessageKey };
