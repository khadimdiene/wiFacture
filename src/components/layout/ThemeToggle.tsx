"use client";

import { Moon, Sun } from "lucide-react";
import { setTheme, useTheme } from "@/lib/theme";
import { useT } from "@/lib/i18n";

/** Bouton du haut de l'écran : passe toute l'application en mode sombre ou clair. */
export function ThemeToggle() {
  const theme = useTheme();
  const { t } = useT();
  const dark = theme === "dark";
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? "light" : "dark")}
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-gray-600 hover:bg-gray-100"
      aria-label={dark ? t("common.toLight") : t("common.toDark")}
      aria-pressed={dark}
      title={dark ? t("common.lightMode") : t("common.darkMode")}
    >
      {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
    </button>
  );
}

/** Ligne « Mode sombre » avec interrupteur (menu « Tout » sur téléphone). */
export function ThemeSwitchRow({ className = "" }: { className?: string }) {
  const theme = useTheme();
  const { t } = useT();
  const dark = theme === "dark";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className={`flex items-center gap-3 rounded-xl border border-gray-200 px-4 py-3 text-sm font-medium text-ink ${className}`}
    >
      {dark ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
      <span className="flex-1 text-left">{t("common.darkMode")}</span>
      <span className={`relative h-6 w-11 rounded-full transition-colors ${dark ? "bg-sky-600" : "bg-gray-300"}`} aria-hidden>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-[#fff] shadow transition-transform ${dark ? "translate-x-5" : "translate-x-0.5"}`} />
      </span>
    </button>
  );
}
