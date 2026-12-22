"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { MESSAGES, type MessageKey } from "./i18n-messages";
import { setActiveLocale } from "./currency";

/**
 * Langue de l'interface (français par défaut, anglais).
 * Le choix est gardé sur l'appareil ; sans choix, on suit la langue du téléphone.
 */
export type Lang = "fr" | "en";

export const LANGS: { code: Lang; label: string; short: string }[] = [
  { code: "fr", label: "Français", short: "FR" },
  { code: "en", label: "English", short: "EN" },
];

const KEY = "wure.lang";
const EVENT = "wure:lang";

export function readLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "fr" || saved === "en") return saved;
  } catch {
    /* stockage indisponible */
  }
  const nav = (typeof navigator !== "undefined" ? navigator.language : "").toLowerCase();
  return nav.startsWith("en") ? "en" : "fr";
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function setLang(lang: Lang) {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* stockage indisponible */
  }
  document.documentElement.lang = lang;
  setActiveLocale(lang);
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
  return fill(MESSAGES[lang][key] ?? MESSAGES.fr[key], vars);
}

export function useT() {
  const lang = useLang();
  useEffect(() => {
    document.documentElement.lang = lang;
    setActiveLocale(lang);
  }, [lang]);
  const t = useCallback((key: MessageKey, vars?: Record<string, string | number>) => translate(lang, key, vars), [lang]);
  return { t, lang, setLang };
}

export type { MessageKey };
