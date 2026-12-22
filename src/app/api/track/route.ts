import { createHash } from "node:crypto";
import { after } from "next/server";
import { serviceClient } from "@/lib/server/supabase-server";

/**
 * Compteur de visites (Administration › Trafic), sans cookie.
 * Le visiteur est une empreinte anonyme (adresse IP + navigateur + jour), hachée :
 * aucune adresse IP n'est conservée et l'empreinte change chaque jour.
 */

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|headless|lighthouse|pingdom|uptime|curl|wget|python|node-fetch|axios|vercel/i;
const OWN_HOSTS = /(^|\.)wure\.app$|(^|\.)vercel\.app$|^localhost$/i;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

function cleanPath(raw: unknown) {
  const path = typeof raw === "string" && raw.startsWith("/") ? raw.split(/[?#]/)[0] : "/";
  // Identifiants (factures, clients…) remplacés : on compte les pages, pas les documents.
  return path.replace(UUID, ":id").replace(/\/\d{3,}(?=\/|$)/g, "/:n").slice(0, 200) || "/";
}

function referrerHost(raw: unknown) {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const host = new URL(raw).hostname.replace(/^www\./, "");
    return OWN_HOSTS.test(host) ? null : host.slice(0, 120);
  } catch {
    return null;
  }
}

function deviceOf(ua: string) {
  if (/ipad|tablet|kindle|silk|(android(?!.*mobile))/i.test(ua)) return "tablette";
  if (/mobi|iphone|android/i.test(ua)) return "mobile";
  return "ordinateur";
}

export async function POST(request: Request) {
  const ua = request.headers.get("user-agent") ?? "";
  if (!ua || BOT.test(ua) || !process.env.SUPABASE_SERVICE_ROLE_KEY) return new Response(null, { status: 204 });

  const body = (await request.json().catch(() => ({}))) as { path?: unknown; referrer?: unknown; app?: unknown };
  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || request.headers.get("x-real-ip") || "";
  const day = new Date().toISOString().slice(0, 10);
  const salt = process.env.ANALYTICS_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY;
  const visitor = createHash("sha256").update(`${salt}|${day}|${ip}|${ua}`).digest("hex").slice(0, 32);
  const country = request.headers.get("x-vercel-ip-country");

  after(async () => {
    const { error } = await serviceClient().rpc("track_visit", {
      p_visitor: visitor,
      p_path: cleanPath(body.path),
      p_referrer: referrerHost(body.referrer),
      p_country: country && /^[A-Z]{2}$/i.test(country) ? country : null,
      p_device: deviceOf(ua),
      p_app: body.app === true,
    });
    // Fonction absente tant que le SQL de mise à jour n'a pas été lancé : on ignore.
    if (error && !/Could not find the function/i.test(error.message)) console.error("track_visit", error.message);
  });

  return new Response(null, { status: 204 });
}
