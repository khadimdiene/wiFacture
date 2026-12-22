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
import { LanguageSwitch } from "@/components/ui/LanguageSwitch";
import { translate, useT, type Lang } from "@/lib/i18n";

type Mode = "login" | "register" | "forgot" | "magic";

interface InviteInfo {
  organization: string;
  role: string;
  store: string | null;
  email: string;
}
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function translateAuthError(message: string, lang: Lang) {
  const t = (k: Parameters<typeof translate>[1]) => translate(lang, k);
  // Serveur muet (délai dépassé, 502/503/504) : la bibliothèque renvoie « {} » ou un message vide.
  if (!message || /^\s*\{\s*\}\s*$/.test(message) || /failed to fetch|network|timeout|gateway/i.test(message)) return t("auth.err.server");
  if (/error sending|smtp/i.test(message)) return t("auth.err.mail");
  if (message.includes("Invalid login credentials")) return t("auth.err.credentials");
  if (message.includes("Email not confirmed")) return t("auth.err.notConfirmed");
  if (message.includes("User already registered")) return t("auth.err.exists");
  if (message.includes("Password should be")) return t("auth.err.password");
  if (message.toLowerCase().includes("captcha")) return t("auth.err.captcha");
  if (/email address .* is invalid/i.test(message)) return t("auth.err.email");
  if (message.toLowerCase().includes("weak") || message.toLowerCase().includes("pwned")) return t("auth.err.weak");
  if (message.toLowerCase().includes("rate limit")) return t("auth.err.rate");
  if (/provider is not enabled|unsupported provider|missing oauth secret/i.test(message)) return t("auth.err.provider");
  return message;
}

/** Connexions externes proposées, dans cet ordre, dès qu'elles sont activées dans Supabase. */
type Provider = "google" | "facebook" | "apple" | "azure";
const PROVIDERS: { id: Provider; name: string }[] = [
  { id: "google", name: "Google" },
  { id: "facebook", name: "Facebook" },
  { id: "apple", name: "Apple" },
  { id: "azure", name: "Microsoft" },
];

function AuthContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { t, lang } = useT();
  const authError = (m: string) => translateAuthError(m, lang);
  const [mode, setMode] = useState<Mode>("login");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState<null | "confirm" | "reset" | "magic">(null);
  // Connexions Google, Facebook… affichées seulement quand elles sont activées dans Supabase.
  const [providers, setProviders] = useState<Provider[]>([]);
  const [oauthBusy, setOauthBusy] = useState<Provider | null>(null);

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
    if (err) setError(authError(err.message));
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
      .then((cfg) => setProviders(PROVIDERS.filter((p) => cfg?.external?.[p.id] === true).map((p) => p.id)))
      .catch(() => {});
  }, []);

  /** Google, Facebook… : retour sur l'invitation (pour « Rejoindre ») ou sur le menu. */
  const signInWith = async (provider: Provider) => {
    setError("");
    setOauthBusy(provider);
    const back = inviteToken ? `${window.location.origin}/login?invite=${inviteToken}` : `${window.location.origin}/menu`;
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: back,
        scopes: provider === "azure" ? "email" : undefined,
        queryParams: provider === "google" ? { prompt: "select_account" } : undefined,
      },
    });
    if (err) {
      setOauthBusy(null);
      setError(authError(err.message));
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
      setError(t("auth.err.captchaWait"));
      return;
    }
    setLoading(true);
    const captchaToken = captcha ?? undefined;
    try {
      if (mode === "register") {
        if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password))
          throw new Error(t("auth.err.password"));
        if (!isValidPhone(phone)) throw new Error(t("auth.err.phone"));
        if (isDisposableEmail(email)) throw new Error(t("auth.err.disposable"));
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
      setError(authError(err instanceof Error ? err.message : String(err)));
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
        <Image src="/images/marche-ziguinchor.jpg" alt={t("auth.heroAlt")} fill sizes="50vw" className="object-cover" preload />
        <div className="absolute inset-0 bg-gradient-to-t from-sky-950/90 via-sky-950/30 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-12 text-white">
          <p className="max-w-md font-display text-3xl font-bold leading-tight">{t("auth.heroTitle")}</p>
          <p className="mt-3 text-sky-200">{t("auth.heroText", { n: TRIAL_DAYS })}</p>
        </div>
      </div>

      <div className="flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="inline-flex w-fit items-center gap-2 text-sm font-medium text-gray-500 hover:text-ink">
            <ArrowLeft className="h-4 w-4" /> {t("auth.backToSite")}
          </Link>
          <LanguageSwitch />
        </div>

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
                ? t("auth.expired")
                : t("auth.signedOut")}
            </p>
          )}
          {inviteState === "ok" && invite && !sent && (
            <div className="mb-6 rounded-2xl border border-sky-200 bg-sky-50 p-4">
              <p className="text-xs font-medium text-sky-800">{t("auth.invitedTo")}</p>
              <p className="mt-1 flex items-center gap-2 font-display text-xl font-bold text-ink">
                <Building2 className="h-5 w-5 shrink-0 text-sky-700" />
                <span className="min-w-0 break-words">{invite.organization}</span>
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold text-ink">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1">
                  <UserRound className="h-3.5 w-3.5 text-sky-700" /> {ROLE_LABELS[invite.role] ?? invite.role}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1">
                  <Store className="h-3.5 w-3.5 text-sky-700" /> {invite.store ?? t("common.allStores")}
                </span>
              </div>
            </div>
          )}
          {inviteState === "invalid" && !sent && (
            <p className="mb-6 rounded-2xl bg-wax-light px-4 py-3 text-sm text-amber-900">
              {t("auth.inviteInvalid")}
            </p>
          )}

          {sessionEmail !== null && inviteState === "ok" && invite ? (
            <div className="space-y-3">
              <p className="text-sm text-gray-600">{t("auth.signedInAs", { email: sessionEmail })}</p>
              {error && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</p>}
              <button
                onClick={acceptInvite}
                disabled={joining}
                className="h-12 w-full rounded-xl bg-sky-600 text-base font-semibold text-white hover:bg-sky-700 disabled:opacity-60"
              >
                {joining ? t("common.wait") : t("auth.join", { org: invite.organization })}
              </button>
              <button onClick={useAnotherAccount} className="h-12 w-full rounded-xl border border-gray-200 text-sm font-semibold text-ink">
                {t("auth.otherAccount")}
              </button>
            </div>
          ) : sent ? (
            <div className="rounded-2xl bg-sky-50 p-6 text-center">
              <MailCheck className="mx-auto h-10 w-10 text-sky-600" />
              <p className="mt-3 font-display text-lg font-bold text-ink">{t("auth.checkMail")}</p>
              <p className="mt-2 text-sm text-gray-600">
                {sent === "confirm"
                  ? t("auth.sentConfirm", { email })
                  : sent === "magic"
                    ? t("auth.sentMagic", { email })
                    : t("auth.sentReset", { email })}
              </p>
              {sent === "confirm" && (
                <button
                  onClick={resendConfirmation}
                  disabled={resendIn > 0}
                  className="mt-5 w-full rounded-xl border border-sky-200 bg-white py-3 text-sm font-semibold text-sky-700 disabled:text-gray-400"
                >
                  {resendIn > 0 ? t("auth.resendIn", { n: resendIn }) : t("auth.resend")}
                </button>
              )}
              {error && <p className="mt-3 text-sm text-red-700">{error}</p>}
              <button onClick={() => switchMode("login")} className="mt-4 block w-full text-sm font-semibold text-sky-700 underline">
                {t("auth.backToLogin")}
              </button>
            </div>
          ) : (
            <>
              <h1 className="font-display text-3xl font-bold text-ink">
                {t(`auth.title.${mode}`)}
              </h1>
              <p className="mt-1.5 text-sm text-gray-500">
                {mode === "register"
                  ? invite
                    ? t("auth.sub.registerInvite", { org: invite.organization })
                    : t("auth.sub.register", { n: TRIAL_DAYS })
                  : t(`auth.sub.${mode}`)}
              </p>

              {providers.length > 0 && (mode === "login" || mode === "register") && (
                <>
                  <div className="mt-7 space-y-2.5">
                    {PROVIDERS.filter((p) => providers.includes(p.id)).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => signInWith(p.id)}
                        disabled={oauthBusy !== null}
                        className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-gray-300 bg-white text-base font-semibold text-ink hover:bg-gray-50 disabled:opacity-60"
                      >
                        <ProviderIcon id={p.id} />
                        {oauthBusy === p.id ? t("auth.opening", { provider: p.name }) : t("auth.continueWith", { provider: p.name })}
                      </button>
                    ))}
                  </div>
                  <p className="mt-5 flex items-center gap-3 text-xs text-gray-400">
                    <span className="h-px flex-1 bg-gray-200" /> {t("auth.orEmail")} <span className="h-px flex-1 bg-gray-200" />
                  </p>
                </>
              )}

              <form onSubmit={submit} className="mt-7 space-y-4">
                {error && <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</p>}

                {mode === "register" && (
                  <>
                    <label className="block space-y-1.5">
                      <span className="text-sm font-medium text-gray-700">{t("auth.name")}</span>
                      <input className={input} required autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Aminata Fall" />
                    </label>
                    {!invite && (
                      <label className="block space-y-1.5">
                        <span className="text-sm font-medium text-gray-700">{t("auth.business")}</span>
                        <input className={input} required autoComplete="organization" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Quincaillerie Fall & Fils" />
                      </label>
                    )}
                    <label className="block space-y-1.5">
                      <span className="text-sm font-medium text-gray-700">{t("auth.phone")}</span>
                      <input className={input} type="tel" required autoComplete="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+221 77 000 00 00" />
                    </label>
                  </>
                )}

                <label className="block space-y-1.5">
                  <span className="text-sm font-medium text-gray-700">{t("auth.email")}</span>
                  <input className={input} type="email" required autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t("auth.emailPlaceholder")} />
                </label>

                {(mode === "login" || mode === "register") && (
                  <label className="block space-y-1.5">
                    <span className="flex items-center justify-between text-sm font-medium text-gray-700">
                      {t("auth.password")}
                      {mode === "login" && (
                        <button type="button" onClick={() => switchMode("forgot")} className="text-sm font-medium text-sky-700">
                          {t("auth.forgot")}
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
                        placeholder={mode === "register" ? t("auth.passwordHint") : ""}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-gray-400"
                        aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                      >
                        {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                      </button>
                    </span>
                  </label>
                )}

                <Turnstile key={`${mode}-${captchaKey}`} onToken={setCaptcha} />

                <button type="submit" disabled={loading} className="h-12 w-full rounded-xl bg-sky-600 text-base font-semibold text-white hover:bg-sky-700 disabled:opacity-60">
                  {loading
                    ? t("common.wait")
                    : mode === "login"
                      ? invite ? t("auth.submit.loginJoin") : t("auth.submit.login")
                      : mode === "register"
                        ? invite ? t("auth.join", { org: invite.organization }) : t("auth.submit.register")
                        : t(`auth.submit.${mode}`)}
                </button>
                {mode === "login" && (
                  <button type="button" onClick={() => switchMode("magic")} className="h-11 w-full rounded-xl text-sm font-semibold text-sky-700 hover:bg-sky-50">
                    {t("auth.magicLink")}
                  </button>
                )}
              </form>

              <p className="mt-6 text-center text-sm text-gray-600">
                {mode === "magic" || mode === "forgot" ? (
                  <button onClick={() => switchMode("login")} className="font-semibold text-sky-700">{t("auth.backToLogin")}</button>
                ) : mode === "login" ? (
                  <>{t("auth.noAccount")} <button onClick={() => switchMode("register")} className="font-semibold text-sky-700">{t("auth.createAccount")}</button></>
                ) : (
                  <>
                    {invite ? t("auth.hasAccountInvite") : t("auth.hasAccount")}{" "}
                    <button onClick={() => switchMode("login")} className="font-semibold text-sky-700">
                      {invite ? t("auth.loginToJoin") : t("auth.submit.login")}
                    </button>
                  </>
                )}
              </p>
            </>
          )}

          <a
            href={whatsappLink(t("auth.helpMessage"))}
            target="_blank"
            rel="noreferrer"
            className="mt-8 flex items-center justify-center gap-2 text-sm font-medium text-gray-500 hover:text-ink"
          >
            <Headset className="h-4 w-4" /> {t("auth.needHelp")}
          </a>
        </div>
      </div>
    </div>
  );
}

function ProviderIcon({ id }: { id: Provider }) {
  if (id === "google") return <GoogleIcon />;
  if (id === "facebook")
    return (
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <path fill="#1877F2" d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v2.9h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z" />
        <path fill="#fff" d="m16.7 15.5.5-3.5h-3.4V9.7c0-1 .5-1.9 2-1.9h1.5V4.9s-1.4-.2-2.7-.2c-2.7 0-4.5 1.6-4.5 4.7V12h-3v3.5h3v8.4a12 12 0 0 0 3.7 0v-8.4h2.9z" />
      </svg>
    );
  if (id === "apple")
    return (
      <svg viewBox="0 0 24 24" className="h-5 w-5 text-ink" aria-hidden="true">
        <path fill="currentColor" d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.7-1-2.7-4.1zM13.9 5c.7-.9 1.2-2 1-3.2-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.1 1.2.1 2.3-.6 3.1-1.5z" />
      </svg>
    );
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
      <path fill="#F25022" d="M1 1h10.5v10.5H1z" />
      <path fill="#7FBA00" d="M12.5 1H23v10.5H12.5z" />
      <path fill="#00A4EF" d="M1 12.5h10.5V23H1z" />
      <path fill="#FFB900" d="M12.5 12.5H23V23H12.5z" />
    </svg>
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
