"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, Share, PlusSquare, X } from "lucide-react";

/**
 * Installation de WiFacture comme application.
 *  - Android / Chrome / Edge : le navigateur propose l'installation ; on la déclenche avec notre bouton.
 *  - iPhone / iPad : Apple ne permet pas de bouton d'installation ; on montre les 2 gestes à faire.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type InstallState = { canPrompt: boolean; ios: boolean; installed: boolean };

let deferred: BeforeInstallPromptEvent | null = null;
let installedNow = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

let snapshot: InstallState = { canPrompt: false, ios: false, installed: true };
const SERVER: InstallState = { canPrompt: false, ios: false, installed: true };

function compute(): InstallState {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const standalone = window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
  const ios = /iphone|ipad|ipod/i.test(nav.userAgent) || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1);
  const next = { canPrompt: Boolean(deferred), ios: ios && !standalone, installed: standalone || installedNow };
  if (next.canPrompt !== snapshot.canPrompt || next.ios !== snapshot.ios || next.installed !== snapshot.installed) snapshot = next;
  return snapshot;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function useInstall() {
  const state = useSyncExternalStore(subscribe, compute, () => SERVER);
  const install = async () => {
    if (!deferred) return false;
    const evt = deferred;
    deferred = null;
    await evt.prompt();
    const { outcome } = await evt.userChoice;
    if (outcome === "accepted") installedNow = true;
    emit();
    return outcome === "accepted";
  };
  return { ...state, install };
}

/** À placer une fois dans la page racine : enregistre le service worker et capte la proposition d'installation. */
export function PwaRegister() {
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // on affiche notre propre bouton, au bon moment
      deferred = e as BeforeInstallPromptEvent;
      emit();
    };
    const onInstalled = () => {
      deferred = null;
      installedNow = true;
      emit();
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return null;
}

const DISMISS_KEY = "wifacture.install.masque";
const DISMISS_DAYS = 30;

function wasDismissed() {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
    return Date.now() - at < DISMISS_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

/** Bandeau discret dans l'application : « Installer WiFacture sur ce téléphone ». */
export function InstallAppBanner() {
  const { canPrompt, ios, installed, install } = useInstall();
  const [hidden, setHidden] = useState(true);
  const [iosHelp, setIosHelp] = useState(false);

  useEffect(() => {
    // localStorage n'existe que dans le navigateur : lu après l'affichage.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHidden(wasDismissed());
  }, []);

  if (installed || hidden || (!canPrompt && !ios)) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
    setHidden(true);
  };

  return (
    <div className="border-b border-sky-100 bg-white px-4 py-2.5 sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-7xl items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon-192.png" alt="" className="h-9 w-9 shrink-0 rounded-xl border border-gray-100" />
        <p className="min-w-0 flex-1 text-sm leading-snug text-ink">
          <b>Installez WiFacture</b>
          <span className="block text-xs text-gray-500">Une icône sur votre écran, ouverture en 1 seconde.</span>
        </p>
        <button
          onClick={() => (canPrompt ? install() : setIosHelp(true))}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-sky-600 px-4 text-sm font-semibold text-white hover:bg-sky-700"
        >
          <Download className="h-4 w-4" /> Installer
        </button>
        <button onClick={dismiss} className="shrink-0 rounded-full p-1.5 text-gray-400 hover:bg-gray-100" aria-label="Ne plus afficher">
          <X className="h-4 w-4" />
        </button>
      </div>
      {iosHelp && <IosSteps onClose={() => setIosHelp(false)} />}
    </div>
  );
}

/** Bouton pour la page d'accueil du site (visible seulement si l'installation est possible). */
export function InstallAppButton({ className = "" }: { className?: string }) {
  const { canPrompt, ios, installed, install } = useInstall();
  const [iosHelp, setIosHelp] = useState(false);
  if (installed || (!canPrompt && !ios)) return null;
  return (
    <>
      <button
        onClick={() => (canPrompt ? install() : setIosHelp(true))}
        className={`inline-flex items-center gap-1.5 rounded-xl text-sm font-semibold ${className}`}
      >
        <Download className="h-4 w-4" /> Installer l&apos;app
      </button>
      {iosHelp && <IosSteps onClose={() => setIosHelp(false)} />}
    </>
  );
}

function IosSteps({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[110] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Installer sur iPhone">
      <div className="fade-in fixed inset-0 bg-ink/50" onClick={onClose} />
      <div className="sheet-up pb-safe relative w-full max-w-sm rounded-t-3xl bg-white p-6 sm:rounded-3xl">
        <p className="font-display text-lg font-bold text-ink">Installer sur iPhone</p>
        <ol className="mt-4 space-y-4 text-sm text-ink">
          <li className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <Share className="h-5 w-5" />
            </span>
            Touchez <b>Partager</b> en bas de Safari
          </li>
          <li className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
              <PlusSquare className="h-5 w-5" />
            </span>
            Choisissez <b>Sur l&apos;écran d&apos;accueil</b>
          </li>
        </ol>
        <button onClick={onClose} className="mt-6 h-12 w-full rounded-xl bg-sky-600 text-sm font-semibold text-white">
          J&apos;ai compris
        </button>
      </div>
    </div>
  );
}
