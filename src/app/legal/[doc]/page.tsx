import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Wordmark } from "@/components/ui/Logo";
import { LEGAL_ENTITY as E, PLATFORM_NAME as P } from "@/lib/site";

type Section = { h: string; p: string[] };
type Doc = { title: string; description: string; sections: Section[] };

const UPDATED = "22 décembre 2026";

const DOCS: Record<string, Doc> = {
  conditions: {
    title: "Conditions d'utilisation",
    description: `Règles d'utilisation de ${P} : comptes, forfaits, responsabilités.`,
    sections: [
      { h: "Objet", p: [`${P} est un logiciel en ligne de facturation, de caisse et de gestion de stock pour les commerces et les entreprises, édité par ${E.name}. En créant un compte, vous acceptez les présentes conditions.`] },
      { h: "Compte", p: ["Vous êtes responsable des informations fournies, de la confidentialité de vos accès et des actions faites depuis votre compte et ceux de vos employés. Signalez-nous sans attendre toute utilisation non autorisée."] },
      { h: "Forfaits et paiement", p: ["Les prix sont affichés en FCFA. Les forfaits payants sont payables d'avance par Mobile Money ou virement. Sans renouvellement, le compte repasse au forfait Gratuit ; vos données sont conservées."] },
      { h: "Disponibilité", p: ["Nous faisons le nécessaire pour que le service soit disponible et sauvegardé, sans pouvoir garantir une absence totale d'interruption. Les opérations de maintenance sont faites, autant que possible, en dehors des heures d'ouverture des commerces."] },
      { h: "Responsabilité", p: [`${P} est un outil d'aide à la gestion. Vous restez responsable de vos déclarations comptables et fiscales et de la vérification des documents émis. Notre responsabilité est limitée aux sommes payées pour le service au cours des douze derniers mois, sauf faute lourde ou intentionnelle.`] },
      { h: "Propriété", p: [`Vos données vous appartiennent : vous pouvez les exporter et demander leur suppression. Le logiciel, son code, sa marque et ses contenus restent la propriété de ${E.name}. Toute copie ou reproduction du logiciel est interdite sans accord écrit.`] },
      { h: "Résiliation", p: ["Vous pouvez arrêter d'utiliser le service à tout moment. Nous pouvons résilier un compte en cas de manquement grave à ces conditions, après mise en demeure restée sans effet, sauf urgence (fraude, contenu illicite)."] },
      { h: "Droit applicable", p: ["Ces conditions sont soumises au droit sénégalais. En cas de litige, une solution amiable est recherchée en premier ; à défaut, les tribunaux de Dakar sont compétents."] },
    ],
  },
  confidentialite: {
    title: "Politique de confidentialité",
    description: `Comment ${P} collecte, utilise et protège les données des commerçants et de leurs clients.`,
    sections: [
      { h: "Responsable", p: [`${E.name} est responsable des données de votre compte ${P}. Pour les données de vos propres clients que vous enregistrez (coordonnées, factures), vous êtes responsable du traitement et ${P} agit pour votre compte comme sous-traitant.`] },
      { h: "Données traitées", p: ["Compte : nom, email, téléphone, entreprise, logo. Activité : produits, stock, ventes, factures, clients que vous enregistrez. Technique : journaux de connexion et de sécurité."] },
      { h: "Finalités", p: ["Fournir le service, sécuriser les comptes, facturer les abonnements, assurer le support, et vous informer des nouveautés (vous pouvez refuser ces messages à tout moment)."] },
      { h: "Ce que nous ne faisons pas", p: ["Nous ne vendons pas vos données et ne les utilisons pas pour de la publicité ciblée. Aucun autre commerçant ne voit vos chiffres : chaque entreprise a son espace fermé, protégé au niveau de la base de données."] },
      { h: "Prestataires", p: ["Hébergement et base de données : Vercel Inc. et Supabase Inc. ; emails : Resend ; images : Cloudinary ; paiement des abonnements : SasPay et Wave. Certains sont situés hors d'Afrique de l'Ouest ; les transferts sont limités au nécessaire et encadrés par leurs engagements contractuels de sécurité."] },
      { h: "Durée de conservation", p: ["Tant que le compte est actif, puis 12 mois après sa fermeture (sauf obligation légale plus longue, notamment comptable, jusqu'à 10 ans pour les pièces de facturation)."] },
      { h: "Sécurité", p: ["Connexions chiffrées (HTTPS), mots de passe jamais stockés en clair, accès par rôle, cloisonnement des entreprises, sauvegardes régulières."] },
      { h: "Vos droits", p: [`Accès, rectification, opposition et suppression : écrivez à ${E.email}. Au Sénégal, vous pouvez saisir la Commission de protection des données personnelles (CDP), conformément à la loi n° 2008-12 du 25 janvier 2008 ; ailleurs, l'autorité compétente de votre pays.`] },
      { h: "Cookies", p: ["Nous utilisons uniquement les cookies et le stockage local nécessaires à la connexion et à vos préférences d'affichage. Aucun cookie publicitaire."] },
    ],
  },
  "mentions-legales": {
    title: "Mentions légales",
    description: `Éditeur, hébergeur et contact de ${P}.`,
    sections: [
      { h: "Éditeur", p: [
        [E.name, E.form].filter(Boolean).join(", "),
        E.address,
        [E.ninea && `NINEA ${E.ninea}`, E.rccm && `RCCM ${E.rccm}`].filter(Boolean).join(" · "),
        E.director && `Directeur de la publication : ${E.director}`,
        `Contact : ${E.email} · ${E.phone}`,
      ].filter(Boolean) },
      { h: "Hébergement", p: ["Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis.", "Base de données : Supabase Inc., San Francisco, États-Unis."] },
      { h: "Signaler un contenu", p: [`Pour signaler un usage frauduleux ou un contenu illicite, écrivez à ${E.email} en indiquant l'adresse de la page et le motif. Nous retirons promptement tout contenu manifestement illicite.`] },
      { h: "Propriété intellectuelle", p: [`La marque ${P}, son logo et le logiciel sont protégés. Toute reproduction est interdite sans autorisation écrite.`] },
    ],
  },
};

type Props = { params: Promise<{ doc: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = DOCS[(await params).doc];
  return d ? { title: d.title, description: d.description, alternates: { canonical: `/legal/${(await params).doc}` } } : {};
}

export default async function LegalPage({ params }: Props) {
  const { doc } = await params;
  const d = DOCS[doc];
  if (!d) notFound();
  return (
    <div className="min-h-dvh bg-white text-ink">
      <header className="border-b border-gray-100">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-5">
          <Link href="/" aria-label={`${P}, accueil`}>
            <Wordmark className="h-8 text-ink" />
          </Link>
          <nav className="flex gap-4 text-sm text-gray-600" aria-label="Documents">
            {Object.entries(DOCS).map(([k, v]) => (
              <Link key={k} href={`/legal/${k}`} aria-current={k === doc ? "page" : undefined} className={`hidden sm:block ${k === doc ? "font-semibold text-sky-900" : "hover:text-sky-900"}`}>
                {v.title.replace("Politique de ", "")}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <article className="mx-auto max-w-3xl px-5 py-12">
        <h1 className="font-display text-4xl font-bold tracking-tight text-sky-900">{d.title}</h1>
        <p className="mt-2 text-sm text-gray-500">Mise à jour le {UPDATED}</p>
        <div className="mt-10 space-y-8">
          {d.sections.map((s) => (
            <section key={s.h}>
              <h2 className="text-lg font-semibold text-ink">{s.h}</h2>
              {s.p.map((t) => (
                <p key={t.slice(0, 40)} className="mt-2 leading-relaxed text-gray-700">{t}</p>
              ))}
            </section>
          ))}
        </div>
        <p className="mt-12 text-sm">
          <Link href="/" className="font-semibold text-sky-700 underline underline-offset-2">Retour à l&apos;accueil</Link>
        </p>
      </article>
    </div>
  );
}
