// /llms.txt : présentation de WURE pour les assistants IA (format proposé sur llmstxt.org).
// Généré à partir des mêmes données que le site, pour rester exact.
import { PLANS, TRIAL_DAYS, formatFcfa } from "@/lib/plans";
import { LEGAL_ENTITY, PLATFORM_NAME, SITE_URL } from "@/lib/site";
import { COUNTRIES, SOLUTIONS, SUMMARY, TAGLINE } from "@/lib/seo";

export const dynamic = "force-static";

export function GET() {
  const price = (p: (typeof PLANS)[number]) => {
    if (!p.priceMonthly && !p.priceYearly) return "gratuit, sans limite de durée";
    const parts = [];
    if (p.priceMonthly) parts.push(`${formatFcfa(p.priceMonthly)} par mois`);
    if (p.priceYearly) parts.push(`${formatFcfa(p.priceYearly)} par an`);
    return parts.join(" ou ");
  };

  const text = `# ${PLATFORM_NAME}

> ${SUMMARY}

${PLATFORM_NAME} (« ${TAGLINE} ») est édité par ${LEGAL_ENTITY.name}, à Dakar (Sénégal). Il s'utilise dans le navigateur d'un téléphone Android ou iPhone, d'une tablette ou d'un ordinateur, et s'installe comme une application. Langues : français, anglais (en cours). Monnaie : franc CFA (XOF, XAF) par défaut ; chaque entreprise peut choisir sa devise (franc guinéen, dalasi, ouguiya, naira, cedi, euro, dollar…).

## Fonctions
- Facturation : factures et devis en FCFA avec logo, couleur, NINEA et RCCM ; envoi par WhatsApp, email ou PDF ; suivi des factures payées et en retard.
- Caisse (point de vente) : encaissement en espèces, Wave, Orange Money ou carte ; monnaie à rendre ; ticket imprimé (58 ou 80 mm) ou partagé ; ouverture et clôture de caisse.
- Gestion de stock : stock mis à jour à chaque vente, alertes de rupture, stock par boutique, valeur du stock.
- Gestion commerciale : devis, bons de commande, achats fournisseurs, dépôts-ventes, livraisons, clients et fournisseurs, rapports de ventes, marge brute.
- Équipe : comptes employés avec rôles (caissier, commercial, comptable, lecture seule) ; plusieurs boutiques.

## Tarifs (FCFA)
${PLANS.map((p) => `- ${p.name} : ${price(p)}. ${p.features.join(" ; ")}.`).join("\n")}
- Essai : ${TRIAL_DAYS} jours de toutes les fonctions, sans carte bancaire.
- Paiement des abonnements : Wave, Orange Money, Mobile Money ou virement.

## Pays
${COUNTRIES.join(", ")} et toute la zone FCFA.

## Pages
- [Accueil](${SITE_URL}/): présentation, tarifs et questions fréquentes
${SOLUTIONS.map((s) => `- [${s.metaTitle}](${SITE_URL}/solutions/${s.slug}): ${s.metaDescription}`).join("\n")}
- [Créer un compte](${SITE_URL}/login?tab=register): inscription gratuite
- [Conditions d'utilisation](${SITE_URL}/legal/conditions)
- [Confidentialité](${SITE_URL}/legal/confidentialite)

## Contact
- Email : ${LEGAL_ENTITY.email}
- Téléphone et WhatsApp : ${LEGAL_ENTITY.phone}
`;
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
