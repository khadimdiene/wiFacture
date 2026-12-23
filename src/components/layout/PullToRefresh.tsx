"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCw } from "lucide-react";

const THRESHOLD = 70; // distance (px, après amortissement) qui déclenche l'actualisation
const MAX = 110;

/** Écrans où une actualisation ferait perdre une saisie en cours. */
const UNSAFE = /\/(new|edit)(\/|$)|^\/pos(\/|$)/;

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** Un élément défilant au-dessus du doigt n'est pas tout en haut : on le laisse défiler. */
function scrolledAncestor(el: Element | null) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.closest("[role=dialog], [aria-modal=true]")) return true;
    if (n.scrollTop > 0) return true;
  }
  return false;
}

/**
 * « Tirer vers le bas pour actualiser » dans l'application installée sur le téléphone,
 * où le navigateur ne propose plus ce geste.
 */
export function PullToRefresh() {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const dist = useRef(0);

  useEffect(() => {
    if (!("ontouchstart" in window) || !isStandalone()) return;

    const onStart = (e: TouchEvent) => {
      start.current = null;
      if (e.touches.length !== 1 || window.scrollY > 0) return;
      if (UNSAFE.test(location.pathname)) return;
      const a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
      if (scrolledAncestor(e.target as Element)) return;
      start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      dist.current = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (!start.current) return;
      const dy = e.touches[0].clientY - start.current.y;
      const dx = Math.abs(e.touches[0].clientX - start.current.x);
      if (dy <= 0 || dx > dy || window.scrollY > 0) {
        if (dist.current) setPull(0);
        dist.current = 0;
        if (dy < 0 || dx > dy) start.current = null;
        return;
      }
      dist.current = Math.min(MAX, dy * 0.5);
      setDragging(true);
      setPull(dist.current);
    };
    const onEnd = () => {
      setDragging(false);
      if (!start.current) return;
      start.current = null;
      if (dist.current >= THRESHOLD) {
        setRefreshing(true);
        setPull(THRESHOLD);
        window.location.reload();
      } else {
        setPull(0);
      }
      dist.current = 0;
    };

    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  if (!pull && !refreshing) return null;
  const ready = pull >= THRESHOLD;
  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-[130] flex justify-center"
      style={{ transform: `translateY(${pull - 44}px)`, transition: dragging ? "none" : "transform 200ms ease" }}
      role="status"
      aria-live="polite"
    >
      <span className="mt-[env(safe-area-inset-top)] flex h-10 w-10 items-center justify-center rounded-full bg-white text-sky-700 shadow-lg ring-1 ring-gray-200">
        <RotateCw
          className={`h-5 w-5 ${refreshing ? "animate-spin" : ""}`}
          style={refreshing ? undefined : { transform: `rotate(${pull * 3}deg)`, opacity: ready ? 1 : 0.6 }}
        />
        <span className="sr-only">{refreshing ? "Actualisation…" : ready ? "Relâchez pour actualiser" : "Tirez pour actualiser"}</span>
      </span>
    </div>
  );
}
