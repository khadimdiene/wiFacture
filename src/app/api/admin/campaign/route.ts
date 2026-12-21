import { HttpError, jsonError, requireUser, SITE_URL } from "@/lib/server/supabase-server";
import { brandedEmail, emailConfigured, sendEmail } from "@/lib/server/email";
import { planByCode, formatFcfa } from "@/lib/plans";

const KIND = "upgrade_free";
const MAX_PER_CALL = 200;

interface OrgRow {
  id: string;
  name: string;
  owner_email: string | null;
  owner_name: string | null;
  effective_plan: string;
  status: string;
}

/**
 * Relance par email des entreprises au forfait Gratuit pour passer au Pro.
 * Réservée au super administrateur ; une même entreprise n'est relancée qu'une fois par semaine
 * (réservation en base : admin_campaign_claim), même si le bouton est pressé deux fois.
 */
export async function POST(request: Request) {
  try {
    const { client } = await requireUser(request);
    const { data: isAdmin } = await client.rpc("is_super_admin");
    if (isAdmin !== true) throw new HttpError(403, "Accès réservé au super administrateur.");
    if (!emailConfigured()) {
      throw new HttpError(503, "L'envoi d'emails n'est pas configuré (RESEND_API_KEY et EMAIL_FROM dans Vercel). Utilisez les relances WhatsApp en attendant.");
    }

    const body = (await request.json().catch(() => ({}))) as { orgIds?: unknown };
    const only = Array.isArray(body.orgIds) ? new Set(body.orgIds.filter((x): x is string => typeof x === "string")) : null;

    const { data, error } = await client.rpc("admin_list_organizations");
    if (error) throw new HttpError(500, error.message);
    const targets = ((data ?? []) as OrgRow[])
      .filter((o) => o.effective_plan === "gratuit" && o.status === "actif" && o.owner_email && (!only || only.has(o.id)))
      .slice(0, MAX_PER_CALL);

    const pro = planByCode("pro");
    const ent = planByCode("entreprise");
    let sent = 0;
    let skipped = 0;
    const failed: string[] = [];

    for (const o of targets) {
      const { data: claimed, error: claimErr } = await client.rpc("admin_campaign_claim", { p_org: o.id, p_kind: KIND, p_channel: "email" });
      if (claimErr) throw new HttpError(500, claimErr.message);
      if (claimed !== true) {
        skipped++;
        continue;
      }
      const mail = brandedEmail({
        title: `Faites grandir « ${o.name} » avec WiFacture Pro`,
        paragraphs: [
          `Bonjour${o.owner_name ? ` ${o.owner_name}` : ""},`,
          `Merci d'utiliser WiFacture pour « ${o.name} ». Le forfait Gratuit est limité à 1 boutique, 1 utilisateur, 50 produits et 20 factures par mois.`,
          `Avec le forfait Pro (${formatFcfa(pro.priceMonthly ?? 0)} par mois ou ${formatFcfa(pro.priceYearly ?? 0)} par an), vous ajoutez vos vendeurs, plus de produits et des factures sans compter.`,
          `Plusieurs boutiques ? Le forfait Entreprise (${formatFcfa(ent.priceYearly ?? 0)} par an) est illimité.`,
          "Le paiement se fait en 1 minute par Wave depuis votre espace.",
        ],
        cta: { label: "Passer au forfait Pro", url: `${SITE_URL}/settings?tab=billing` },
        footnote: "Une question ? Répondez à cet email ou écrivez-nous sur WhatsApp au +221 78 135 76 07.",
      });
      try {
        await sendEmail(o.owner_email!, `« ${o.name} » : passez au forfait Pro`, mail.html, mail.text);
        sent++;
      } catch (err) {
        console.error(err);
        failed.push(o.name);
      }
    }

    return Response.json({ sent, skipped, failed, total: targets.length });
  } catch (err) {
    return jsonError(err);
  }
}
