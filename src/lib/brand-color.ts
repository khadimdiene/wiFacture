// Couleur des factures : choisie dans Paramètres, ou reprise automatiquement du logo.

export const DEFAULT_BRAND = "#8200cb";

export const BRAND_PRESETS = [
  { hex: "#8200cb", label: "Violet" },
  { hex: "#1d4ed8", label: "Bleu" },
  { hex: "#0f766e", label: "Vert d'eau" },
  { hex: "#15803d", label: "Vert" },
  { hex: "#b91c1c", label: "Rouge" },
  { hex: "#c2410c", label: "Orange" },
  { hex: "#a16207", label: "Or" },
  { hex: "#1f2937", label: "Noir" },
];

export const isHexColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

const toRgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const toHex = (r: number, g: number, b: number) =>
  "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");

function luminance(hex: string) {
  const [r, g, b] = toRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contraste avec le blanc (1 à 21). */
export const contrastOnWhite = (hex: string) => 1.05 / (luminance(hex) + 0.05);

/** Version assez foncée pour être lue sur fond blanc (texte, montants). */
export function readableOnWhite(hex: string, min = 4.5) {
  let [r, g, b] = toRgb(hex);
  let out = hex;
  for (let i = 0; i < 20 && contrastOnWhite(out) < min; i++) {
    r *= 0.88;
    g *= 0.88;
    b *= 0.88;
    out = toHex(r, g, b);
  }
  return out;
}

/** Teinte très claire de la couleur (fond d'en-tête de tableau). */
export function tint(hex: string, amount = 0.1) {
  const [r, g, b] = toRgb(hex);
  return toHex(255 - (255 - r) * amount, 255 - (255 - g) * amount, 255 - (255 - b) * amount);
}

const cache = new Map<string, Promise<string | null>>();

/**
 * Couleur dominante du logo : on ignore le blanc, le noir, le gris et la transparence,
 * puis on garde la teinte vive la plus présente.
 */
export function extractLogoColor(url: string): Promise<string | null> {
  if (!url) return Promise.resolve(null);
  const hit = cache.get(url);
  if (hit) return hit;
  const p = new Promise<string | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onerror = () => resolve(null);
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        const buckets = new Map<string, { n: number; r: number; g: number; b: number; s: number }>();
        for (let i = 0; i < data.length; i += 4) {
          const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
          if (a < 128) continue;
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          if (max > 240 && sat < 0.12) continue; // blanc
          if (max < 35) continue; // noir
          if (sat < 0.2) continue; // gris
          const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
          const bk = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0, s: 0 };
          bk.n++;
          bk.r += r;
          bk.g += g;
          bk.b += b;
          bk.s += sat;
          buckets.set(key, bk);
        }
        let best: { n: number; r: number; g: number; b: number; s: number } | null = null;
        let bestScore = 0;
        for (const bk of buckets.values()) {
          const score = bk.n * (0.5 + bk.s / bk.n);
          if (score > bestScore) {
            bestScore = score;
            best = bk;
          }
        }
        resolve(best && best.n >= 8 ? toHex(best.r / best.n, best.g / best.n, best.b / best.n) : null);
      } catch {
        resolve(null); // image d'un autre site sans autorisation de lecture
      }
    };
    img.src = url;
  });
  cache.set(url, p);
  return p;
}
