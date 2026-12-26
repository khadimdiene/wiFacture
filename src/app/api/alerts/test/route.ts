// Notification d'essai : envoyée seulement au téléphone de l'utilisateur connecté.
import webpush from "web-push";
import { requireUser, jsonError, HttpError } from "@/lib/server/supabase-server";
import { isPushEndpoint } from "@/lib/alerts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    if (!publicKey || !privateKey) throw new HttpError(503, "Les notifications ne sont pas encore configurées sur le serveur.");
    const { client } = await requireUser(request);
    const { endpoint } = (await request.json().catch(() => ({}))) as { endpoint?: string };
    if (!endpoint || !isPushEndpoint(endpoint)) throw new HttpError(400, "Appareil inconnu.");

    // Sécurité RLS : on ne lit que les abonnements de l'utilisateur connecté.
    const { data: sub, error } = await client.from("push_subscriptions").select("endpoint, p256dh, auth").eq("endpoint", endpoint).maybeSingle();
    if (error) throw new HttpError(400, error.message);
    if (!sub) throw new HttpError(404, "Ce téléphone n'est pas abonné.");

    webpush.setVapidDetails("https://www.wure.app", publicKey, privateKey);
    const payload = JSON.stringify({
      title: "Notifications activées",
      body: "Vous serez prévenu ici des ventes et des actions importantes.",
      url: "/dashboard",
      tag: "wure-test",
    });
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 600, urgency: "high" });
    } catch (err) {
      const code = (err as { statusCode?: number })?.statusCode;
      if (code === 404 || code === 410) {
        await client.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
        throw new HttpError(410, "Ce téléphone n'accepte plus les notifications : réactivez-les.");
      }
      throw new HttpError(502, "Le service de notifications du téléphone n'a pas répondu. Réessayez.");
    }
    return Response.json({ ok: true });
  } catch (err) {
    return jsonError(err);
  }
}
