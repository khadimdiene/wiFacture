import type { Metadata } from "next";
import { Shell } from "@/components/layout/Shell";

// Espace connecté : jamais dans les résultats de recherche.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Shell>
      {children}
    </Shell>
  );
}
