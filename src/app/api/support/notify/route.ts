import { HttpError, jsonError, requireUser, serviceClient, SITE_URL } from "@/lib/server/supabase-server";
import { brandedEmail, emailConfigured, sendEmail } from "@/lib/server/email";

const CATEGORY: Record<string, string> = { bug: "Problème", question: "Question", idee: "Idée" };

/**
 * Emails du support (facultatifs : sans RESEND_API_KEY / EMAIL_FROM, rien n'est envoyé).
 *  - event « new »    : l'auteur d'une demande prévient l'équipe (SUPPORT_EMAIL), une seule fois par demande.
 *  - event « reply »  : l'auteur a répondu dans la conversation : l'équipe est prévenue.
 *  - event « update » : le super administrateur prévient l'auteur qu'il a répondu ou résolu.
 */
export async function POST(request: Request) {
  try {
    const { user, client } = await requireUser(request);
    const body = (await request.json().catch(() => ({}))) as { id?: unknown; event?: unknown };
    const id = typeof body.id === "string" && /^[0-9a-f-]{36}$/i.test(body.id) ? body.id : null;
    if (!id || (body.event !== "new" && body.event !== "update" && body.event !== "reply")) throw new HttpError(400, "Requête invalide.");
    if (!emailConfigured()) return Response.json({ sent: false, reason: "email non configuré" });

    const db = serviceClient();
    const { data: t, error } = await db
      .from("support_tickets")
      .select("id, number, user_id, email, full_name, category, subject, message, status, admin_reply")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    if (!t) throw new HttpError(404, "Demande introuvable.");

    if (body.event === "new") {
      if (t.user_id !== user.id) throw new HttpError(403, "Accès refusé.");
      const to = process.env.SUPPORT_EMAIL;
      if (!to) return Response.json({ sent: false, reason: "SUPPORT_EMAIL manquant" });
      // Réservation : un seul email par demande, même si la route est appelée plusieurs fois.
      const { data: claimed } = await db
        .from("support_tickets")
        .update({ admin_notified_at: new Date().toISOString() })
        .eq("id", id)
        .is("admin_notified_at", null)
        .select("id");
      if (!claimed?.length) return Response.json({ sent: false, reason: "déjà envoyé" });

      const mail = brandedEmail({
        title: `Demande #${t.number} · ${CATEGORY[t.category] ?? t.category}`,
        paragraphs: [`De : ${t.full_name ? `${t.full_name} — ` : ""}${t.email}`, `Sujet : ${t.subject}`, t.message],
        cta: { label: "Répondre depuis l'administration", url: `${SITE_URL}/admin?vue=support` },
      });
      try {
        await sendEmail(to, `[Support #${t.number}] ${t.subject}`, mail.html, mail.text);
      } catch (err) {
        await db.from("support_tickets").update({ admin_notified_at: null }).eq("id", id);
        throw err;
      }
      return Response.json({ sent: true });
    }

    if (body.event === "reply") {
      if (t.user_id !== user.id) throw new HttpError(403, "Accès refusé.");
      const to = process.env.SUPPORT_EMAIL;
      if (!to) return Response.json({ sent: false, reason: "SUPPORT_EMAIL manquant" });
      const { data: last } = await db
        .from("support_messages")
        .select("body")
        .eq("ticket_id", id)
        .eq("from_admin", false)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const mail = brandedEmail({
        title: `Nouveau message · demande #${t.number}`,
        paragraphs: [`De : ${t.full_name ? `${t.full_name} — ` : ""}${t.email}`, `Sujet : ${t.subject}`, last?.body ?? ""],
        cta: { label: "Répondre depuis l'administration", url: `${SITE_URL}/admin?vue=support` },
      });
      await sendEmail(to, `[Support #${t.number}] Nouveau message`, mail.html, mail.text);
      return Response.json({ sent: true });
    }

    // event « update » : réservé au super administrateur.
    const { data: isAdmin } = await client.rpc("is_super_admin");
    if (isAdmin !== true) throw new HttpError(403, "Accès réservé au super administrateur.");
    const resolved = t.status === "résolu";
    const mail = brandedEmail({
      title: resolved ? `Votre demande #${t.number} est résolue` : `Nouvelle réponse à votre demande #${t.number}`,
      paragraphs: [
        `Bonjour${t.full_name ? ` ${t.full_name}` : ""},`,
        `À propos de « ${t.subject} » :`,
        t.admin_reply ?? (resolved ? "Le problème est corrigé. Merci de nous l'avoir signalé !" : "Nous travaillons sur votre demande."),
      ],
      cta: { label: "Voir ma demande", url: `${SITE_URL}/support` },
      footnote: "Vous pouvez répondre directement depuis la page Support de WiFacture.",
    });
    await sendEmail(t.email, resolved ? `Demande #${t.number} résolue` : `Réponse à votre demande #${t.number}`, mail.html, mail.text);
    return Response.json({ sent: true });
  } catch (err) {
    return jsonError(err);
  }
}
