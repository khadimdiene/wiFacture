"use client";

import { useEffect } from "react";

/**
 * Ajoute automatiquement data-label (texte de l'en-tête de colonne) à chaque cellule
 * des tableaux `table.table-cards`, pour leur affichage en fiches sur téléphone
 * (voir globals.css). Suit les lignes ajoutées après coup (chargement, filtres…).
 */
export function TableCards() {
  useEffect(() => {
    const label = (root: ParentNode) => {
      root.querySelectorAll<HTMLTableElement>("table.table-cards").forEach((table) => {
        const headers = Array.from(table.querySelectorAll("thead th")).map((th) => th.textContent?.trim() ?? "");
        table.querySelectorAll("tbody tr").forEach((tr) => {
          Array.from(tr.children).forEach((cell, i) => {
            if (!(cell as HTMLElement).hasAttribute("data-label")) {
              (cell as HTMLElement).setAttribute("data-label", headers[i] ?? "");
            }
          });
        });
      });
    };
    label(document);
    let scheduled = false;
    const observer = new MutationObserver(() => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        label(document);
      });
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);
  return null;
}
