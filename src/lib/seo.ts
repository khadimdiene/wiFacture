// Référencement : textes des pages « solutions » et données structurées schema.org.
// Les mêmes faits servent à Google, aux assistants IA (ChatGPT, Gemini, Perplexity…) et à /llms.txt :
// ne décrire ici que ce que le logiciel fait réellement.
import type { ModuleArt } from "@/components/layout/ModuleIcon";
import { LEGAL_ENTITY, PLATFORM_NAME, SITE_URL } from "@/lib/site";
import { PLANS, TRIAL_DAYS } from "@/lib/plans";

export const TAGLINE = "Votre business bien organisé";

/** Phrase de présentation reprise partout (balise description, JSON-LD, llms.txt). */
export const SUMMARY =
  `${PLATFORM_NAME} est un logiciel de gestion en ligne pour les commerçants et les PME d'Afrique de l'Ouest : facturation, devis, caisse, gestion de stock, clients et rapports, sur téléphone ou ordinateur, en FCFA, avec Wave et Orange Money.`;

export const KEYWORDS = [
  "logiciel de facturation",
  "logiciel de facturation gratuit",
  "facture en ligne",
  "logiciel de devis et factures",
  "logiciel de caisse",
  "caisse enregistreuse sur téléphone",
  "logiciel de gestion de stock",
  "gestion de stock",
  "logiciel de gestion commerciale",
  "gestion de business",
  "logiciel de gestion d'entreprise",
  "application de gestion de boutique",
  "gestion de boutique",
  "logiciel point de vente",
  "facturation Sénégal",
  "logiciel de gestion Sénégal",
  "FCFA",
  "Wave",
  "Orange Money",
  "Afrique de l'Ouest",
  "Côte d'Ivoire",
  "Mali",
  "PME",
  "commerçant",
];

export const COUNTRIES = ["Sénégal", "Côte d'Ivoire", "Mali", "Burkina Faso", "Bénin", "Togo", "Niger", "Guinée-Bissau", "Guinée", "Gambie", "Mauritanie", "Cameroun", "Gabon", "Congo", "Tchad", "RD Congo", "Maroc"];

export interface Solution {
  slug: string;
  art: ModuleArt;
  /** Balise <title> (sans le nom de la marque, ajouté par le gabarit). */
  metaTitle: string;
  metaDescription: string;
  h1: string;
  intro: string;
  benefits: [string, string][];
  forWho: string;
  faq: [string, string][];
}

export const SOLUTIONS: Solution[] = [
  {
    slug: "logiciel-de-facturation",
    art: "factures",
    metaTitle: "Logiciel de facturation en ligne gratuit, en FCFA",
    metaDescription:
      "Créez vos factures et devis en FCFA avec votre logo depuis votre téléphone. Relances des impayés, paiement Wave et Orange Money. Gratuit pour démarrer.",
    h1: "Le logiciel de facturation pensé pour les commerces d'Afrique de l'Ouest.",
    intro:
      "Faites une facture ou un devis en une minute, à votre logo et à votre couleur, puis envoyez-le par WhatsApp ou en PDF. WURE suit ce qui est payé et repère les factures en retard pour vous.",
    benefits: [
      ["Factures et devis à votre image", "Votre logo, votre couleur, vos coordonnées, votre NINEA et votre RCCM sur chaque facture et chaque devis."],
      ["Vos produits proposés à la saisie", "Tapez les premières lettres : le produit, son prix et le stock disponible s'affichent."],
      ["Les impayés repérés", "Factures payées, en partie payées ou en retard : vous savez qui relancer, et combien."],
      ["Partage en un geste", "PDF, impression ou envoi par WhatsApp et email, depuis le téléphone."],
    ],
    forWho: "Commerçants, grossistes, prestataires de services, artisans et PME qui facturent en FCFA.",
    faq: [
      ["Le logiciel de facturation est-il gratuit ?", `Oui, le forfait Gratuit permet 20 factures et devis par mois, sans limite de durée. Le forfait Pro (5 000 F par mois ou 50 000 F par an) rend les factures illimitées.`],
      ["Puis-je mettre mon logo et mon NINEA sur les factures ?", "Oui. Vous ajoutez votre logo, votre couleur, votre adresse, votre NINEA et votre RCCM une fois dans les paramètres : ils apparaissent sur chaque facture et devis."],
      ["Comment envoyer une facture à un client ?", "Depuis la facture, touchez Partager : envoi par WhatsApp, par email, téléchargement en PDF ou impression."],
    ],
  },
  {
    slug: "logiciel-de-caisse",
    art: "caisse",
    metaTitle: "Logiciel de caisse sur téléphone : espèces, Wave, Orange Money",
    metaDescription:
      "Transformez votre téléphone en caisse enregistreuse : ventes en trois touches, monnaie à rendre, ticket imprimé ou partagé, stock mis à jour à chaque vente.",
    h1: "Une caisse enregistreuse dans votre téléphone.",
    intro:
      "Touchez les produits, choisissez espèces, Wave, Orange Money ou carte, et c'est encaissé. WURE calcule la monnaie à rendre, imprime le ticket et retire les articles du stock.",
    benefits: [
      ["Encaisser en trois touches", "Les produits les plus vendus en premier, la recherche et le code-barres pour les autres."],
      ["Tous les moyens de paiement", "Espèces, Wave, Orange Money ou carte, avec la monnaie à rendre calculée."],
      ["Ouverture et clôture de caisse", "Fond de caisse, écarts à la clôture et total par moyen de paiement, pour chaque caissier."],
      ["Ticket imprimé ou partagé", "Sur imprimante thermique 58 ou 80 mm, en PDF ou par WhatsApp."],
    ],
    forWho: "Boutiques, quincailleries, alimentations, pharmacies, restaurants, salons et tout point de vente.",
    faq: [
      ["Faut-il acheter une caisse enregistreuse ?", "Non. WURE fonctionne dans le navigateur d'un téléphone, d'une tablette ou d'un ordinateur. Une imprimante de tickets est utile mais pas obligatoire."],
      ["La caisse fonctionne-t-elle avec Wave et Orange Money ?", "Oui. Chaque vente indique son moyen de paiement : espèces, Wave, Orange Money ou carte. Les totaux sont séparés à la clôture."],
      ["Mes caissiers peuvent-ils voir mes chiffres ?", "Non. Un caissier n'accède qu'à sa caisse. Le propriétaire voit toutes les boutiques et tous les rapports."],
    ],
  },
  {
    slug: "gestion-de-stock",
    art: "stock",
    metaTitle: "Logiciel de gestion de stock simple pour commerçants",
    metaDescription:
      "Suivez votre stock en temps réel : chaque vente retire les articles, alerte avant la rupture, stock par boutique, valeur du stock en FCFA.",
    h1: "Un stock qui se tient tout seul.",
    intro:
      "Chaque vente met le stock à jour. Vous voyez ce qui part, ce qui dort et ce qu'il faut racheter avant la rupture.",
    benefits: [
      ["Alerte avant la rupture", "Un seuil par produit : WURE vous prévient quand il faut recommander."],
      ["Stock par boutique", "Chaque point de vente a son propre stock, et vous voyez l'ensemble."],
      ["Valeur du stock", "Ce que vaut votre marchandise au prix d'achat, en FCFA, d'un coup d'œil."],
      ["Achats fournisseurs", "Vos commandes fournisseurs suivies, en attente ou reçues."],
    ],
    forWho: "Commerces de détail, grossistes, dépôts et magasins avec une ou plusieurs boutiques.",
    faq: [
      ["Comment le stock est-il mis à jour ?", "Automatiquement : chaque vente en caisse retire les articles vendus. Pour un arrivage ou une correction, vous ajustez les quantités en un geste."],
      ["Puis-je gérer le stock de plusieurs boutiques ?", "Oui. Chaque boutique a son propre stock. Le forfait Pro couvre 2 boutiques, le forfait Entreprise un nombre illimité."],
      ["Combien de produits puis-je enregistrer ?", "50 produits avec le forfait Gratuit, sans limite avec les forfaits Pro et Entreprise."],
    ],
  },
  {
    slug: "gestion-commerciale",
    art: "rapports",
    metaTitle: "Logiciel de gestion commerciale et de business pour PME",
    metaDescription:
      "Gérez tout votre business au même endroit : devis, commandes, factures, achats, stock, clients, équipe et rapports. Conçu pour les PME en FCFA.",
    h1: "Toute la gestion de votre business, au même endroit.",
    intro:
      "Du devis à l'encaissement, en passant par le stock, les achats et les clients : WURE réunit chaque étape. Vous suivez votre chiffre d'affaires et vos marges sans tableur.",
    benefits: [
      ["Tous vos documents", "Devis, bons de commande, factures et livraisons, avec vos produits proposés à la saisie."],
      ["Clients et fournisseurs", "Chaque client a sa fiche, avec l'historique de ses factures."],
      ["Rapports clairs", "Ventes du jour, chiffre par boutique, produits les plus vendus, marge brute."],
      ["Une équipe, des rôles", "Caissier, commercial, comptable ou lecture seule : chacun voit ce qui le concerne."],
    ],
    forWho: "PME, distributeurs, entreprises de services et commerçants qui veulent piloter leur activité.",
    faq: [
      ["Qu'est-ce qu'un logiciel de gestion commerciale ?", "C'est l'outil qui suit le cycle de vente d'une entreprise : devis, commandes, factures, encaissements, stock et clients. WURE réunit tout cela et y ajoute la caisse."],
      ["WURE remplace-t-il un logiciel de comptabilité ?", "WURE tient le journal des ventes et des achats et prépare les chiffres pour votre comptable. Vous restez responsable de vos déclarations fiscales."],
      ["Puis-je l'utiliser hors du Sénégal ?", "Oui. WURE fonctionne dans toute l'UEMOA (Côte d'Ivoire, Mali, Burkina Faso, Bénin, Togo, Niger, Guinée-Bissau), en zone CEMAC (Cameroun, Gabon, Congo, Tchad), en Guinée, en Gambie, en Mauritanie et au-delà. Chaque entreprise choisit sa devise : franc CFA, franc guinéen, dalasi, ouguiya, naira, cedi, euro, dollar…"],
    ],
  },
  {
    slug: "gestion-de-boutique",
    art: "accueil",
    metaTitle: "Application de gestion de boutique : ventes, stock et employés",
    metaDescription:
      "L'application pour gérer une ou plusieurs boutiques depuis votre téléphone : chiffre du jour, stock, caissiers et factures, où que vous soyez.",
    h1: "Gérez vos boutiques depuis votre poche.",
    intro:
      "Au marché, chez un fournisseur ou à la maison : ouvrez WURE et voyez ce que chaque boutique a encaissé aujourd'hui, ce qui reste en stock et ce que vos clients vous doivent.",
    benefits: [
      ["Le chiffre du jour en direct", "Encaissements par boutique et par moyen de paiement, mis à jour à chaque vente."],
      ["Plusieurs boutiques", "Un stock et une caisse par point de vente, les totaux réunis pour vous."],
      ["Vos employés encadrés", "Chaque employé a son compte et son rôle. Vous savez qui a vendu quoi."],
      ["Installée comme une application", "Ajoutez WURE à l'écran d'accueil de votre téléphone, sans passer par un magasin d'applications."],
    ],
    forWho: "Propriétaires de boutiques, de supérettes, de magasins de vêtements, de cosmétiques ou de pièces détachées.",
    faq: [
      ["Faut-il un ordinateur ?", "Non. WURE fonctionne sur téléphone Android ou iPhone. Un ordinateur ou une tablette sont pratiques pour la caisse, mais pas obligatoires."],
      ["Mes données sont-elles protégées ?", "Oui. Chaque entreprise a son espace fermé, protégé au niveau de la base de données. Seules les personnes que vous invitez y ont accès."],
      ["Combien coûte WURE ?", `Gratuit pour une boutique. Pro : 5 000 F par mois ou 50 000 F par an. Entreprise : 150 000 F par an, boutiques et utilisateurs illimités. ${TRIAL_DAYS} jours d'essai offerts.`],
    ],
  },
];

export const solutionBySlug = (slug: string) => SOLUTIONS.find((s) => s.slug === slug);

/* ───────────── Données structurées schema.org ───────────── */

export const ORG_ID = `${SITE_URL}/#organisation`;
export const APP_ID = `${SITE_URL}/#logiciel`;

export function organizationLd() {
  return {
    "@type": "Organization",
    "@id": ORG_ID,
    name: PLATFORM_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}/brand/wure-logo.png`,
    slogan: TAGLINE,
    description: SUMMARY,
    email: LEGAL_ENTITY.email,
    telephone: LEGAL_ENTITY.phone,
    address: { "@type": "PostalAddress", addressLocality: "Dakar", addressCountry: "SN" },
    areaServed: COUNTRIES.map((name) => ({ "@type": "Country", name })),
    parentOrganization: { "@type": "Organization", name: LEGAL_ENTITY.name, url: "https://bambatechnologies.com" },
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: LEGAL_ENTITY.email,
      telephone: LEGAL_ENTITY.phone,
      availableLanguage: ["French"],
    },
  };
}

export function softwareLd() {
  const offers = PLANS.flatMap((p) => {
    const list: object[] = [];
    if (p.priceMonthly !== null)
      list.push({ "@type": "Offer", name: `${p.name} (mensuel)`, price: p.priceMonthly, priceCurrency: "XOF", description: p.features.join(", ") });
    if (p.priceYearly !== null && p.priceYearly > 0)
      list.push({ "@type": "Offer", name: `${p.name} (annuel)`, price: p.priceYearly, priceCurrency: "XOF", description: p.features.join(", ") });
    return list;
  });
  return {
    "@type": "SoftwareApplication",
    "@id": APP_ID,
    name: PLATFORM_NAME,
    url: SITE_URL,
    image: `${SITE_URL}/brand/wure-icone-app.png`,
    description: SUMMARY,
    applicationCategory: "BusinessApplication",
    applicationSubCategory: "Logiciel de facturation, de caisse et de gestion de stock",
    operatingSystem: "Android, iOS, Windows, macOS (navigateur web)",
    inLanguage: "fr",
    countriesSupported: "SN, CI, ML, BF, BJ, TG, NE, GW, GN, GM, MR, CM, GA, CG, TD, CD, MA",
    featureList: [
      "Factures et devis en FCFA avec logo",
      "Caisse enregistreuse sur téléphone",
      "Paiements espèces, Wave, Orange Money et carte",
      "Gestion de stock multi-boutiques avec alertes de rupture",
      "Achats fournisseurs et bons de commande",
      "Suivi des clients et des impayés",
      "Rapports de ventes et de marges",
      "Comptes employés avec rôles",
    ],
    publisher: { "@id": ORG_ID },
    offers,
  };
}

export function faqLd(faq: [string, string][]) {
  return {
    "@type": "FAQPage",
    mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
  };
}
