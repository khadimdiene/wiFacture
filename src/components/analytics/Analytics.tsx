"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import Script from "next/script";
import { ALL_NAV_ITEMS } from "@/components/layout/nav";

/** Conteneur Google Tag Manager du site (modifiable dans Vercel : NEXT_PUBLIC_GTM_ID). */
const GTM_ID = process.env.NEXT_PUBLIC_GTM_ID || "GTM-NWD8FFFV";

const APP_PREFIXES = ["/menu", ...ALL_NAV_ITEMS.map((i) => i.href)];
const isAppPath = (p: string) => APP_PREFIXES.some((x) => p === x || p.startsWith(x + "/"));

let firstView = true;

/**
 * Mesure d'audience :
 *  - compteur WURE (sans cookie) sur toutes les pages, sauf l'administration → Administration › Trafic ;
 *  - Google Tag Manager sur le site public seulement : il n'est jamais chargé dans l'espace
 *    d'un commerçant (factures, clients, ventes restent hors de portée des outils tiers).
 */
export function Analytics() {
  const pathname = usePathname() ?? "/";
  const app = isAppPath(pathname) || pathname.startsWith("/admin");

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || pathname.startsWith("/admin")) return;
    if (navigator.doNotTrack === "1") return;
    const payload = JSON.stringify({ path: pathname, referrer: firstView ? document.referrer : "", app: isAppPath(pathname) });
    firstView = false;
    const blob = new Blob([payload], { type: "application/json" });
    if (!navigator.sendBeacon?.("/api/track", blob)) {
      fetch("/api/track", { method: "POST", body: payload, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
    }
  }, [pathname]);

  if (app || !GTM_ID) return null;
  return (
    <Script id="gtm" strategy="afterInteractive">
      {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_ID}');`}
    </Script>
  );
}
