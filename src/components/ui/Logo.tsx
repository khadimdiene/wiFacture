/* eslint-disable @next/next/no-img-element */

/** Symbole WURE (le W violet et orange). */
export function Logo({ className = "h-9 w-9" }: { className?: string }) {
  return <img src="/brand/wure-symbole.svg" alt="" aria-hidden className={`shrink-0 ${className}`} />;
}

/** Lettres « URE » du logotype, dessinées comme sur la planche : prennent la couleur du texte. */
const URE_PATH =
  "M140.86 83.87Q128.98 83.87 122.15 76.91Q115.33 69.94 115.33 56.11V18.5H118.49V56.01Q118.49 68.64 124.34 74.82Q130.19 80.99 140.86 80.99Q151.54 80.99 157.39 74.82Q163.24 68.64 163.24 56.01V18.5H166.31V56.11Q166.31 69.94 159.48 76.91Q152.66 83.87 140.86 83.87ZM198.52 83.5V18.5H221.09Q233.25 18.5 240.08 24.16Q246.9 29.83 246.9 40.04Q246.9 46.82 243.84 51.65Q240.77 56.48 234.97 59.08Q229.16 61.68 221.09 61.68H200.29L201.68 60.19V83.5ZM244.21 83.5 227.31 59.91H230.93L247.92 83.5ZM201.68 60.19 200.29 58.8H221.27Q232.23 58.8 238.03 53.88Q243.84 48.96 243.84 40.04Q243.84 31.13 238.03 26.25Q232.23 21.38 221.27 21.38H200.29L201.68 19.89ZM274.19 83.5V18.5H316.81V21.38H277.35V80.62H318.11V83.5ZM276.79 51.93V49.05H312.64V51.93Z";

/**
 * Logo complet WURE : symbole + lettres. La hauteur se règle avec className (ex. h-8).
 * Sur fond sombre, passez className="text-white".
 */
export function Wordmark({ className = "h-8 text-ink", title = "WURE" }: { className?: string; title?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center ${className}`}>
      <img src="/brand/wure-symbole.svg" alt="" aria-hidden className="h-full w-auto" />
      <svg viewBox="100 16 222 70" role="img" aria-label={title} className="h-[70%] w-auto" fill="currentColor">
        <path d={URE_PATH} />
      </svg>
    </span>
  );
}
