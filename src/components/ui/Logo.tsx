/* eslint-disable @next/next/no-img-element */
const LOGO_URL = "https://res.cloudinary.com/dwp4isflu/image/upload/v1783543056/logo_anime_1_yqs3cu.png";

/** Logo WiFacture recadré : l'image d'origine a beaucoup de marges, on agrandit le losange au centre. */
export function Logo({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <span className={`relative inline-block shrink-0 overflow-hidden ${className}`} aria-hidden>
      <img src={LOGO_URL} alt="" className="absolute inset-0 h-full w-full scale-[1.9] object-cover" />
    </span>
  );
}
