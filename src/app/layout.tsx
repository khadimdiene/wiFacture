import type { Metadata, Viewport } from "next";
import { Figtree, Montserrat } from "next/font/google";
import "./globals.css";
import { PwaRegister } from "@/components/pwa/InstallApp";
import { Analytics } from "@/components/analytics/Analytics";
import { PullToRefresh } from "@/components/layout/PullToRefresh";
import { THEME_BOOT_SCRIPT } from "@/lib/theme-boot";
import { LEGAL_ENTITY, PLATFORM_NAME, SITE_URL } from "@/lib/site";
import { KEYWORDS, SUMMARY } from "@/lib/seo";

// Une seule famille, géométrique et très lisible sur téléphone, proche du logotype WURE.
const body = Figtree({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

// Titres : Montserrat, la police de la planche de marque WURE.
const brand = Montserrat({
  subsets: ["latin"],
  variable: "--font-brand",
  display: "swap",
});

const TITLE = `${PLATFORM_NAME} : logiciel de facturation, caisse et gestion de stock`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: TITLE, template: `%s · ${PLATFORM_NAME}` },
  description: SUMMARY,
  applicationName: PLATFORM_NAME,
  keywords: KEYWORDS,
  authors: [{ name: LEGAL_ENTITY.name, url: "https://bambatechnologies.com" }],
  creator: LEGAL_ENTITY.name,
  publisher: PLATFORM_NAME,
  category: "business",
  alternates: { canonical: "/" },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  openGraph: {
    type: "website",
    locale: "fr_FR",
    siteName: PLATFORM_NAME,
    title: TITLE,
    description: SUMMARY,
    url: "/",
  },
  twitter: { card: "summary_large_image", title: TITLE, description: SUMMARY },
  appleWebApp: { capable: true, title: PLATFORM_NAME, statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/brand/wure-symbole.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-icon.png", sizes: "180x180" }],
  },
  formatDetection: { telephone: false },
  // Codes de validation Google Search Console et Bing (facultatifs, renseignés dans Vercel).
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION } : undefined,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#6a00e0",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" className={`${body.variable} ${brand.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Mode sombre choisi : appliqué avant l'affichage (pas de flash blanc). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col font-sans text-ink">
        {children}
        <PwaRegister />
        <Analytics />
        <PullToRefresh />
      </body>
    </html>
  );
}
