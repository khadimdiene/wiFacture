import Link from "next/link";
import { Mail, Phone, MessageCircle } from "lucide-react";
import { Wordmark } from "@/components/ui/Logo";
import { whatsappLink } from "@/lib/plans";
import { LEGAL_ENTITY, PLATFORM_NAME } from "@/lib/site";
import { SOLUTIONS, TAGLINE } from "@/lib/seo";

/** Pied de page du site public (accueil, pages solutions). */
export function SiteFooter() {
  return (
    <footer className="bg-sky-950 px-5 pb-10 pt-14 text-sky-200">
      <div className="mx-auto grid max-w-6xl gap-10 md:grid-cols-[1.3fr_1fr_1fr_1fr]">
        <div>
          <Wordmark className="h-10 text-white" />
          <p className="mt-4 max-w-xs text-sm leading-relaxed">
            {TAGLINE}. Facturation, caisse et gestion de stock pour les commerçants et les PME d&apos;Afrique de l&apos;Ouest.
          </p>
        </div>
        <div>
          <p className="font-semibold text-white">Solutions</p>
          <ul className="mt-3 space-y-2 text-sm">
            {SOLUTIONS.map((s) => (
              <li key={s.slug}>
                <Link href={`/solutions/${s.slug}`} className="hover:text-white">
                  {s.metaTitle.split(/[:,]/)[0].trim()}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="font-semibold text-white">Produit</p>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link href="/#fonctions" className="hover:text-white">Fonctions</Link></li>
            <li><Link href="/#tarifs" className="hover:text-white">Tarifs</Link></li>
            <li><Link href="/#questions" className="hover:text-white">Questions</Link></li>
            <li><Link href="/login" className="hover:text-white">Se connecter</Link></li>
          </ul>
        </div>
        <div>
          <p className="font-semibold text-white">Contact</p>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <a href={whatsappLink(`Bonjour, je voudrais en savoir plus sur ${PLATFORM_NAME}.`)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 hover:text-white">
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </a>
            </li>
            <li className="inline-flex items-center gap-2"><Phone className="h-4 w-4" /> {LEGAL_ENTITY.phone}</li>
            <li>
              <a href={`mailto:${LEGAL_ENTITY.email}`} className="inline-flex items-center gap-2 hover:text-white">
                <Mail className="h-4 w-4" /> {LEGAL_ENTITY.email}
              </a>
            </li>
          </ul>
        </div>
      </div>
      <div className="mx-auto mt-12 flex max-w-6xl flex-col gap-2 border-t border-sky-900 pt-6 text-xs text-sky-300 sm:flex-row sm:justify-between">
        <p className="flex flex-wrap gap-x-4 gap-y-1">
          <span>© {new Date().getFullYear()} {PLATFORM_NAME}</span>
          <Link href="/legal/conditions" className="hover:text-white">Conditions d&apos;utilisation</Link>
          <Link href="/legal/confidentialite" className="hover:text-white">Confidentialité</Link>
          <Link href="/legal/mentions-legales" className="hover:text-white">Mentions légales</Link>
        </p>
        <p>
          Développé par{" "}
          <a href="https://bambatechnologies.com" target="_blank" rel="noreferrer" className="underline hover:text-white">
            bambatechnologies.com
          </a>
        </p>
      </div>
    </footer>
  );
}
