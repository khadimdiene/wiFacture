/**
 * Ce qui change pour les clients, du plus récent au plus ancien.
 * Après chaque déploiement, le premier élément s'affiche une fois à chacun : « WURE a été mis à jour ».
 * Ajoutez une ligne ici quand une mise à jour mérite d'être annoncée ; sinon le message reste générique.
 * Pour une annonce détaillée dans la cloche (et par email), utilisez Administration › Annonces.
 */
export interface Release {
  /** Identifiant unique, par exemple la date : 2026-12-22. */
  id: string;
  title: string;
  body: string;
  /** Version anglaise (facultative) */
  en?: { title: string; body: string };
}

export const RELEASES: Release[] = [
  {
    id: "2026-12-22-international",
    title: "Votre pays, votre devise, et l'anglais",
    body: "Choisissez votre pays et votre devise dans Paramètres › Entreprise (franc CFA, franc guinéen, dalasi, naira, cedi, euro…) : tous les montants s'affichent dans cette devise. Le bouton FR / EN passe la connexion, le menu et la navigation en anglais ; les modules suivront.",
    en: {
      title: "Your country, your currency, and English",
      body: "Pick your country and currency in Settings › Business (CFA franc, Guinean franc, dalasi, naira, cedi, euro…): every amount is shown in that currency. The FR / EN button switches sign-in, the menu and navigation to English; the modules will follow.",
    },
  },
  {
    id: "2026-12-22",
    title: "Nouveau menu d'accueil et nouvelle marque WURE",
    body: "Après la connexion, tous vos modules s'affichent en icônes : touchez-en un pour l'ouvrir. Le bouton WURE en haut de chaque page vous y ramène. L'application vous dit aussi ce qui a réussi ou échoué et demande confirmation avant chaque suppression.",
  },
];
