// Notifications sur le téléphone (Web Push) : abonnement de l'appareil et réglages.
import { supabase } from "@/lib/supabase";
import { ALERT_KINDS, type AlertKind } from "@/lib/alerts";

export const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

export type PushState =
  | "loading"
  | "unsupported" // navigateur sans notifications
  | "ios-install" // iPhone : il faut d'abord ajouter WURE à l'écran d'accueil
  | "not-configured" // clés serveur absentes
  | "denied" // refusé dans les réglages du téléphone
  | "off"
  | "on";

export interface PushPrefs {
  kinds: AlertKind[];
  min: number;
}

export const DEFAULT_KINDS: AlertKind[] = ALERT_KINDS.map((k) => k.kind);

function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isStandalone() {
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function keyBytes(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function registration() {
  const existing = await navigator.serviceWorker.getRegistration("/");
  return existing ?? navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
}

/** Abonnement actuel de cet appareil (ou null). */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return reg ? reg.pushManager.getSubscription() : null;
}

export async function readPushState(): Promise<PushState> {
  if (typeof window === "undefined") return "loading";
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!supported) return isIos() && !isStandalone() ? "ios-install" : "unsupported";
  if (!VAPID_PUBLIC_KEY) return "not-configured";
  if (Notification.permission === "denied") return "denied";
  const sub = await currentSubscription().catch(() => null);
  return sub && Notification.permission === "granted" ? "on" : "off";
}

/** Réglages enregistrés pour cet appareil. */
export async function readPrefs(endpoint: string): Promise<PushPrefs | null> {
  const { data } = await supabase.from("push_subscriptions").select("kinds, min_amount").eq("endpoint", endpoint).maybeSingle();
  if (!data) return null;
  return { kinds: (data.kinds ?? DEFAULT_KINDS) as AlertKind[], min: Number(data.min_amount) || 0 };
}

function friendly(message: string) {
  if (/save_push_subscription|push_subscriptions|schema cache|does not exist/i.test(message)) {
    return "Les notifications ne sont pas encore installées sur la base : exécutez le fichier maj-2026-12-notifications.sql dans Supabase.";
  }
  return message;
}

async function save(sub: PushSubscription, prefs: PushPrefs, lang: string) {
  const json = sub.toJSON();
  const { error } = await supabase.rpc("save_push_subscription", {
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh ?? "",
    p_auth: json.keys?.auth ?? "",
    p_kinds: prefs.kinds,
    p_lang: lang,
    p_ua: navigator.userAgent,
    p_min: prefs.min,
  });
  if (error) throw new Error(friendly(error.message));
}

/** Demande l'autorisation, abonne ce téléphone et enregistre les réglages. */
export async function enablePush(prefs: PushPrefs, lang: string): Promise<PushState> {
  const permission = await Notification.requestPermission();
  if (permission === "denied") return "denied";
  if (permission !== "granted") return "off";
  const reg = await registration();
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) });
  }
  await save(sub, prefs, lang);
  return "on";
}

/** Met à jour les types d'alertes et le montant minimum de cet appareil. */
export async function updatePrefs(prefs: PushPrefs, lang: string) {
  const sub = await currentSubscription();
  if (sub) await save(sub, prefs, lang);
}

/** Désabonne ce téléphone. */
export async function disablePush(): Promise<PushState> {
  const sub = await currentSubscription();
  if (sub) {
    await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe().catch(() => false);
  }
  return "off";
}

/** Envoie une notification d'essai à ce téléphone. */
export async function testPush(): Promise<string | null> {
  const sub = await currentSubscription();
  if (!sub) return "Ce téléphone n'est pas abonné.";
  const { data } = await supabase.auth.getSession();
  const res = await fetch("/api/alerts/test", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token ?? ""}` },
    body: JSON.stringify({ endpoint: sub.endpoint }),
  });
  if (res.ok) return null;
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  return friendly(body.error ?? "L'essai n'a pas pu être envoyé.");
}
