// Clients Supabase côté serveur (routes /api uniquement — jamais importés par une page client).
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://wi-facture.vercel.app").replace(/\/$/, "");

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Client « service » : contourne la sécurité RLS. Réservé aux webhooks, relances et confirmations. */
export function serviceClient(): SupabaseClient {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new HttpError(503, "Configuration serveur incomplète (SUPABASE_SERVICE_ROLE_KEY).");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Client agissant au nom de l'utilisateur connecté (la sécurité RLS s'applique). */
export function userClient(accessToken: string): SupabaseClient {
  return createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Lit le jeton de session envoyé par le navigateur et vérifie qu'il est valide. */
export async function requireUser(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new HttpError(401, "Session expirée : reconnectez-vous.");
  const client = userClient(token);
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "Session expirée : reconnectez-vous.");
  return { user: data.user, client };
}

export function jsonError(err: unknown) {
  if (err instanceof HttpError) return Response.json({ error: err.message }, { status: err.status });
  console.error(err);
  return Response.json({ error: "Erreur interne. Réessayez dans un instant." }, { status: 500 });
}

/** Message d'erreur Postgres lisible (les fonctions SQL lèvent des messages en français). */
export function dbMessage(message: string) {
  return message.replace(/^LIMITE_FORFAIT:\s*/, "");
}
