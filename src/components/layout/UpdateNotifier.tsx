"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { RefreshCw, Sparkles, X } from "lucide-react";
import { RELEASES } from "@/lib/changelog";
import { useT } from "@/lib/i18n";

const RELEASE_KEY = "wure.release";
const CURRENT = process.env.APP_VERSION ?? "dev";
const CHECK_EVERY = 5 * 60_000;
const noSubscribe = () => () => {};

/**
 * Annonce les mises à jour de WURE :
 * - une nouvelle version est en ligne pendant que l'application est ouverte → « Mettre à jour » ;
 * - après la mise à jour, la nouveauté s'affiche une fois (« WURE a été mis à jour »).
 * Le serveur ne connaît pas ce que le navigateur a déjà vu : rien n'est rendu avant l'hydratation.
 */
export function UpdateNotifier() {
  const latest = RELEASES[0];
  const { t, lang } = useT();
  const seen = useSyncExternalStore(
    noSubscribe,
    () => localStorage.getItem(RELEASE_KEY),
    () => latest?.id ?? null,
  );
  const [closed, setClosed] = useState(false);
  const release = latest && !closed && seen !== latest.id ? latest : null;
  const [updateReady, setUpdateReady] = useState(false);

  useEffect(() => {
    if (CURRENT === "dev") return;
    let stopped = false;
    const check = async () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        const { version } = (await res.json()) as { version?: string };
        if (!stopped && version && version !== "dev" && version !== CURRENT) setUpdateReady(true);
      } catch {
        // Pas de réseau : on réessaiera au prochain passage.
      }
    };
    const timer = setInterval(check, CHECK_EVERY);
    document.addEventListener("visibilitychange", check);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  const closeRelease = () => {
    if (latest) localStorage.setItem(RELEASE_KEY, latest.id);
    setClosed(true);
  };

  if (!updateReady && !release) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[110] flex justify-center px-4 md:bottom-6 md:left-64 md:justify-start md:px-6">
      {updateReady ? (
        <div role="status" className="toast-in pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-ink p-3.5 pl-4 text-white shadow-2xl">
          <RefreshCw className="h-5 w-5 shrink-0 text-wax" aria-hidden />
          <p className="min-w-0 flex-1 text-sm">
            <span className="font-semibold">{t("update.available")}</span>{" "}
            <span className="text-white/75">{t("update.saveFirst")}</span>
          </p>
          <button onClick={() => location.reload()} className="shrink-0 rounded-xl bg-wax px-3.5 py-2 text-sm font-semibold text-ink hover:bg-wax-dark">
            {t("update.button")}
          </button>
        </div>
      ) : (
        release && (
          <div role="status" className="toast-in pointer-events-auto w-full max-w-md rounded-2xl border border-sky-200 bg-white p-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
                <Sparkles className="h-5 w-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-sky-700">{t("update.done")}</p>
                <p className="mt-0.5 font-display font-bold text-ink">{lang !== "fr" && release.en ? release.en.title : release.title}</p>
                <p className="mt-1 text-sm text-gray-600">{lang !== "fr" && release.en ? release.en.body : release.body}</p>
              </div>
              <button onClick={closeRelease} className="-m-1 rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600" aria-label={t("common.close")}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <button onClick={closeRelease} className="mt-3 w-full rounded-xl bg-sky-700 py-2.5 text-sm font-semibold text-white hover:bg-sky-800">
              {t("update.ok")}
            </button>
          </div>
        )
      )}
    </div>
  );
}
