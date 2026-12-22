"use client";

import { useEffect, useSyncExternalStore } from "react";
import { THEME_KEY as KEY } from "./theme-boot";

// Mode clair par défaut ; le mode sombre est un choix mémorisé sur l'appareil.
export type Theme = "light" | "dark";
const EVENT = "wf-theme";

export function storedTheme(): Theme {
  try {
    return localStorage.getItem(KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function apply(theme: Theme) {
  const html = document.documentElement;
  html.classList.toggle("dark", theme === "dark");
  html.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#0f0818" : "#6a00e0");
}

export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* navigation privée : le choix vaut pour cette visite */
  }
  apply(theme);
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, storedTheme, () => "light");
}

/**
 * Applique le thème dans l'application (tableau de bord) et le retire en la quittant :
 * le site public et la connexion restent en mode clair.
 */
export function useAppTheme() {
  const theme = useTheme();
  useEffect(() => {
    apply(theme);
  }, [theme]);
  useEffect(() => () => apply("light"), []);
}
