// Envoi des notifications push : appelé par la base (pg_net) dès qu'une alerte est notée.
// Ne fait confiance à rien de ce qui est envoyé : il lit lui-même les alertes en attente,
// les marque comme envoyées (une seule fois), puis prévient les téléphones abonnés
// du propriétaire et des administrateurs.
import webpush from "web-push";
import { serviceClient, jsonError } from "@/lib/server/supabase-server";
import { alertText, isPushEndpoint, type AlertData } from "@/lib/alerts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface Alert {
  id: string;
  organization_id: string;
  store_id: string | null;
  kind: string;
  data: AlertData;
  actor_id: string | null;
  created_at: string;
}
interface Recipient {
  organization_id: string;
  user_id: string;
  member_store: string | null;
  endpoint: string;
  p256dh: string;
  auth: string;
  kinds: string[];
  lang: string;
  min_amount: number;
}

function moneyFormatter(currency: string) {
  let f: Intl.NumberFormat;
  try {
    f = new Intl.NumberFormat("fr-FR", { style: "currency", currency, maximumFractionDigits: 0 });
  } catch {
    f = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "XOF", maximumFractionDigits: 0 });
  }
  return (n: number) => f.format(n);
}

async function dispatch() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  // Sans clés, on n'envoie rien et on ne marque rien : les alertes restent visibles dans la cloche.
  if (!publicKey || !privateKey) return { sent: 0, alerts: 0, skipped: "vapid" };
  webpush.setVapidDetails("https://www.wure.app", publicKey, privateKey);

  const db = serviceClient();
  const { data: claimed, error } = await db.rpc("claim_pending_alerts", { p_limit: 100 });
  if (error) throw error;
  const alerts = (claimed ?? []) as Alert[];
  if (alerts.length === 0) return { sent: 0, alerts: 0 };

  const orgs = [...new Set(alerts.map((a) => a.organization_id))];
  const [{ data: recips }, { data: settings }] = await Promise.all([
    db.rpc("alert_recipients", { p_orgs: orgs }),
    db.from("company_settings").select("organization_id, currency").in("organization_id", orgs),
  ]);
  const currency = new Map(((settings ?? []) as { organization_id: string; currency: string | null }[]).map((s) => [s.organization_id, s.currency || "XOF"]));
  const recipients = (recips ?? []) as Recipient[];

  let sent = 0;
  const gone = new Set<string>();
  const jobs: Promise<void>[] = [];
  for (const a of alerts) {
    const money = moneyFormatter(currency.get(a.organization_id) ?? "XOF");
    const text = alertText(a.kind, a.data ?? {}, money);
    for (const r of recipients) {
      if (r.organization_id !== a.organization_id) continue;
      if (r.user_id === a.actor_id) continue; // pas de notification pour sa propre action
      if (!r.kinds.includes(a.kind)) continue;
      if (r.member_store && a.store_id && r.member_store !== a.store_id) continue; // admin d'une seule boutique
      if (a.kind === "sale" && Number(r.min_amount) > 0 && Number(a.data?.amount ?? 0) < Number(r.min_amount)) continue;
      if (gone.has(r.endpoint) || !isPushEndpoint(r.endpoint)) continue;
      const payload = JSON.stringify({ title: text.title, body: text.body, url: text.url, tag: `${a.kind}-${a.id}` });
      jobs.push(
        webpush
          .sendNotification({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, payload, { TTL: 24 * 3600, urgency: "high" })
          .then(() => {
            sent++;
          })
          .catch((err: { statusCode?: number }) => {
            // Abonnement expiré ou retiré par le téléphone : on l'oublie.
            if (err?.statusCode === 404 || err?.statusCode === 410) gone.add(r.endpoint);
          }),
      );
    }
  }
  await Promise.all(jobs);
  if (gone.size) await db.from("push_subscriptions").delete().in("endpoint", [...gone]);
  return { sent, alerts: alerts.length };
}

export async function POST() {
  try {
    return Response.json(await dispatch());
  } catch (err) {
    return jsonError(err);
  }
}

// Permet aussi un déclenchement manuel (ex. depuis l'application après une vente).
export const GET = POST;
