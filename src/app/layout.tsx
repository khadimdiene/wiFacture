import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import "./globals.css";
import { PwaRegister } from "@/components/pwa/InstallApp";
import { THEME_BOOT_SCRIPT } from "@/lib/theme-boot";

// Une seule famille, ronde et très lisible sur téléphone, comme les angles arrondis du logo.
const body = Figtree({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

export const metadata: Metadata = {
  title: "WiFacture — Caisse, stock et factures pour commerçants",
  description:
    "Encaissez, suivez votre stock et envoyez vos factures depuis votre téléphone. En FCFA, avec Wave et Orange Money.",
  applicationName: "WiFacture",
  appleWebApp: { capable: true, title: "WiFacture", statusBarStyle: "default" },
  icons: {
    icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-icon.png", sizes: "180x180" }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#8200cb",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr" className={`${body.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        {/* Mode sombre choisi : appliqué avant l'affichage (pas de flash blanc). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col font-sans text-ink">
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
