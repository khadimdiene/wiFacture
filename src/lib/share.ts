// Partage : feuille de partage du téléphone (WhatsApp, Telegram, email, SMS…)
// quand elle existe, sinon liens directs WhatsApp / email.

export function canNativeShare() {
  return typeof navigator !== "undefined" && typeof navigator.share === "function";
}

/** Ouvre la feuille de partage. Renvoie false si elle n'existe pas (ordinateur) ou a échoué. */
export async function nativeShare(data: { title?: string; text?: string; url?: string; files?: File[] }) {
  if (!canNativeShare()) return false;
  if (data.files?.length && !(navigator.canShare?.({ files: data.files }) ?? false)) return false;
  try {
    await navigator.share(data);
    return true;
  } catch (e) {
    // L'utilisateur a fermé la feuille de partage : ce n'est pas une erreur.
    return (e as Error)?.name === "AbortError";
  }
}

export function whatsappShareUrl(text: string, phone?: string | null) {
  const digits = (phone ?? "").replace(/\D/g, "");
  const to = digits.length >= 9 ? (digits.length === 9 ? `221${digits}` : digits.replace(/^00/, "")) : "";
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

export function emailShareUrl(subject: string, body: string, to = "") {
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
