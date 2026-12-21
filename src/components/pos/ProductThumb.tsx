import { Package } from "lucide-react";

/** Photo du produit, ou ses initiales sur une couleur stable si aucune photo. */
export function ProductThumb({ name, src, className = "" }: { name: string; src?: string; className?: string }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" loading="lazy" className={`bg-gray-100 object-cover ${className}`} />;
  }
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const tones = ["bg-sky-50 text-sky-700", "bg-wax-light text-amber-800", "bg-emerald-50 text-emerald-700", "bg-rose-50 text-rose-700", "bg-indigo-50 text-indigo-700"];
  const tone = tones[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % tones.length];
  return <span className={`flex items-center justify-center font-display text-2xl font-bold ${tone} ${className}`}>{initials || <Package className="h-6 w-6" />}</span>;
}
