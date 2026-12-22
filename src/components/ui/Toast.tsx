"use client";

import { createContext, createElement, useCallback, useContext, useEffect, useRef, useState } from "react";
import { CheckCircle2, AlertCircle, Info, WifiOff } from "lucide-react";

type Tone = "success" | "error" | "info" | "offline";
interface ToastItem {
  id: number;
  message: string;
  tone: Tone;
}

const ToastContext = createContext<(message: string, tone?: Tone) => void>(() => {});

/**
 * Confirmation courte après une action (« Produit enregistré », « Ticket envoyé »).
 * Elle apparaît en bas, près du pouce, au-dessus de la barre de navigation, et disparaît seule.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const next = useRef(0);

  const toast = useCallback((message: string, tone: Tone = "success") => {
    const id = ++next.current;
    setItems((list) => [...list.slice(-2), { id, message, tone }]);
  }, []);

  const remove = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), []);

  // Ce qui échoue sans être traité par la page, et la perte de connexion, sont toujours signalés.
  useEffect(() => {
    let last = 0;
    const onRejection = (e: PromiseRejectionEvent) => {
      const reason = e.reason as { name?: string; message?: string } | undefined;
      const msg = String(reason?.message ?? reason ?? "");
      if (reason?.name === "AbortError" || /NEXT_|ResizeObserver|Load failed.*chunk/i.test(msg)) return;
      if (Date.now() - last < 8000) return;
      last = Date.now();
      toast(
        navigator.onLine
          ? "Une action n'a pas abouti. Réessayez ; si le problème continue, contactez le support."
          : "Pas de connexion internet : l'action n'a pas été enregistrée.",
        "error",
      );
    };
    const onOffline = () => toast("Vous êtes hors ligne : vos changements ne seront pas enregistrés tant que la connexion n'est pas revenue.", "offline");
    const onOnline = () => toast("Connexion rétablie");
    window.addEventListener("unhandledrejection", onRejection);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [toast]);

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-[120] flex flex-col items-center gap-2 px-4 md:bottom-6 md:top-auto md:items-end md:px-6"
        role="status"
        aria-live="polite"
      >
        {items.map((t) => (
          <Toast key={t.id} item={t} onDone={remove} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function Toast({ item, onDone }: { item: ToastItem; onDone: (id: number) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => onDone(item.id), item.tone === "success" ? 3000 : 6000);
    return () => clearTimeout(timer);
  }, [item, onDone]);

  const Icon = { success: CheckCircle2, error: AlertCircle, info: Info, offline: WifiOff }[item.tone];
  const bad = item.tone === "error" || item.tone === "offline";
  return (
    <button
      onClick={() => onDone(item.id)}
      className={`toast-in pointer-events-auto flex max-w-md items-start gap-2.5 rounded-2xl px-4 py-3 text-left text-sm font-medium shadow-lg ${
        bad ? "bg-red-600 text-white" : "bg-ink text-white"
      }`}
      role={bad ? "alert" : undefined}
    >
      {createElement(Icon, { className: `mt-0.5 h-[18px] w-[18px] shrink-0 ${bad ? "text-white" : "text-wax"}`, "aria-hidden": true })}
      <span>{item.message}</span>
    </button>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
