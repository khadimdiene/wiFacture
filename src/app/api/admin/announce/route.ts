import { HttpError, jsonError, requireUser, serviceClient, SITE_URL } from "@/lib/server/supabase-server";
import { brandedEmail, emailConfigured, sendEmail } from "@/lib/server/email";

const MAX_RECIPIENTS = 500;

interface OrgRow {
  owner_email: string | null;
  owner_name: string | null;
  status: string;
}

/**
 * Envoie une annonce par email aux propriétaires de toutes les entreprises actives.
 * Réservée au super administrateur ; une annonce n'est envoyée qu'une fois (emailed_at).
 */
export async function POST(request: Request) {
  try {
    const { client } = await requireUser(request);
    const { data: isAdmin } = await client.rpc("is_super_admin");
    if (isAdmin !== true) throw new HttpError(403, "Accès réservé au super administrateur.");
    if (!emailConfigured()) throw new HttpError(503, "L'envoi d'emails n'est pas configuré (RESEND_API_KEY et EMAIL_FROM dans Vercel).");

    const body = (await request.json().catch(() => ({}))) as { id?: unknown };
    const id = typeof body.id === "string" && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : null;
    if (!id) throw new HttpError(400, "Annonce invalide.");

    const db = serviceClient();
    // Réservation : la même annonce ne part qu'une fois, même si le bouton est pressé deux fois.
    const { data: claimed, error: claimErr } = await db
      .from("announcements")
      .update({ emailed_at: new Date().toISOString() })
      .eq("id", id)
      .is("emailed_at", null)
      .select("id, title, body, link");
    if (claimErr) throw claimErr;
    const a = claimed?.[0];
    if (!a) throw new HttpError(409, "Cette annonce a déjà été envoyée par email.");

    const { data, error } = await client.rpc("admin_list_organizations");
    if (error) throw new HttpError(500, error.message);
    const seen = new Set<string>();
    const targets = ((data ?? []) as OrgRow[])
      .filter((o) => o.status === "actif" && o.owner_email)
      .filter((o) => {
        const k = o.owner_email!.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, MAX_RECIPIENTS);

    const url = a.link ? (a.link.startsWith("/") ? `${SITE_URL}${a.link}` : a.link) : `${SITE_URL}/dashboard`;
    let sent = 0;
    const failed: string[] = [];
    for (const o of targets) {
      const mail = brandedEmail({
        title: a.title,
        paragraphs: [`Bonjour${o.owner_name ? ` ${o.owner_name}` : ""},`, ...a.body.split(/\n{2,}/)],
        cta: { label: "Ouvrir WiFacture", url },
        footnote: "Vous recevez cet email car vous avez un compte WiFacture.",
      });
      try {
        await sendEmail(o.owner_email!, a.title, mail.html, mail.text);
        sent++;
      } catch (err) {
        console.error(err);
        failed.push(o.owner_email!);
      }
    }
    return Response.json({ sent, failed: failed.length, total: targets.length });
  } catch (err) {
    return jsonError(err);
  }
}
