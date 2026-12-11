// Envoi d'emails transactionnels via Resend (https://resend.com).
// Variables : RESEND_API_KEY, EMAIL_FROM (ex. « WiFacture <facturation@wifacture.com> », domaine vérifié chez Resend).

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export async function sendEmail(to: string, subject: string, html: string, text: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, html, text }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Gabarit d'email aux couleurs de WiFacture (compatible messageries mobiles). */
export function brandedEmail(opts: { title: string; paragraphs: string[]; cta?: { label: string; url: string }; footnote?: string }) {
  const body = opts.paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#3b3450">${esc(p)}</p>`).join("");
  const cta = opts.cta
    ? `<p style="margin:24px 0 8px"><a href="${esc(opts.cta.url)}" style="display:inline-block;background:#8200cb;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:14px 24px;border-radius:12px">${esc(opts.cta.label)}</a></p>`
    : "";
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f7f5fb;font-family:Figtree,Segoe UI,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f5fb;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden">
<tr><td style="height:6px;background:linear-gradient(90deg,#8200cb,#cb5d9b,#f5a524);background-color:#8200cb"></td></tr>
<tr><td style="padding:28px 28px 8px"><p style="margin:0;font-size:18px;font-weight:800;color:#1f1530">WiFacture</p></td></tr>
<tr><td style="padding:8px 28px 28px">
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#1f1530">${esc(opts.title)}</h1>
${body}${cta}
${opts.footnote ? `<p style="margin:20px 0 0;font-size:13px;color:#7a7290">${esc(opts.footnote)}</p>` : ""}
</td></tr></table>
<p style="margin:16px 0 0;font-size:12px;color:#9a93ad">WiFacture · Caisse, stock et factures · +221 78 135 76 07</p>
</td></tr></table></body></html>`;
  const text = [opts.title, "", ...opts.paragraphs, opts.cta ? `\n${opts.cta.label} : ${opts.cta.url}` : "", opts.footnote ?? ""].join("\n");
  return { html, text };
}
