"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { supabase } from "@/lib/supabase";

/** Page ouverte depuis l'email « mot de passe oublié » : choix d'un nouveau mot de passe. */
export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState<boolean | null>(null);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // Le lien de l'email ouvre une session de récupération.
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || session) setReady(true);
    });
    supabase.auth.getSession().then(({ data }) => data.session && setReady(true));
    const timer = setTimeout(() => setReady((r) => r ?? false), 2500);
    return () => {
      clearTimeout(timer);
      sub.subscription.unsubscribe();
    };
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) return setError("Le mot de passe doit contenir au moins 6 caractères.");
    if (password !== confirm) return setError("Les deux mots de passe ne sont pas identiques.");
    setLoading(true);
    const { error: err } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (err) return setError(err.message);
    setDone(true);
    setTimeout(() => router.replace("/dashboard"), 1500);
  };

  const input = "h-12 w-full rounded-xl border border-gray-300 px-3.5 text-base focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-100";

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--background)] px-5">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-sm">
        {done ? (
          <div className="text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-cash" />
            <p className="mt-3 font-display text-lg font-bold text-ink">Mot de passe modifié</p>
            <p className="mt-1 text-sm text-gray-500">Ouverture de votre espace…</p>
          </div>
        ) : ready === null ? (
          <p className="py-6 text-center text-sm text-gray-500">Vérification du lien…</p>
        ) : !ready ? (
          <div className="text-center">
            <p className="font-display text-lg font-bold text-ink">Lien invalide ou expiré</p>
            <p className="mt-2 text-sm text-gray-500">Demandez un nouveau lien depuis la page de connexion.</p>
            <Link href="/login" className="mt-5 inline-block font-semibold text-sky-700 underline">Aller à la connexion</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <h1 className="font-display text-2xl font-bold text-ink">Nouveau mot de passe</h1>
            {error && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</p>}
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-gray-700">Nouveau mot de passe</span>
              <input type="password" autoComplete="new-password" className={input} value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium text-gray-700">Confirmez-le</span>
              <input type="password" autoComplete="new-password" className={input} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            </label>
            <button type="submit" disabled={loading} className="h-12 w-full rounded-xl bg-sky-600 font-semibold text-white disabled:opacity-60">
              {loading ? "Enregistrement…" : "Enregistrer le mot de passe"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
