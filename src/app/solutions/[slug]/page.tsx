/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import { LandingNav } from "@/components/landing/LandingNav";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { JsonLd } from "@/components/seo/JsonLd";
import { TRIAL_DAYS } from "@/lib/plans";
import { PLATFORM_NAME, SITE_URL } from "@/lib/site";
import { APP_ID, SOLUTIONS, faqLd, solutionBySlug } from "@/lib/seo";

type Props = { params: Promise<{ slug: string }> };

// Pages fixes, générées à la construction : une adresse inconnue donne une page 404.
export const dynamicParams = false;
export function generateStaticParams() {
  return SOLUTIONS.map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const s = solutionBySlug((await params).slug);
  if (!s) return {};
  const url = `/solutions/${s.slug}`;
  return {
    title: s.metaTitle,
    description: s.metaDescription,
    alternates: { canonical: url },
    openGraph: { type: "website", url, title: `${s.metaTitle} · ${PLATFORM_NAME}`, description: s.metaDescription, siteName: PLATFORM_NAME, locale: "fr_FR" },
  };
}

export default async function SolutionPage({ params }: Props) {
  const s = solutionBySlug((await params).slug);
  if (!s) notFound();
  const url = `${SITE_URL}/solutions/${s.slug}`;
  const others = SOLUTIONS.filter((o) => o.slug !== s.slug);

  return (
    <div className="bg-white text-ink">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "WebPage",
              "@id": url,
              url,
              name: s.metaTitle,
              description: s.metaDescription,
              inLanguage: "fr",
              about: { "@id": APP_ID },
              isPartOf: { "@id": `${SITE_URL}/#site` },
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: PLATFORM_NAME, item: SITE_URL },
                { "@type": "ListItem", position: 2, name: s.metaTitle, item: url },
              ],
            },
            faqLd(s.faq),
          ],
        }}
      />
      <LandingNav />

      <section className="bg-sky-950 px-5 pb-16 pt-12 text-white lg:pb-24 lg:pt-20">
        <div className="mx-auto max-w-6xl">
          <nav aria-label="Fil d'Ariane" className="text-sm text-sky-300">
            <Link href="/" className="hover:text-white">{PLATFORM_NAME}</Link>
            <span aria-hidden className="mx-2">/</span>
            <span className="text-sky-100">{s.metaTitle.split(/[:,]/)[0].trim()}</span>
          </nav>
          <div className="mt-8 flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <h1 className="font-display text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl">{s.h1}</h1>
              <p className="mt-6 max-w-2xl text-lg leading-relaxed text-sky-100">{s.intro}</p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link href="/login?tab=register" className="rounded-2xl bg-wax px-7 py-4 text-center font-semibold text-ink hover:bg-wax-dark">
                  Créer mon compte gratuit
                </Link>
                <Link href="/#tarifs" className="rounded-2xl px-7 py-4 text-center font-semibold text-white ring-1 ring-white/30 hover:bg-white/10">
                  Voir les tarifs
                </Link>
              </div>
              <p className="mt-5 text-sm text-sky-300">{TRIAL_DAYS} jours d&apos;essai de toutes les fonctions, sans carte bancaire.</p>
            </div>
            <div className="hidden shrink-0 rounded-[36px] bg-white p-7 shadow-2xl lg:block">
              <img src={`/icons/modules/${s.art}.svg`} alt="" aria-hidden className="h-32 w-32" />
            </div>
          </div>
        </div>
      </section>

      <section className="px-5 py-20 lg:py-24">
        <div className="mx-auto grid max-w-6xl gap-x-12 gap-y-10 md:grid-cols-2">
          {s.benefits.map(([title, text]) => (
            <div key={title} className="flex gap-4">
              <Check className="mt-1 h-6 w-6 shrink-0 text-cash" aria-hidden />
              <div>
                <h2 className="font-display text-2xl font-bold tracking-tight text-ink">{title}</h2>
                <p className="mt-2 text-lg leading-relaxed text-gray-600">{text}</p>
              </div>
            </div>
          ))}
        </div>
        <p className="mx-auto mt-14 max-w-6xl rounded-3xl bg-sky-50 px-6 py-5 text-lg text-sky-900">
          <span className="font-semibold">Pour qui ?</span> {s.forWho}
        </p>
      </section>

      <section className="border-t border-gray-100 px-5 py-20 lg:py-24">
        <div className="mx-auto max-w-3xl">
          <h2 className="font-display text-3xl font-bold tracking-tight text-sky-900 sm:text-4xl">Vos questions</h2>
          <div className="mt-8 divide-y divide-gray-200 border-y border-gray-200">
            {s.faq.map(([q, a]) => (
              <details key={q} className="group py-5" open>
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

      <section className="bg-sky-50 px-5 py-16">
        <div className="mx-auto max-w-6xl">
          <h2 className="font-display text-2xl font-bold text-sky-900">WURE fait aussi</h2>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {others.map((o) => (
              <li key={o.slug}>
                <Link href={`/solutions/${o.slug}`} className="flex items-center gap-3 rounded-2xl bg-white p-4 font-semibold text-ink ring-1 ring-sky-100 hover:ring-sky-300">
                  <img src={`/icons/modules/${o.art}.svg`} alt="" aria-hidden className="h-9 w-9 shrink-0" />
                  {o.metaTitle.split(/[:,]/)[0].trim()}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="bg-wax px-5 py-16">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 md:flex-row md:items-center">
          <p className="max-w-xl font-display text-3xl font-bold leading-tight text-ink sm:text-4xl">Votre business bien organisé, dès aujourd&apos;hui.</p>
          <Link href="/login?tab=register" className="shrink-0 rounded-2xl bg-sky-900 px-7 py-4 font-semibold text-white hover:bg-sky-800">
            Créer mon compte gratuit
          </Link>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
