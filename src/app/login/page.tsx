"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, Clock, Eye, EyeOff, Headset, LogOut, MailCheck, Building2, Store, UserRound } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { ROLE_LABELS, TRIAL_DAYS, whatsappLink } from "@/lib/plans";
import { Turnstile, TURNSTILE_SITE_KEY } from "@/components/auth/Turnstile";
import { isDisposableEmail, isValidPhone } from "@/lib/auth-guards";
import { Wordmark } from "@/components/ui/Logo";

type Mode = "login" | "register" | "forgot" | "magic";

interface InviteInfo {
  organization: string;
  role: string;
  store: string | null;
  email: string;
}
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function translateAuthError(message: string) {
  if (message.includes("Invalid login credentials")) return "Email ou mot de passe incorrect.";
  if (message.includes("Email not confirmed")) return "Confirmez d'abord votre email : ouvrez le lien reçu dans votre boîte mail.";
  if (message.includes("User already registered")) return "Un compte existe déjà avec cet email. Connectez-vous.";
  if (message.includes("Password should be")) return "Le mot de passe doit contenir au moins 8 caractères, avec des lettres et des chiffres.";
  if (message.toLowerCase().includes("captcha")) return "La vérification anti-robot a échoué. Patientez une seconde puis réessayez.";
  if (/email address .* is invalid/i.test(message)) return "Adresse email invalide.";
  if (message.toLowerCase().includes("weak") || message.toLowerCase().includes("pwned")) return "Ce mot de passe est trop courant. Choisissez-en un autre.";
  if (message.toLowerCase().includes("rate limit")) return "Trop de tentatives. Patientez quelques minutes puis réessayez.";
  return message;
}

function AuthContent() {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<Mode>("login");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<null | "confirm" | "reset" | "magic">(null);
  // Connexion Google affichée seulement quand elle est activée dans Supabase.
  const [googleOn, setGoogleOn] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  const [fullName, setFullName] = useState("");
  const [company, setCompany] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const [resendIn, setResendIn] = useState(0);

  // Retour après une déconnexion : /login?fin=deconnexion (bouton) ou /login?fin=expiree (session terminée).
  const ended = params.get("fin");

  // Lien d'invitation : /login?invite=<jeton>
  const rawInvite = params.get("invite") ?? "";
  const inviteToken = UUID_RE.test(rawInvite) ? rawInvite : null;
  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [inviteState, setInviteState] = useState<"none" | "loading" | "ok" | "invalid">(
    !rawInvite ? "none" : inviteToken ? "loading" : "invalid",
  );
  const [sessionEmail, setSessionEmail] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const resendConfirmation = async () => {
    setError("");
    const { error: err } = await supabase.auth.resend({
      type: "signup",
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/menu` },
    });
    if (err) setError(translateAuthError(err.message));
    else setResendIn(60);
  };

  useEffect(() => {
    if (params.get("tab") === "register" || rawInvite) setMode("register");
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) return;
      // Déjà connecté avec un lien d'invitation : on propose de rejoindre l'entreprise.
      if (rawInvite) setSessionEmail(data.session.user.email ?? "");
      else router.replace("/menu");
    });
  }, [params, router, rawInvite]);

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return;
    fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
      .then((r) => (r.ok ? r.json() : null))
      .then((cfg) => setGoogleOn(Boolean(cfg?.external?.google)))
      .catch(() => {});
  }, []);

  /** Google : retour sur l'invitation (pour « Rejoindre ») ou sur le tableau de bord. */
  const signInWithGoogle = async () => {
    setError("");
    setGoogleBusy(true);
    const back = inviteToken ? `${window.location.origin}/login?invite=${inviteToken}` : `${window.location.origin}/menu`;
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: back, queryParams: { prompt: "select_account" } },
    });
    if (err) {
      setGoogleBusy(false);
      setError(translateAuthError(err.message));
    }
  };

  useEffect(() => {
    if (!inviteToken) return;
    supabase.rpc("invite_info", { p_token: inviteToken }).then(({ data, error: err }) => {
      if (err || !data) {
        setInviteState("invalid");
        return;
      }
      const info = data as InviteInfo;
      setInvite(info);
      setInviteState("ok");
      setEmail((e) => e || info.email);
    });
  }, [inviteToken]);

  /** Rejoint l'entreprise qui invite avec le compte connecté. */
  const acceptInvite = async () => {
    if (!inviteToken) return;
    setJoining(true);
    setError("");
    const { error: err } = await supabase.rpc("accept_invite", { p_token: inviteToken });
    setJoining(false);
    if (err && !err.message.includes("déjà partie")) {
      setError(err.message);
      return false;
    }
    router.replace("/menu");
    return true;
  };

  const useAnotherAccount = async () => {
    await supabase.auth.signOut();
    setSessionEmail(null);
    setMode("register");
  };

  const switchMode = (m: Mode) => {
    setMode(m);
    setError("");
    setSent(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (TURNSTILE_SITE_KEY && !captcha) {
      setError("Patientez une seconde : la vérification anti-robot est en cours.");
      return;
    }
    setLoading(true);
    const captchaToken = captcha ?? undefined;
    try {
      if (mode === "register") {
        if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password))
          throw new Error("Le mot de passe doit contenir au moins 8 caractères, avec des lettres et des chiffres.");
        if (!isValidPhone(phone)) throw new Error("Indiquez votre numéro WhatsApp (9 chiffres minimum).");
        if (isDisposableEmail(email)) throw new Error("Les adresses email temporaires ne sont pas acceptées. Utilisez votre email habituel.");
        const { data, error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data:
              invite && inviteToken
                ? { full_name: fullName.trim(), phone: phone.trim(), invite_token: inviteToken }
                : { full_name: fullName.trim(), company_name: company.trim(), phone: phone.trim() },
            emailRedirectTo: `${window.location.origin}/menu`,
            captchaToken,
          },
        });
        if (err) throw err;
        if (data.session) router.replace("/menu");
        else {
          setSent("confirm");
          setResendIn(60);
        }
      } else if (mode === "login") {
        const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password, options: { captchaToken } });
        if (err) throw err;
        if (invite && inviteToken) await acceptInvite();
        else router.replace("/menu");
      } else if (mode === "magic") {
        // Lien de connexion sans mot de passe (comptes existants uniquement).
        const { error: err } = await supabase.auth.signInWithOtp({
          email: email.trim(),
          options: {
            shouldCreateUser: false,
            emailRedirectTo: inviteToken ? `${window.location.origin}/login?invite=${inviteToken}` : `${window.location.origin}/menu`,
            captchaToken,
          },
        });
        if (err && !/signups not allowed|user not found/i.test(err.message)) throw err;
        setSent("magic");
      } else {
        const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/reset-password`,
          captchaToken,
        });
        if (err) throw err;
        setSent("reset");
      }
    } catch (err) {
      setError(translateAuthError(err instanceof Error ? err.message : String(err)));
    } finally {
      setLoading(false);
      // Un jeton anti-robot ne sert qu'une fois : on en redemande un.
      if (TURNSTILE_SITE_KEY) {
        setCaptcha(null);
        setCaptchaKey((k) => k + 1);
      }
    }
  };

  const input =
    "h-12 w-full rounded-xl border border-gray-300 bg-white px-3.5 text-base text-ink placeholder:text-gray-400 focus:border-sky-600 focus:outline-none focus:ring-2 focus:ring-sky-100";

  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-[1fr_1.1fr]">
      {/* Photo (ordinateur) */}
      <div className="relative hidden lg:block">
        <Image src="/images/marche-ziguinchor.jpg" alt="Marché de Ziguinchor" fill sizes="50vw" className="object-cover" preload />
        <div className="absolute inset-0 bg-gradient-to-t from-sky-950/90 via-sky-950/30 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-12 text-white">
          <p className="max-w-md font-display text-3xl font-bold leading-tight">La caisse, le stock et les factures de votre commerce, sur votre téléphone.</p>
          <p className="mt-3 text-sky-200">{TRIAL_DAYS} jours d'essai du forfait Entreprise, puis gratuit tant que vous voulez.</p>
        </div>
      </div>

      <div className="flex flex-col px-5 py-6 sm:px-10">
        <Link href="/" className="inline-flex w-fit items-center gap-2 text-sm font-medium text-gray-500 hover:text-ink">
          <ArrowLeft className="h-4 w-4" /> Retour au site
        </Link>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-8">
          <div className="mb-8">
            <Wordmark className="h-11 text-ink" />
          </div>

          {ended && !sent && !inviteToken && (
            <p
              role="status"
              className={`mb-6 flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm ${
                ended === "expiree" ? "bg-wax-light text-amber-900" : "bg-sky-50 text-sky-900"
              }`}
            >
              {ended === "expiree" ? <Clock className="mt-0.5 h-4 w-4 shrink-0" /> : <LogOut className="mt-0.5 h-4 w-4 shrink-0" />}
              {ended === "expiree"
                ? "Votre session a expiré. Reconnectez-vous pour reprendre là où vous en étiez."
                : "Vous êtes déconnecté. À bientôt sur WURE !"}
            </p>
          )}
          {inviteState === "ok" && invite && !sent && (
            <div className="mb-6 rounded-2xl border border-sky-200 bg-sky-50 p-4">
              <p className="text-xs font-medium text-sky-800">Vous êtes invité à rejoindre</p>
              <p className="mt-1 flex items-center gap-2 font-display text-xl font-bold text-ink">
                <Building2 className="h-5 w-5 shrink-0 text-sky-700" />
                <span className="min-w-0 break-words">{invite.organization}</span>
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold text-ink">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1">
                  <UserRound className="h-3.5 w-3.5 text-sky-700" /> {ROLE_LABELS[invite.role] ?? invite.role}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1">
                  <Store className="h-3.5 w-3.5 text-sky-700" /> {invite.store ?? "Toutes les boutiques"}
                </span>
              </div>
            </div>
          )}
          {inviteState === "invalid" && !sent && (
            <p className="mb-6 rounded-2xl bg-wax-light px-4 py-3 text-sm text-amber-900">
              Ce lien d&apos;invitation n&apos;est plus valable (déjà utilisé ou annulé). Demandez un nouveau lien à la personne qui vous a invité.
            </p>
          )}

          {sessionEmail !== null && inviteState === "ok" && invite ? (
            <div className="space-y-3">
              <p className="text-sm text-gray-600">
                Vous êtes connecté avec <span className="font-semibold text-ink">{sessionEmail}</span>.
              </p>
              {error && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</p>}
              <button
                onClick={acceptInvite}
                disabled={joining}
                className="h-12 w-full rounded-xl bg-sky-600 text-base font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
              >
                {joining ? "Patientez…" : `Rejoindre ${invite.organization}`}
              </button>
              <button onClick={useAnotherAccount} className="h-12 w-full rounded-xl border border-gray-200 text-sm font-semibold text-ink">
                Utiliser un autre compte
              </button>
            </div>
          ) : sent ? (
            <div className="rounded-2xl bg-sky-50 p-6 text-center">
              <MailCheck className="mx-auto h-10 w-10 text-sky-600" />
              <p className="mt-3 font-display text-lg font-bold text-ink">Vérifiez votre boîte mail</p>
              <p className="mt-2 text-sm text-gray-600">
                {sent === "confirm"
                  ? `Nous avons envoyé un lien de confirmation à ${email}. Ouvrez-le pour activer votre compte (pensez à regarder dans les spams).`
                  : sent === "magic"
                    ? `Si un compte existe pour ${email}, vous allez recevoir un lien : ouvrez-le sur cet appareil pour être connecté, sans mot de passe.`
                    : `Si un compte existe pour ${email}, vous allez recevoir un lien pour choisir un nouveau mot de passe.`}
              </p>
              {sent === "confirm" && (
                <button
                  onClick={resendConfirmation}
                  disabled={resendIn > 0}
                  className="mt-5 w-full rounded-xl border border-sky-200 bg-white py-3 text-sm font-semibold text-sky-700 disabled:text-gray-400"
                >
                  {resendIn > 0 ? `Renvoyer l'email dans ${resendIn} s` : "Renvoyer l'email de confirmation"}
                </button>
              )}
              {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
              <button onClick={() => switchMode("login")} className="mt-4 block w-full text-sm font-semibold text-sky-700 underline">
                Revenir à la connexion
              </button>
            </div>
          ) : (
            <>
              <h1 className="font-display text-3xl font-bold text-ink">
{mode === "login" ? "Connexion" : mode === "register" ? "Créer votre compte" : mode === "magic" ? "Connexion par email" : "Mot de passe oublié"}
              </h1>
              <p className="mt-1.5 text-sm text-gray-500">
                {mode === "login"
                  ? "Heureux de vous revoir."
                  : mode === "register"
                    ? invite
                      ? `Votre compte sera rattaché à ${invite.organization}.`
                      : `Gratuit, sans carte bancaire. ${TRIAL_DAYS} jours d'essai de toutes les fonctions.`
                    : mode === "magic"
                      ? "Recevez un lien de connexion par email, sans mot de passe."
                      : "Indiquez votre email : vous recevrez un lien pour en choisir un nouveau."}
              </p>

              {googleOn && (mode === "login" || mode === "register") && (
                <>
                  <button
                    type="button"
                    onClick={signInWithGoogle}
                    disabled={googleBusy}
                    className="mt-7 flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-gray-300 bg-white text-base font-semibold text-ink hover:bg-gray-50 disabled:opacity-60"
                  >
                    <GoogleIcon />
                    {googleBusy ? "Ouverture de Google…" : "Continuer avec Google"}
                  </button>
                  <p className="mt-5 flex items-center gap-3 text-xs text-gray-400">
                    <span className="h-px flex-1 bg-gray-200" /> ou avec votre email <span className="h-px flex-1 bg-gray-200" />
                  </p>
                </>
              )}

              <form onSubmit={submit} className="mt-7 space-y-4">
                {error && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</p>}

                {mode === "register" && (
                  <>
                    <label className="block space-y-1.5">
                      <span className="text-sm font-medium text-gray-700">Votre nom</span>
                      <input className={input} required autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Aminata Fall" />
                    </label>
                    {!invite && (
                      <label className="block space-y-1.5">
                        <span className="text-sm font-medium text-gray-700">Nom de votre commerce</span>
                        <input className={input} required autoComplete="organization" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Quincaillerie Fall & Fils" />
                      </label>
                    )}
                    <label className="block space-y-1.5">
                      <span className="text-sm font-medium text-gray-700">Téléphone WhatsApp</span>
                      <input className={input} type="tel" required autoComplete="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+221 77 000 00 00" />
                    </label>
                  </>
                )}

                <label className="block space-y-1.5">
                  <span className="text-sm font-medium text-gray-700">Email</span>
                  <input className={input} type="email" required autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="vous@exemple.com" />
                </label>

                {(mode === "login" || mode === "register") && (
                  <label className="block space-y-1.5">
                    <span className="flex items-center justify-between text-sm font-medium text-gray-700">
                      Mot de passe
                      {mode === "login" && (
                        <button type="button" onClick={() => switchMode("forgot")} className="text-sm font-medium text-sky-700">
                          Oublié ?
                        </button>
                      )}
                    </span>
                    <span className="relative block">
                      <input
                        className={`${input} pr-11`}
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={mode === "register" ? 8 : 6}
                        autoComplete={mode === "login" ? "current-password" : "new-password"}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={mode === "register" ? "8 caractères, lettres et chiffres" : ""}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-gray-400"
                        aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                      >
                        {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                      </button>
                    </span>
                  </label>
                )}

                <Turnstile key={`${mode}-${captchaKey}`} onToken={setCaptcha} />

                <button type="submit" disabled={loading} className="h-12 w-full rounded-xl bg-sky-600 text-base font-semibold text-white hover:bg-sky-700 disabled:opacity-60">
                  {loading
                    ? "Patientez…"
                    : mode === "login"
                      ? invite ? `Se connecter et rejoindre` : "Se connecter"
                      : mode === "register"
                        ? invite ? `Rejoindre ${invite.organization}` : "Créer mon compte"
                        : mode === "magic"
                          ? "Recevoir le lien de connexion"
                          : "Recevoir le lien"}
                </button>
                {mode === "login" && (
                  <button type="button" onClick={() => switchMode("magic")} className="h-11 w-full rounded-xl text-sm font-semibold text-sky-700 hover:bg-sky-50">
                    Se connecter sans mot de passe (lien par email)
                  </button>
                )}
              </form>

              <p className="mt-6 text-center text-sm text-gray-600">
                {mode === "magic" || mode === "forgot" ? (
                  <button onClick={() => switchMode("login")} className="font-semibold text-sky-700">Revenir à la connexion</button>
                ) : mode === "login" ? (
                  <>Pas encore de compte ? <button onClick={() => switchMode("register")} className="font-semibold text-sky-700">Créer un compte</button></>
                ) : (
                  <>
                    {invite ? "Vous avez déjà un compte WURE ?" : "Déjà inscrit ?"}{" "}
                    <button onClick={() => switchMode("login")} className="font-semibold text-sky-700">
                      {invite ? "Connectez-vous pour rejoindre" : "Se connecter"}
                    </button>
                  </>
                )}
              </p>
            </>
          )}

          <a
            href={whatsappLink("Bonjour, j'ai besoin d'aide pour me connecter à WURE.")}
            target="_blank"
            rel="noreferrer"
            className="mt-8 flex items-center justify-center gap-2 text-sm font-medium text-gray-500 hover:text-ink"
          >
            <Headset className="h-4 w-4" /> Besoin d'aide ? Écrivez-nous sur WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export default function AuthPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <AuthContent />
    </Suspense>
  );
}
