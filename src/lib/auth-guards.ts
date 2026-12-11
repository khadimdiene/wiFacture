// Vérifications faites dans le navigateur avant l'inscription.
// La base applique de toute façon ses propres règles (voir supabase_schema.sql, section 6 bis).

const DISPOSABLE = new Set([
  "mailinator.com", "yopmail.com", "yopmail.fr", "yopmail.net", "guerrillamail.com", "guerrillamail.net",
  "sharklasers.com", "grr.la", "10minutemail.com", "10minutemail.net", "temp-mail.org", "tempmail.com",
  "tempmail.net", "tempmailo.com", "tempail.com", "tmpmail.org", "tmpmail.net", "trashmail.com", "trashmail.de",
  "getnada.com", "nada.email", "dispostable.com", "maildrop.cc", "mohmal.com", "fakeinbox.com",
  "throwawaymail.com", "mintemail.com", "emailondeck.com", "moakt.com", "burnermail.io", "mailnesia.com",
  "mytemp.email", "inboxkitten.com", "mailcatch.com", "tempr.email", "discard.email", "spamgourmet.com",
  "jetable.org", "minuteinbox.com", "emailfake.com", "email-fake.com", "crazymailing.com", "mail.tm",
  "mailpoof.com", "tempinbox.com", "spambox.us", "33mail.com", "byom.de", "harakirimail.com", "luxusmail.org",
]);

export function isDisposableEmail(email: string) {
  return DISPOSABLE.has(email.trim().toLowerCase().split("@")[1] ?? "");
}

/** Numéro utilisable pour WhatsApp : au moins 9 chiffres (indicatif facultatif pour le Sénégal). */
export function isValidPhone(phone: string) {
  const d = phone.replace(/\D/g, "");
  return d.length >= 9 && d.length <= 15;
}
