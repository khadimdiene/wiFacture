import { serviceClient, SITE_URL } from "@/lib/server/supabase-server";
import { brandedEmail, emailConfigured, sendEmail } from "@/lib/server/email";
import { saspayConfigured } from "@/lib/server/saspay";
import { reconcilePendingSaspay } from "@/lib/server/billing";

// Laisse le temps d'envoyer un lot important de relances.
export const maxDuration = 60;

interface Due {
  organization_id: string;
  name: string;
  owner_email: string | null;
  owner_name: string | null;
  plan_name: string;
  is_trial: boolean;
  plan_expires_at: string;
  kind: "J-7" | "J-3" | "J-1" | "expire";
}

/**
 * Relances de réabonnement, lancées chaque matin par Vercel Cron (voir vercel.json).
 * Protégé par CRON_SECRET : Vercel envoie « Authorization: Bearer <CRON_SECRET> ».
 * Chaque relance (J-7, J-3, J-1, expiration) n'est envoyée qu'une fois par échéance.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Non autorisé", { status: 401 });
  }
  // Rattrapage quotidien des paiements SasPay restés en attente (webhook manqué, client parti avant le retour).
  let saspay: { checked: number; paid: number } | null = null;
  if (saspayConfigured()) saspay = await reconcilePendingSaspay().catch((err) => (console.error("Rattrapage SasPay", err), null));

  if (!emailConfigured()) return Response.json({ skipped: "RESEND_API_KEY ou EMAIL_FROM manquant", saspay });

  const db = serviceClient();
  const { data, error } = await db.rpc("billing_due_reminders");
  if (error) return Response.json({ error: error.message }, { status: 500 });

  let sent = 0;
  const failed: string[] = [];
  for (const r of (data ?? []) as Due[]) {
    if (!r.owner_email) continue;
    // On réserve la relance avant l'envoi : deux exécutions simultanées n'envoient pas deux fois.
    const { error: claimErr } = await db
      .from("billing_reminders")
      .insert({ organization_id: r.organization_id, kind: r.kind, expires_at: r.plan_expires_at });
    if (claimErr) continue;

    try {
      const { subject, mail } = reminderContent(r);
      await sendEmail(r.owner_email, subject, mail.html, mail.text);
      sent++;
    } catch (err) {
      console.error("Relance", r.organization_id, err);
      failed.push(r.organization_id);
      await db.from("billing_reminders").delete()
        .eq("organization_id", r.organization_id).eq("kind", r.kind).eq("expires_at", r.plan_expires_at);
    }
  }
  return Response.json({ due: data?.length ?? 0, sent, failed: failed.length, saspay });
}

function reminderContent(r: Due) {
  const date = new Date(r.plan_expires_at).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Dakar" });
  const hello = `Bonjour${r.owner_name ? ` ${r.owner_name}` : ""},`;
  const what = r.is_trial ? `votre essai du forfait ${r.plan_name}` : `votre forfait ${r.plan_name}`;
  const url = `${SITE_URL}/settings?tab=billing`;
  const when = { "J-7": "dans 7 jours", "J-3": "dans 3 jours", "J-1": "dans moins de 24 heures" } as const;

  if (r.kind === "expire") {
    return {
      subject: r.is_trial ? "Votre essai WiFacture est terminé" : `Votre forfait ${r.plan_name} a expiré`,
      mail: brandedEmail({
        title: r.is_trial ? "Votre essai est terminé" : "Votre abonnement a expiré",
        paragraphs: [
          hello,
          `${capitalize(what)} pour « ${r.name} » s'est terminé le ${date}. Votre espace est passé au forfait Gratuit.`,
          "Vos données sont conservées. Réactivez votre forfait pour retrouver toutes vos boutiques, vos utilisateurs et vos rapports.",
        ],
        cta: { label: "Réactiver mon forfait", url },
        footnote: "Paiement par Wave en une minute. Besoin d'aide ? Répondez à cet email ou écrivez-nous sur WhatsApp.",
      }),
    };
  }
  return {
    subject: `${capitalize(what)} se termine ${when[r.kind]}`,
    mail: brandedEmail({
      title: `Votre abonnement se termine ${when[r.kind]}`,
      paragraphs: [
        hello,
        `${capitalize(what)} pour « ${r.name} » se termine le ${date}.`,
        "Renouvelez maintenant pour continuer sans interruption : la nouvelle période s'ajoute à la fin de l'actuelle, vous ne perdez aucun jour.",
      ],
      cta: { label: "Renouveler mon abonnement", url },
      footnote: "Sans renouvellement, votre espace passera au forfait Gratuit. Vos données restent conservées.",
    }),
  };
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
