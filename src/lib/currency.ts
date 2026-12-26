/**
 * Pays et devises : WURE s'utilise dans toute l'Afrique et au-delà.
 * La devise choisie dans Paramètres › Entreprise sert à afficher tous les montants de l'espace.
 * (Les abonnements WURE eux-mêmes restent facturés en FCFA : voir formatFcfa.)
 */

export interface Currency {
  code: string;
  fr: string;
  en: string;
}

export interface Country {
  code: string;
  fr: string;
  en: string;
  currency: string;
  dial: string;
  cities?: string[];
}

export interface CountryGroup {
  fr: string;
  en: string;
  countries: Country[];
}

export const COUNTRY_GROUPS: CountryGroup[] = [
  {
    fr: "UEMOA (franc CFA BCEAO)",
    en: "WAEMU (West African CFA franc)",
    countries: [
      { code: "SN", fr: "Sénégal", en: "Senegal", currency: "XOF", dial: "221", cities: ["Dakar", "Thiès", "Touba", "Saint-Louis", "Kaolack", "Ziguinchor", "Mbour", "Rufisque", "Diourbel", "Tambacounda", "Kolda", "Louga", "Fatick", "Kédougou", "Matam", "Sédhiou", "Kaffrine"] },
      { code: "CI", fr: "Côte d'Ivoire", en: "Côte d'Ivoire", currency: "XOF", dial: "225", cities: ["Abidjan", "Bouaké", "Yamoussoukro", "Daloa", "San-Pédro", "Korhogo", "Man"] },
      { code: "ML", fr: "Mali", en: "Mali", currency: "XOF", dial: "223", cities: ["Bamako", "Sikasso", "Ségou", "Kayes", "Mopti", "Koutiala"] },
      { code: "BF", fr: "Burkina Faso", en: "Burkina Faso", currency: "XOF", dial: "226", cities: ["Ouagadougou", "Bobo-Dioulasso", "Koudougou", "Banfora"] },
      { code: "BJ", fr: "Bénin", en: "Benin", currency: "XOF", dial: "229", cities: ["Cotonou", "Porto-Novo", "Parakou", "Abomey-Calavi", "Bohicon"] },
      { code: "TG", fr: "Togo", en: "Togo", currency: "XOF", dial: "228", cities: ["Lomé", "Sokodé", "Kara", "Kpalimé", "Atakpamé"] },
      { code: "NE", fr: "Niger", en: "Niger", currency: "XOF", dial: "227", cities: ["Niamey", "Zinder", "Maradi", "Agadez", "Tahoua"] },
      { code: "GW", fr: "Guinée-Bissau", en: "Guinea-Bissau", currency: "XOF", dial: "245", cities: ["Bissau", "Bafatá", "Gabú"] },
    ],
  },
  {
    fr: "Afrique de l'Ouest (autres monnaies)",
    en: "West Africa (other currencies)",
    countries: [
      { code: "GN", fr: "Guinée", en: "Guinea", currency: "GNF", dial: "224", cities: ["Conakry", "Kankan", "Labé", "Nzérékoré", "Kindia"] },
      { code: "GM", fr: "Gambie", en: "The Gambia", currency: "GMD", dial: "220", cities: ["Banjul", "Serekunda", "Brikama", "Bakau"] },
      { code: "MR", fr: "Mauritanie", en: "Mauritania", currency: "MRU", dial: "222", cities: ["Nouakchott", "Nouadhibou", "Rosso", "Kaédi"] },
      { code: "CV", fr: "Cap-Vert", en: "Cape Verde", currency: "CVE", dial: "238", cities: ["Praia", "Mindelo"] },
      { code: "NG", fr: "Nigeria", en: "Nigeria", currency: "NGN", dial: "234", cities: ["Lagos", "Abuja", "Kano", "Ibadan", "Port Harcourt"] },
      { code: "GH", fr: "Ghana", en: "Ghana", currency: "GHS", dial: "233", cities: ["Accra", "Kumasi", "Tamale", "Takoradi"] },
      { code: "SL", fr: "Sierra Leone", en: "Sierra Leone", currency: "SLE", dial: "232", cities: ["Freetown", "Bo", "Kenema"] },
      { code: "LR", fr: "Liberia", en: "Liberia", currency: "LRD", dial: "231", cities: ["Monrovia", "Gbarnga"] },
    ],
  },
  {
    fr: "CEMAC (franc CFA BEAC)",
    en: "CEMAC (Central African CFA franc)",
    countries: [
      { code: "CM", fr: "Cameroun", en: "Cameroon", currency: "XAF", dial: "237", cities: ["Douala", "Yaoundé", "Bafoussam", "Garoua", "Bamenda"] },
      { code: "GA", fr: "Gabon", en: "Gabon", currency: "XAF", dial: "241", cities: ["Libreville", "Port-Gentil", "Franceville"] },
      { code: "CG", fr: "Congo", en: "Republic of the Congo", currency: "XAF", dial: "242", cities: ["Brazzaville", "Pointe-Noire"] },
      { code: "TD", fr: "Tchad", en: "Chad", currency: "XAF", dial: "235", cities: ["N'Djamena", "Moundou", "Abéché"] },
      { code: "CF", fr: "Centrafrique", en: "Central African Republic", currency: "XAF", dial: "236", cities: ["Bangui"] },
      { code: "GQ", fr: "Guinée équatoriale", en: "Equatorial Guinea", currency: "XAF", dial: "240", cities: ["Malabo", "Bata"] },
    ],
  },
  {
    fr: "Reste de l'Afrique",
    en: "Rest of Africa",
    countries: [
      { code: "CD", fr: "RD Congo", en: "DR Congo", currency: "CDF", dial: "243", cities: ["Kinshasa", "Lubumbashi", "Goma", "Mbuji-Mayi"] },
      { code: "MA", fr: "Maroc", en: "Morocco", currency: "MAD", dial: "212", cities: ["Casablanca", "Rabat", "Marrakech", "Tanger", "Fès"] },
      { code: "DZ", fr: "Algérie", en: "Algeria", currency: "DZD", dial: "213", cities: ["Alger", "Oran", "Constantine"] },
      { code: "TN", fr: "Tunisie", en: "Tunisia", currency: "TND", dial: "216", cities: ["Tunis", "Sfax", "Sousse"] },
      { code: "EG", fr: "Égypte", en: "Egypt", currency: "EGP", dial: "20", cities: ["Le Caire", "Alexandrie"] },
      { code: "RW", fr: "Rwanda", en: "Rwanda", currency: "RWF", dial: "250", cities: ["Kigali"] },
      { code: "BI", fr: "Burundi", en: "Burundi", currency: "BIF", dial: "257", cities: ["Bujumbura", "Gitega"] },
      { code: "KE", fr: "Kenya", en: "Kenya", currency: "KES", dial: "254", cities: ["Nairobi", "Mombasa", "Kisumu"] },
      { code: "UG", fr: "Ouganda", en: "Uganda", currency: "UGX", dial: "256", cities: ["Kampala"] },
      { code: "TZ", fr: "Tanzanie", en: "Tanzania", currency: "TZS", dial: "255", cities: ["Dar es Salaam", "Dodoma", "Arusha"] },
      { code: "ET", fr: "Éthiopie", en: "Ethiopia", currency: "ETB", dial: "251", cities: ["Addis-Abeba"] },
      { code: "DJ", fr: "Djibouti", en: "Djibouti", currency: "DJF", dial: "253", cities: ["Djibouti"] },
      { code: "KM", fr: "Comores", en: "Comoros", currency: "KMF", dial: "269", cities: ["Moroni"] },
      { code: "MG", fr: "Madagascar", en: "Madagascar", currency: "MGA", dial: "261", cities: ["Antananarivo", "Toamasina"] },
      { code: "MU", fr: "Maurice", en: "Mauritius", currency: "MUR", dial: "230", cities: ["Port-Louis"] },
      { code: "ZA", fr: "Afrique du Sud", en: "South Africa", currency: "ZAR", dial: "27", cities: ["Johannesburg", "Le Cap", "Durban", "Pretoria"] },
    ],
  },
  {
    fr: "Europe et Amérique",
    en: "Europe and Americas",
    countries: [
      { code: "FR", fr: "France", en: "France", currency: "EUR", dial: "33", cities: ["Paris", "Marseille", "Lyon"] },
      { code: "BE", fr: "Belgique", en: "Belgium", currency: "EUR", dial: "32", cities: ["Bruxelles", "Liège", "Anvers"] },
      { code: "ES", fr: "Espagne", en: "Spain", currency: "EUR", dial: "34", cities: ["Madrid", "Barcelone"] },
      { code: "IT", fr: "Italie", en: "Italy", currency: "EUR", dial: "39", cities: ["Rome", "Milan"] },
      { code: "CH", fr: "Suisse", en: "Switzerland", currency: "CHF", dial: "41", cities: ["Genève", "Zurich", "Lausanne"] },
      { code: "GB", fr: "Royaume-Uni", en: "United Kingdom", currency: "GBP", dial: "44", cities: ["Londres", "Manchester"] },
      { code: "US", fr: "États-Unis", en: "United States", currency: "USD", dial: "1", cities: ["New York", "Washington", "Atlanta"] },
      { code: "CA", fr: "Canada", en: "Canada", currency: "CAD", dial: "1", cities: ["Montréal", "Toronto", "Québec", "Ottawa"] },
    ],
  },
];

export const COUNTRIES_ALL: Country[] = COUNTRY_GROUPS.flatMap((g) => g.countries);

export function countryByCode(code: string | null | undefined): Country | undefined {
  return COUNTRIES_ALL.find((c) => c.code === code);
}

export const CURRENCIES: Currency[] = [
  { code: "XOF", fr: "Franc CFA BCEAO (XOF), UEMOA", en: "West African CFA franc (XOF)" },
  { code: "XAF", fr: "Franc CFA BEAC (XAF), CEMAC", en: "Central African CFA franc (XAF)" },
  { code: "GNF", fr: "Franc guinéen (GNF)", en: "Guinean franc (GNF)" },
  { code: "GMD", fr: "Dalasi gambien (GMD)", en: "Gambian dalasi (GMD)" },
  { code: "MRU", fr: "Ouguiya mauritanien (MRU)", en: "Mauritanian ouguiya (MRU)" },
  { code: "CVE", fr: "Escudo cap-verdien (CVE)", en: "Cape Verdean escudo (CVE)" },
  { code: "NGN", fr: "Naira nigérian (NGN)", en: "Nigerian naira (NGN)" },
  { code: "GHS", fr: "Cedi ghanéen (GHS)", en: "Ghanaian cedi (GHS)" },
  { code: "SLE", fr: "Leone sierra-léonais (SLE)", en: "Sierra Leonean leone (SLE)" },
  { code: "LRD", fr: "Dollar libérien (LRD)", en: "Liberian dollar (LRD)" },
  { code: "CDF", fr: "Franc congolais (CDF)", en: "Congolese franc (CDF)" },
  { code: "MAD", fr: "Dirham marocain (MAD)", en: "Moroccan dirham (MAD)" },
  { code: "DZD", fr: "Dinar algérien (DZD)", en: "Algerian dinar (DZD)" },
  { code: "TND", fr: "Dinar tunisien (TND)", en: "Tunisian dinar (TND)" },
  { code: "EGP", fr: "Livre égyptienne (EGP)", en: "Egyptian pound (EGP)" },
  { code: "RWF", fr: "Franc rwandais (RWF)", en: "Rwandan franc (RWF)" },
  { code: "BIF", fr: "Franc burundais (BIF)", en: "Burundian franc (BIF)" },
  { code: "KES", fr: "Shilling kényan (KES)", en: "Kenyan shilling (KES)" },
  { code: "UGX", fr: "Shilling ougandais (UGX)", en: "Ugandan shilling (UGX)" },
  { code: "TZS", fr: "Shilling tanzanien (TZS)", en: "Tanzanian shilling (TZS)" },
  { code: "ETB", fr: "Birr éthiopien (ETB)", en: "Ethiopian birr (ETB)" },
  { code: "DJF", fr: "Franc djiboutien (DJF)", en: "Djiboutian franc (DJF)" },
  { code: "KMF", fr: "Franc comorien (KMF)", en: "Comorian franc (KMF)" },
  { code: "MGA", fr: "Ariary malgache (MGA)", en: "Malagasy ariary (MGA)" },
  { code: "MUR", fr: "Roupie mauricienne (MUR)", en: "Mauritian rupee (MUR)" },
  { code: "ZAR", fr: "Rand sud-africain (ZAR)", en: "South African rand (ZAR)" },
  { code: "EUR", fr: "Euro (EUR)", en: "Euro (EUR)" },
  { code: "USD", fr: "Dollar américain (USD)", en: "US dollar (USD)" },
  { code: "GBP", fr: "Livre sterling (GBP)", en: "Pound sterling (GBP)" },
  { code: "CAD", fr: "Dollar canadien (CAD)", en: "Canadian dollar (CAD)" },
  { code: "CHF", fr: "Franc suisse (CHF)", en: "Swiss franc (CHF)" },
  { code: "CNY", fr: "Yuan chinois (CNY)", en: "Chinese yuan (CNY)" },
  { code: "AED", fr: "Dirham des Émirats (AED)", en: "UAE dirham (AED)" },
];

export function isCurrency(code: string | null | undefined): code is string {
  return !!code && CURRENCIES.some((c) => c.code === code);
}

// ── Devise et langue actives (réglées au chargement de l'espace) ──
let activeCurrency = "XOF";
let activeLocale = "fr";

export function setActiveCurrency(code: string | null | undefined) {
  activeCurrency = isCurrency(code) ? code : "XOF";
}
export function getActiveCurrency() {
  return activeCurrency;
}
export function setActiveLocale(lang: string) {
  // Anglais : format anglais ; autres langues : format français (garde « F CFA »).
  activeLocale = lang === "en" ? "en" : "fr";
}

const cache = new Map<string, Intl.NumberFormat>();
function formatter(currency: string, decimals: boolean) {
  const key = `${activeLocale}|${currency}|${decimals}`;
  let f = cache.get(key);
  if (!f) {
    const locale = activeLocale === "en" ? "en-GB" : "fr-FR";
    f = decimals
      ? new Intl.NumberFormat(locale, { style: "currency", currency })
      : new Intl.NumberFormat(locale, { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 0 });
    cache.set(key, f);
  }
  return f;
}

/** Montant dans la devise de l'espace : sans centimes pour un nombre rond, sinon selon la devise. */
export function formatMoney(amount: number, currency = activeCurrency) {
  const n = Number.isFinite(amount) ? amount : 0;
  return formatter(currency, !Number.isInteger(n)).format(n).replace(/ /g, " ");
}

/** Symbole court de la devise (« F CFA », « GNF », « € »…), pour les étiquettes de champs. */
export function currencySymbol(currency = activeCurrency) {
  const part = formatter(currency, false).formatToParts(0).find((p) => p.type === "currency");
  return part?.value ?? currency;
}
