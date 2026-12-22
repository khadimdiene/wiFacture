import Image from "next/image";
import Link from "next/link";
import { Check } from "lucide-react";
import { LandingNav } from "@/components/landing/LandingNav";
import { Pricing } from "@/components/landing/Pricing";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { JsonLd } from "@/components/seo/JsonLd";
import { TRIAL_DAYS } from "@/lib/plans";
import { SITE_URL } from "@/lib/site";
import { SOLUTIONS, TAGLINE, faqLd, organizationLd, softwareLd } from "@/lib/seo";

export default function LandingPage() {
  return (
    <div className="bg-white text-ink">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            organizationLd(),
            { "@type": "WebSite", "@id": `${SITE_URL}/#site`, url: SITE_URL, name: "WURE", inLanguage: "fr", publisher: { "@id": `${SITE_URL}/#organisation` } },
            softwareLd(),
            faqLd(FAQ),
          ],
        }}
      />
      <LandingNav />

      {/* ═══════════ Ouverture : le marché + le ticket qui s'imprime ═══════════ */}
      <section className="relative isolate overflow-hidden bg-sky-950">
        <Image
          src="/images/marche-ziguinchor.jpg"
          alt="Commerçantes au marché de Ziguinchor"
          fill
          preload
          sizes="100vw"
          className="-z-10 object-cover object-[50%_30%] opacity-60"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-b from-sky-950/40 via-sky-950/60 to-sky-950 lg:bg-gradient-to-r lg:from-sky-950 lg:via-sky-950/75 lg:to-sky-950/10" />

        <div className="mx-auto grid max-w-6xl gap-10 px-5 pb-16 pt-14 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:pb-24 lg:pt-20">
          <div className="text-white">
            <h1 className="max-w-xl font-display text-[2.6rem] font-bold leading-[1.02] tracking-tight sm:text-6xl lg:text-[4.25rem]">
              {TAGLINE}.
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-sky-100">
              WURE réunit la facturation, la caisse et la gestion de stock de votre commerce. Encaissez en espèces, Wave ou Orange Money et envoyez vos factures, depuis votre téléphone, en FCFA.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link href="/login?tab=register" className="rounded-2xl bg-wax px-7 py-4 text-center text-base font-semibold text-ink hover:bg-wax-dark">
                Créer mon compte gratuit
              </Link>
              <a href="#fonctions" className="rounded-2xl px-7 py-4 text-center text-base font-semibold text-white ring-1 ring-white/30 hover:bg-white/10">
                Voir comment ça marche
              </a>
            </div>
            <p className="mt-5 text-sm text-sky-200">{TRIAL_DAYS} jours d'essai de toutes les fonctions, sans carte bancaire.</p>
          </div>

          <Receipt />
        </div>
      </section>

      {/* ═══════════ Les gestes du quotidien ═══════════ */}
      <section id="fonctions" className="scroll-mt-16 px-5 py-20 lg:py-28">
        <div className="mx-auto max-w-6xl">
          <h2 className="max-w-2xl font-display text-4xl font-bold leading-tight tracking-tight text-sky-900 sm:text-5xl">
            Ce que vous faites chaque jour, en moins de gestes.
          </h2>

          <div className="mt-14 space-y-20 lg:space-y-28">
            {/* Encaisser */}
            <Feature
              title="Encaisser en trois touches"
              text="Touchez les produits, choisissez espèces, Wave, Orange Money ou carte, et c'est encaissé. WURE calcule la monnaie à rendre et imprime le ticket."
              points={["Monnaie à rendre calculée", "Ticket imprimable ou partagé", "Ventes du jour toujours à jour"]}
              media={<CashMock />}
            />
            {/* Stock */}
            <Feature
              reverse
              title="Un stock qui se tient tout seul"
              text="Chaque vente retire les articles du stock. Vous voyez ce qui part, ce qui dort et ce qu'il faut racheter avant la rupture."
              points={["Alerte quand un produit va manquer", "Stock séparé pour chaque boutique", "Valeur du stock en un coup d'œil"]}
              media={
                <PhotoWithNote src="/images/stock-cartons.jpg" alt="Commerçants vérifiant des cartons de marchandise" note={<StockNote />} />
              }
            />
            {/* Suivre */}
            <Feature
              title="Votre chiffre du jour, où que vous soyez"
              text="Au marché, chez un fournisseur ou à la maison : ouvrez WURE et voyez ce que chaque boutique a encaissé. Les factures impayées sont repérées pour vous."
              points={["Encaissements par boutique et par moyen de paiement", "Factures et devis avec votre logo", "Relances des factures en retard"]}
              media={<PhotoWithNote src="/images/commercant-telephone.jpg" alt="Commerçant souriant consultant son téléphone" note={<DayNote />} />}
            />
          </div>
        </div>
      </section>

      {/* ═══════════ Forfait Entreprise : plusieurs boutiques ═══════════ */}
      <section id="entreprise" className="scroll-mt-16 bg-sky-50 px-5 py-20 lg:py-28">
        <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-2 lg:items-center">
          <div>
            <h2 className="font-display text-4xl font-bold leading-tight tracking-tight text-sky-900 sm:text-5xl">
              Plusieurs boutiques, un seul tableau de bord.
            </h2>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-gray-700">
              Avec le forfait Entreprise, ouvrez autant de boutiques et de comptes employés que nécessaire. Chaque caissier ne voit que sa caisse ; vous voyez tout.
            </p>
            <ul className="mt-8 space-y-4">
              {[
                ["Boutiques illimitées", "Un stock et une caisse par point de vente, les totaux réunis pour vous."],
                ["Une personne, un rôle", "Caissier, commercial, comptable ou lecture seule : chacun accède à ce qui le concerne."],
                ["Vos données restent les vôtres", "Chaque entreprise a son espace fermé. Aucun autre commerçant n'y a accès."],
              ].map(([title, text]) => (
                <li key={title} className="flex gap-3">
                  <Check className="mt-1 h-5 w-5 shrink-0 text-cash" />
                  <p>
                    <span className="font-semibold text-ink">{title}.</span> <span className="text-gray-600">{text}</span>
                  </p>
                </li>
              ))}
            </ul>
            <Link href="/login?tab=register&plan=entreprise" className="mt-9 inline-block rounded-2xl bg-sky-900 px-7 py-4 font-semibold text-white hover:bg-sky-800">
              Essayer le forfait Entreprise
            </Link>
          </div>

          <div className="relative">
            <div className="relative aspect-[4/3] overflow-hidden rounded-[32px]">
              <Image src="/images/marche-senegal.jpg" alt="Commerçantes au marché au Sénégal" fill sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" />
            </div>
            <StoresCard />
          </div>
        </div>
      </section>

      {/* ═══════════ Un logiciel pour tout le business (liens vers les pages solutions) ═══════════ */}
      <section id="solutions" className="scroll-mt-16 px-5 py-20 lg:py-28">
        <div className="mx-auto max-w-6xl">
          <h2 className="max-w-2xl font-display text-4xl font-bold leading-tight tracking-tight text-sky-900 sm:text-5xl">
            Un seul logiciel pour gérer tout votre business.
          </h2>
          <ul className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {SOLUTIONS.map((s) => (
              <li key={s.slug}>
                <Link
                  href={`/solutions/${s.slug}`}
                  className="flex h-full flex-col gap-4 rounded-3xl border border-gray-200 p-5 transition-colors hover:border-sky-300 hover:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/icons/modules/${s.art}.svg`} alt="" aria-hidden className="h-12 w-12" />
                  <span className="font-semibold leading-snug text-ink">{s.metaTitle.split(/[:,]/)[0].trim()}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ═══════════ Tarifs ═══════════ */}
      <section id="tarifs" className="scroll-mt-16 bg-[#f6f7fb] px-5 py-20 lg:py-28">
        <div className="mx-auto max-w-6xl">
          <div className="mx-auto mb-10 max-w-2xl text-center">
            <h2 className="font-display text-4xl font-bold tracking-tight text-sky-900 sm:text-5xl">Un prix fixe, en FCFA.</h2>
            <p className="mt-4 text-lg text-gray-600">
              Commencez gratuitement. Payez par Wave, Orange Money ou virement quand vous êtes prêt.
            </p>
          </div>
          <Pricing />
        </div>
      </section>

      {/* ═══════════ Questions ═══════════ */}
      <section id="questions" className="scroll-mt-16 px-5 py-20 lg:py-28">
        <div className="mx-auto max-w-3xl">
          <h2 className="font-display text-4xl font-bold tracking-tight text-sky-900">Vos questions</h2>
          <div className="mt-8 divide-y divide-gray-200 border-y border-gray-200">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-semibold text-ink">
                  {q}
                  <span className="text-2xl font-normal text-sky-700 transition-transform group-open:rotate-45" aria-hidden>+</span>
                </summary>
                <p className="mt-3 leading-relaxed text-gray-600">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ═══════════ Appel final ═══════════ */}
      <section className="bg-wax px-5 py-16">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 md:flex-row md:items-center">
          <h2 className="max-w-xl font-display text-3xl font-bold leading-tight text-ink sm:text-4xl">
            Organisez votre business avec WURE dès aujourd&apos;hui.
          </h2>
          <Link href="/login?tab=register" className="shrink-0 rounded-2xl bg-sky-900 px-7 py-4 font-semibold text-white hover:bg-sky-800">
            Créer mon compte gratuit
          </Link>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}

const FAQ: [string, string][] = [
  ["Qu'est-ce que WURE ?", "WURE est un logiciel de gestion en ligne pour les commerçants et les PME d'Afrique de l'Ouest. Il réunit la facturation, les devis, la caisse, la gestion de stock, les clients et les rapports, en FCFA, avec Wave et Orange Money."],
  ["WURE est-il gratuit ?", "Oui, le forfait Gratuit couvre 1 boutique, 1 utilisateur, 50 produits et 20 factures par mois, sans limite de durée. Le forfait Pro coûte 5 000 F par mois ou 50 000 F par an ; le forfait Entreprise 150 000 F par an, boutiques et utilisateurs illimités."],
  ["Dans quels pays fonctionne WURE ?", "Au Sénégal, dans toute l'UEMOA (Côte d'Ivoire, Mali, Burkina Faso, Bénin, Togo, Niger, Guinée-Bissau), en zone CEMAC, en Guinée, en Gambie, en Mauritanie et ailleurs. Chaque entreprise choisit sa devise (franc CFA, franc guinéen, dalasi, naira, euro…) et l'application existe aussi en anglais. Il suffit d'un téléphone et d'une connexion internet."],
  ["Faut-il un ordinateur ?", "Non. WURE fonctionne dans le navigateur de votre téléphone. Un ordinateur ou une tablette sont pratiques pour la caisse, mais pas obligatoires."],
  [`Que se passe-t-il après les ${TRIAL_DAYS} jours d'essai ?`, "Votre compte passe automatiquement au forfait Gratuit. Vous gardez toutes vos données, et vous pouvez choisir un forfait payant à tout moment."],
  ["Comment je paie mon abonnement ?", "Par Wave, Orange Money ou virement. Écrivez-nous sur WhatsApp depuis la page Abonnement : votre forfait est activé dès réception du paiement."],
  ["D'autres commerçants peuvent-ils voir mes chiffres ?", "Non. Chaque entreprise a son propre espace fermé, protégé au niveau de la base de données. Seules les personnes que vous invitez y ont accès."],
  ["Puis-je ajouter mes employés ?", "Oui, à partir du forfait Pro (3 utilisateurs) et sans limite avec le forfait Entreprise. Vous choisissez le rôle de chacun : caissier, commercial, comptable ou lecture seule."],
];

/* ───────────── Éléments visuels ───────────── */

function Receipt() {
  const lines: [string, string][] = [
    ["2 × Riz parfumé 5 kg", "9 000"],
    ["1 × Huile 1 L", "1 500"],
    ["3 × Savon", "900"],
    ["1 × Lait en poudre", "2 750"],
  ];
  return (
    <div className="relative mx-auto w-full max-w-[330px] lg:mx-0 lg:justify-self-end">
      {/* fente de l'imprimante */}
      <div className="relative z-10 mx-auto h-3 w-[92%] rounded-full bg-sky-950 ring-1 ring-white/10" aria-hidden />
      <div className="receipt-print -mt-1.5 mx-auto w-[86%]">
        <div className="receipt-edge bg-white px-6 pb-9 pt-6 font-receipt text-[13px] text-ink shadow-2xl">
          <p className="text-center text-sm font-bold">BOUTIQUE KEUR FATOU</p>
          <p className="text-center text-[11px] text-gray-500">Marché Saint-Maur, Ziguinchor</p>
          <p className="mt-1 text-center text-[11px] text-gray-500">Ticket T241011-0932</p>
          <div className="my-3 border-t border-dashed border-gray-400" />
          <dl className="space-y-1.5">
            {lines.map(([l, v]) => (
              <div key={l} className="flex justify-between gap-3">
                <dt>{l}</dt>
                <dd className="tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="my-3 border-t border-dashed border-gray-400" />
          <div className="flex justify-between text-base font-bold">
            <span>TOTAL</span>
            <span className="tabular-nums">14 150 F</span>
          </div>
          <div className="mt-1 flex justify-between text-[12px]">
            <span>Payé par Wave</span>
            <span className="font-semibold text-cash">reçu</span>
          </div>
          <p className="mt-4 text-center text-[11px] text-gray-500">Stock mis à jour</p>
        </div>
      </div>
    </div>
  );
}

function Feature({ title, text, points, media, reverse }: { title: string; text: string; points: string[]; media: React.ReactNode; reverse?: boolean }) {
  return (
    <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
      <div className={reverse ? "lg:order-2" : ""}>
        <h3 className="font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">{title}</h3>
        <p className="mt-4 max-w-lg text-lg leading-relaxed text-gray-600">{text}</p>
        <ul className="mt-6 space-y-2.5">
          {points.map((p) => (
            <li key={p} className="flex gap-3 text-ink">
              <Check className="mt-0.5 h-5 w-5 shrink-0 text-cash" /> {p}
            </li>
          ))}
        </ul>
      </div>
      <div className={reverse ? "lg:order-1" : ""}>{media}</div>
    </div>
  );
}

function PhotoWithNote({ src, alt, note }: { src: string; alt: string; note: React.ReactNode }) {
  return (
    <div className="relative pb-10">
      <div className="relative aspect-[4/3] overflow-hidden rounded-[32px]">
        <Image src={src} alt={alt} fill sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" />
      </div>
      <div className="absolute -bottom-0 left-4 right-4 sm:left-auto sm:right-6 sm:w-72">{note}</div>
    </div>
  );
}

function CashMock() {
  const methods = ["Espèces", "Wave", "Orange Money", "Carte"];
  return (
    <div className="rounded-[28px] border border-gray-200 bg-white p-6 shadow-[0_24px_60px_-30px_rgba(71,10,110,0.35)] sm:p-8">
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-sm font-medium text-gray-500">Total à payer</p>
        <p className="text-xs text-gray-400">4 articles</p>
      </div>
      <p className="mt-1 font-display text-5xl font-extrabold tracking-tight text-ink tabular-nums">14 150 F</p>

      <div className="mt-6 grid grid-cols-2 gap-2 text-sm font-semibold">
        {methods.map((m, i) => (
          <span
            key={m}
            className={`rounded-xl py-3 text-center ${i === 0 ? "bg-sky-600 text-white" : "border border-gray-200 text-gray-600"}`}
          >
            {m}
          </span>
        ))}
      </div>

      <dl className="mt-6 divide-y divide-dashed divide-gray-200 rounded-2xl bg-gray-50 px-4">
        <div className="flex items-center justify-between py-3">
          <dt className="text-sm text-gray-500">Reçu du client</dt>
          <dd className="font-display text-xl font-bold text-ink tabular-nums">15 000 F</dd>
        </div>
        <div className="flex items-center justify-between py-3">
          <dt className="text-sm font-semibold text-ink">Monnaie à rendre</dt>
          <dd className="font-display text-3xl font-extrabold text-sky-700 tabular-nums">850 F</dd>
        </div>
      </dl>

      <p className="mt-5 rounded-xl bg-wax py-4 text-center text-lg font-bold text-ink">Encaisser</p>
    </div>
  );
}

function StockNote() {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-xl ring-1 ring-sky-900/5">
      <p className="text-sm font-semibold text-ink">Stock bas</p>
      <ul className="mt-2 space-y-1.5 text-sm">
        <li className="flex justify-between"><span className="text-gray-600">Huile 1 L</span><span className="font-semibold text-amber-700">3 restants</span></li>
        <li className="flex justify-between"><span className="text-gray-600">Sucre 1 kg</span><span className="font-semibold text-red-600">Rupture</span></li>
      </ul>
    </div>
  );
}

function DayNote() {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-xl ring-1 ring-sky-900/5">
      <p className="text-sm text-gray-500">Encaissé aujourd'hui</p>
      <p className="font-display text-3xl font-bold text-ink">186 500 F</p>
      <p className="mt-1 text-sm text-gray-500">42 ventes dans 3 boutiques</p>
    </div>
  );
}

function StoresCard() {
  const stores: [string, number, string][] = [
    ["Sandaga, Dakar", 92, "412 000 F"],
    ["Thiès centre", 64, "287 500 F"],
    ["Ziguinchor", 41, "183 000 F"],
  ];
  return (
    <div className="relative -mt-16 ml-auto mr-4 w-[88%] rounded-3xl bg-white p-5 shadow-2xl ring-1 ring-sky-900/5 sm:w-80 lg:-ml-10 lg:mr-0">
      <p className="text-sm text-gray-500">Cette semaine</p>
      <p className="font-display text-2xl font-bold text-ink">882 500 F</p>
      <ul className="mt-4 space-y-3">
        {stores.map(([name, pct, amount]) => (
          <li key={name}>
            <div className="flex justify-between text-sm">
              <span className="text-ink">{name}</span>
              <span className="font-semibold text-ink">{amount}</span>
            </div>
            <div className="mt-1 h-2 rounded-full bg-sky-50">
              <div className="h-full rounded-full bg-sky-600" style={{ width: `${pct}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
