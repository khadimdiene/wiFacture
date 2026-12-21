"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

/** Captures d'écran jointes à une demande (dossier privé : liens temporaires d'une heure). */
export function Attachments({ paths }: { paths?: string[] | null }) {
  const [urls, setUrls] = useState<string[]>([]);

  useEffect(() => {
    if (!paths?.length) return;
    supabase.storage
      .from("support")
      .createSignedUrls(paths, 3600)
      .then(({ data }) => setUrls((data ?? []).map((d) => d.signedUrl).filter(Boolean) as string[]));
  }, [paths]);

  if (!paths?.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {urls.length === 0
        ? paths.map((p) => <span key={p} className="skeleton h-20 w-20 rounded-lg" />)
        : urls.map((u, i) => (
            <a key={u} href={u} target="_blank" rel="noreferrer" className="block h-20 w-20 overflow-hidden rounded-lg border border-gray-200" aria-label={`Ouvrir la capture ${i + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt={`Capture ${i + 1}`} className="h-full w-full object-cover" />
            </a>
          ))}
    </div>
  );
}
