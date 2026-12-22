// Nom et adresse publics de la plateforme (partagés serveur / navigateur).
export const PLATFORM_NAME = "WURE";
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.wure.app").replace(/\/$/, "");
/** Prix de l'option « Boutique en ligne », en FCFA. */
export const STOREFRONT_PRICE = 100_000;

/** Identité légale de l'exploitant : à compléter avant la mise en ligne (affichée dans les mentions légales). */
export const LEGAL_ENTITY = {
  name: "Bamba Technologies",
  form: "", // ex. SARL, SUARL, entreprise individuelle
  address: "Dakar, Sénégal",
  ninea: "",
  rccm: "",
  director: "", // directeur de la publication
  email: "contact@wure.app",
  phone: "+221 78 135 76 07",
};
