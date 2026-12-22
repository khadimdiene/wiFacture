/* eslint-disable @next/next/no-img-element */
import { createElement } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Icônes en couleur de la planche WURE (public/icons/modules/*.svg). */
export type ModuleArt =
  | "accueil"
  | "caisse"
  | "stock"
  | "factures"
  | "clients"
  | "rapports"
  | "plus-d-outils"
  | "equipe"
  | "parametres"
  | "support"
  | "administration";

/**
 * Icône d'un module : le dessin en couleur de la marque s'il existe,
 * sinon l'icône au trait dans le violet WURE.
 */
export function ModuleIcon({
  art,
  icon,
  className = "h-5 w-5",
  lineClassName = "text-sky-600",
}: {
  art?: ModuleArt;
  icon: LucideIcon;
  className?: string;
  /** Couleur de l'icône au trait (modules sans dessin). */
  lineClassName?: string;
}) {
  if (art) return <img src={`/icons/modules/${art}.svg`} alt="" aria-hidden className={cn("shrink-0", className)} />;
  return createElement(icon, { className: cn("shrink-0", className, lineClassName), "aria-hidden": true });
}
