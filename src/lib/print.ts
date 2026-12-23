// Impression dans la page elle-même (sans fenêtre pop-up) : fonctionne aussi dans
// l'application installée et sur téléphone, où les fenêtres pop-up sont bloquées.
// L'imprimante (ticket thermique USB/Bluetooth, imprimante bureau…) se choisit dans
// la fenêtre d'impression du téléphone ou de l'ordinateur.

export type PaperWidth = "58" | "80" | "a4";

const STYLE_ID = "wf-print-style";
const ROOT_ID = "wf-print-root";

let savedTitle: string | null = null;

/** `title` : nom proposé par « Enregistrer en PDF » (le navigateur prend le titre de la page). */
export function printHtml(html: string, paper: PaperWidth = "80", title?: string) {
  cleanup();
  if (title) {
    savedTitle = document.title;
    document.title = title;
  }
  const root = document.createElement("div");
  root.id = ROOT_ID;
  root.innerHTML = html;
  document.body.appendChild(root);

  const page = paper === "a4" ? "size: A4; margin: 0;" : `size: ${paper}mm auto; margin: 2mm;`;
  const width = paper === "a4" ? "210mm" : `${Number(paper) - 6}mm`;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    #${ROOT_ID} { display: none; }
    @media print {
      @page { ${page} }
      html, body { background: #fff !important; }
      body > *:not(#${ROOT_ID}) { display: none !important; }
      #${ROOT_ID} { display: block !important; width: ${width}; margin: 0 auto; color: #000; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }`;
  document.head.appendChild(style);

  const done = () => {
    window.removeEventListener("afterprint", done);
    // Laisse le temps au navigateur de finir l'aperçu avant de nettoyer.
    setTimeout(cleanup, 500);
  };
  window.addEventListener("afterprint", done);

  // Attend le chargement des images (logo, QR code) avant d'imprimer.
  const imgs = Array.from(root.querySelectorAll("img"));
  Promise.all(
    imgs.map((img) => (img.complete ? Promise.resolve() : new Promise((r) => { img.onload = img.onerror = () => r(null); }))),
  ).then(() => window.print());
}

function cleanup() {
  if (savedTitle !== null) {
    document.title = savedTitle;
    savedTitle = null;
  }
  document.getElementById(ROOT_ID)?.remove();
  document.getElementById(STYLE_ID)?.remove();
}

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/* ── Réglages de la caisse (mémorisés sur l'appareil) ── */

export interface PosSettings {
  paper: "58" | "80";
  autoPrint: boolean;
  footer: string;
}
const SETTINGS_KEY = "wifacture.pos.settings";
export const DEFAULT_POS_SETTINGS: PosSettings = { paper: "80", autoPrint: false, footer: "Merci de votre visite" };

export function loadPosSettings(): PosSettings {
  if (typeof window === "undefined") return DEFAULT_POS_SETTINGS;
  try {
    return { ...DEFAULT_POS_SETTINGS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") };
  } catch {
    return DEFAULT_POS_SETTINGS;
  }
}
export function savePosSettings(s: PosSettings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}
