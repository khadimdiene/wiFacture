"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { CheckCircle2, AlertCircle } from "lucide-react";

type Tone = "success" | "error";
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
    const timer = setTimeout(() => onDone(item.id), item.tone === "error" ? 6000 : 3000);
    return () => clearTimeout(timer);
  }, [item, onDone]);

  const Icon = item.tone === "error" ? AlertCircle : CheckCircle2;
  return (
    <button
      onClick={() => onDone(item.id)}
      className={`toast-in pointer-events-auto flex max-w-md items-start gap-2.5 rounded-2xl px-4 py-3 text-left text-sm font-medium shadow-lg ${
        item.tone === "error" ? "bg-red-600 text-white" : "bg-ink text-white"
      }`}
    >
      <Icon className={`mt-0.5 h-[18px] w-[18px] shrink-0 ${item.tone === "error" ? "text-white" : "text-wax"}`} />
      <span>{item.message}</span>
    </button>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
