"use client";

import { useEffect, useRef, useState } from "react";
import { X, Flashlight, ScanLine } from "lucide-react";

/**
 * Lecture d'un code-barres ou d'un QR code avec la caméra du téléphone ou de l'ordinateur.
 * Utilise le lecteur intégré du navigateur (Chrome Android) et, à défaut, la bibliothèque ZXing.
 * Les douchettes USB / Bluetooth n'ont pas besoin de cette fenêtre : voir useScannerInput().
 */

interface DetectedBarcode {
  rawValue: string;
}
interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>;
}
declare global {
  interface Window {
    BarcodeDetector?: {
      new (opts?: { formats?: string[] }): BarcodeDetectorLike;
      getSupportedFormats?: () => Promise<string[]>;
    };
  }
}

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "code_93", "itf", "codabar", "qr_code", "data_matrix"];

export function BarcodeScanner({ onDetected, onClose, title = "Scanner un code" }: { onDetected: (code: string) => void; onClose: () => void; title?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const [torch, setTorch] = useState<null | boolean>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const doneRef = useRef(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopZxing: (() => void) | null = null;
    let cancelled = false;

    const finish = (code: string) => {
      if (doneRef.current || !code) return;
      doneRef.current = true;
      if ("vibrate" in navigator) navigator.vibrate?.(60);
      onDetected(code.trim());
    };

    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("NO_CAMERA");
        if (window.BarcodeDetector) {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
          if (cancelled) return;
          const video = videoRef.current!;
          video.srcObject = stream;
          await video.play();
          const track = stream.getVideoTracks()[0];
          trackRef.current = track;
          const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
          if (caps.torch) setTorch(false);
          const supported = (await window.BarcodeDetector.getSupportedFormats?.()) ?? FORMATS;
          const detector = new window.BarcodeDetector({ formats: FORMATS.filter((f) => supported.includes(f)) });
          const tick = async () => {
            if (cancelled || doneRef.current) return;
            try {
              if (video.readyState >= 2) {
                const codes = await detector.detect(video);
                if (codes[0]?.rawValue) return finish(codes[0].rawValue);
              }
            } catch {
              /* image illisible : on réessaie */
            }
            raf = requestAnimationFrame(tick);
          };
          raf = requestAnimationFrame(tick);
        } else {
          const { BrowserMultiFormatReader } = await import("@zxing/browser");
          if (cancelled) return;
          const reader = new BrowserMultiFormatReader();
          const controls = await reader.decodeFromConstraints(
            { video: { facingMode: { ideal: "environment" } }, audio: false },
            videoRef.current!,
            (result) => {
              if (result) finish(result.getText());
            },
          );
          stopZxing = () => controls.stop();
          if (cancelled) stopZxing();
        }
      } catch (e) {
        const name = (e as Error)?.name;
        setError(
          name === "NotAllowedError"
            ? "Autorisez l'accès à la caméra (icône cadenas à côté de l'adresse) pour scanner."
            : name === "NotFoundError" || (e as Error)?.message === "NO_CAMERA"
              ? "Aucune caméra trouvée sur cet appareil. Tapez le code à la main ou utilisez une douchette."
              : "La caméra ne peut pas démarrer. Fermez les autres applications qui l'utilisent puis réessayez.",
        );
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      stopZxing?.();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onDetected]);

  const toggleTorch = async () => {
    const track = trackRef.current;
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      setTorch(!torch);
    } catch {
      setTorch(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex flex-col bg-black" role="dialog" aria-modal="true" aria-label={title}>
      <div className="flex items-center justify-between gap-3 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] text-white">
        <p className="flex items-center gap-2 font-display text-lg font-bold">
          <ScanLine className="h-5 w-5" /> {title}
        </p>
        <div className="flex items-center gap-2">
          {torch !== null && (
            <button onClick={toggleTorch} className={`rounded-full p-2.5 ${torch ? "bg-wax text-ink" : "bg-white/15"}`} aria-label="Lampe">
              <Flashlight className="h-5 w-5" />
            </button>
          )}
          <button onClick={onClose} className="rounded-full bg-white/15 p-2.5" aria-label="Fermer le scanner">
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        <video ref={videoRef} className="h-full w-full object-cover" playsInline muted />
        {!error && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="relative h-44 w-72 max-w-[80%] rounded-2xl border-2 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
              <div className="absolute inset-x-3 top-1/2 h-0.5 animate-pulse bg-wax" />
            </div>
          </div>
        )}
        {error && <p className="absolute inset-x-4 top-1/3 rounded-2xl bg-white p-4 text-center text-sm text-ink">{error}</p>}
      </div>
      <p className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 text-center text-sm text-white/80">
        Placez le code-barres ou le QR code dans le cadre.
      </p>
    </div>
  );
}

/**
 * Douchette USB / Bluetooth : elle « tape » le code très vite puis Entrée.
 * On capte ces frappes rapides quand aucun champ de saisie n'a le focus.
 */
export function useScannerInput(onScan: (code: string) => void, enabled = true) {
  const cb = useRef(onScan);
  useEffect(() => {
    cb.current = onScan;
  }, [onScan]);
  useEffect(() => {
    if (!enabled) return;
    let buffer = "";
    let last = 0;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      const now = performance.now();
      if (now - last > 60) buffer = ""; // frappe humaine : on recommence
      last = now;
      if (e.key === "Enter") {
        if (buffer.length >= 4) {
          e.preventDefault();
          cb.current(buffer);
        }
        buffer = "";
      } else if (e.key.length === 1) {
        buffer += e.key;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}
