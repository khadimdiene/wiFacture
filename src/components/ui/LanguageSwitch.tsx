"use client";

import { Languages } from "lucide-react";
import { LANGS, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Choix de la langue (FR / EN), gardé sur cet appareil. */
export function LanguageSwitch({ className, tone = "light" }: { className?: string; tone?: "light" | "plain" }) {
  const { t, lang, setLang } = useT();
  return (
    <div
      role="radiogroup"
      aria-label={t("common.language")}
      className={cn(
        "inline-flex items-center gap-1 rounded-full p-1 text-xs font-semibold",
        tone === "light" ? "border border-gray-200 bg-white" : "bg-gray-100",
        className,
      )}
    >
      <Languages className="ml-1.5 h-3.5 w-3.5 text-gray-400" aria-hidden />
      {LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          role="radio"
          aria-checked={lang === l.code}
          title={l.label}
          onClick={() => setLang(l.code)}
          className={cn(
            "rounded-full px-2.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300",
            lang === l.code ? "bg-sky-600 text-white" : "text-gray-600 hover:text-ink",
          )}
        >
          {l.short}
        </button>
      ))}
    </div>
  );
}
