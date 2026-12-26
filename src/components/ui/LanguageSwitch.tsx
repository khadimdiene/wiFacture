"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { LANGS, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Drapeau de la langue (petite image, chargée seulement quand elle s'affiche). */
function Flag({ code, className }: { code: string; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/flags/${code}.svg`} alt="" width={18} height={12} loading="lazy" className={cn("h-3 w-[18px] shrink-0 rounded-[2px] object-cover ring-1 ring-black/10", className)} />
  );
}

/** Choix de la langue, avec drapeaux, gardé sur cet appareil. */
export function LanguageSwitch({ className, tone = "light" }: { className?: string; tone?: "light" | "plain" }) {
  const { t, lang, setLang } = useT();
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const [right, setRight] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = LANGS.find((l) => l.code === lang) ?? LANGS[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = () => {
    // Bouton dans le bas de l'écran : la liste s'ouvre vers le haut.
    const r = ref.current?.getBoundingClientRect();
    setUp(!!r && r.top > window.innerHeight / 2);
    setRight(!!r && r.left > window.innerWidth / 2);
    setOpen((o) => !o);
  };

  return (
    <div ref={ref} className={cn("relative inline-block", className)}>
      <button
        type="button"
        onClick={toggle}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${t("common.language")} : ${current.label}`}
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300",
          tone === "light" ? "border border-gray-200 bg-white" : "bg-gray-100",
        )}
      >
        <Flag code={current.flag} />
        {current.short}
        <ChevronDown className={cn("h-3.5 w-3.5 text-gray-400 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <ul
          role="listbox"
          aria-label={t("common.language")}
          className={cn(
            "absolute z-50 max-h-80 w-56 overflow-y-auto rounded-2xl border border-gray-200 bg-white p-1 shadow-xl",
            up ? "bottom-full mb-2" : "top-full mt-2",
            right ? "right-0" : "left-0",
          )}
        >
          {LANGS.map((l) => (
            <li key={l.code}>
              <button
                type="button"
                role="option"
                aria-selected={lang === l.code}
                lang={l.code}
                onClick={() => {
                  setLang(l.code);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm",
                  lang === l.code ? "bg-sky-50 font-semibold text-sky-800" : "text-ink hover:bg-gray-50",
                )}
              >
                <Flag code={l.flag} />
                <span className="min-w-0 flex-1 truncate">{l.label}</span>
                {lang === l.code && <Check className="h-4 w-4 text-sky-700" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
