export type Period = "today" | "7j" | "30j" | "mois" | "annee";

export const PERIOD_OPTIONS: { id: Period; label: string }[] = [
  { id: "today", label: "Aujourd'hui" },
  { id: "7j", label: "7 jours" },
  { id: "30j", label: "30 jours" },
  { id: "mois", label: "Ce mois" },
  { id: "annee", label: "Cette année" },
];

export function periodStart(period: Period): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (period === "7j") d.setDate(d.getDate() - 6);
  if (period === "30j") d.setDate(d.getDate() - 29);
  if (period === "mois") d.setDate(1);
  if (period === "annee") d.setMonth(0, 1);
  return d;
}

/** Télécharge un CSV (séparateur « ; » pour Excel en français). */
export function downloadCsv(filename: string, rows: (string | number)[][]) {
  const csv = rows
    .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";"))
    .join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
