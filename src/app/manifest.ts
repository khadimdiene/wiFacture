import type { MetadataRoute } from "next";

// Rend WURE installable comme une application (Android, ordinateur, iPhone via « Sur l'écran d'accueil »).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "WURE — Caisse, stock et factures",
    short_name: "WURE",
    description: "Encaissez, suivez votre stock et envoyez vos factures depuis votre téléphone. En FCFA, avec Wave et Orange Money.",
    lang: "fr",
    dir: "ltr",
    start_url: "/dashboard?source=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f7f3fb",
    theme_color: "#6a00e0",
    categories: ["business", "finance", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Caisse", short_name: "Caisse", url: "/pos?source=app", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Nouvelle facture", short_name: "Facture", url: "/invoices/new?source=app", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Stock", short_name: "Stock", url: "/inventory?source=app", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
