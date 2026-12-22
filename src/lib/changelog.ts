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
}

export const RELEASES: Release[] = [
  {
    id: "2026-12-22",
    title: "Nouveau menu d'accueil et nouvelle marque WURE",
    body: "Après la connexion, tous vos modules s'affichent en icônes : touchez-en un pour l'ouvrir. Le bouton WURE en haut de chaque page vous y ramène. L'application vous dit aussi ce qui a réussi ou échoué et demande confirmation avant chaque suppression.",
  },
];
