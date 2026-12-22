import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"
import { formatMoney, currencySymbol } from "./currency"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Montant dans la devise choisie par l'entreprise (Paramètres › Entreprise). */
export function formatCurrency(amount: number) {
  return formatMoney(amount)
}

export { currencySymbol }

export function formatDate(dateString: string) {
  const date = new Date(dateString)
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  }).format(date)
}
