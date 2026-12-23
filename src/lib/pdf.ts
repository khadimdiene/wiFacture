// PDF d'une page A4 affichée à l'écran (facture, devis…).
// html2canvas-pro lit les couleurs modernes (oklch / lab) de Tailwind v4, que
// html2canvas 1.x refuse. La copie est faite hors écran, à la taille réelle de
// la page A4 (même si l'aperçu est réduit sur téléphone), puis retirée quoi qu'il arrive.

const A4_W_MM = 210;
const A4_H_MM = 297;

/** Nom de fichier sûr : « Bamba Technologie - Facture INV-556647 ». */
export function documentFileName(company: string, docType: string, reference: string) {
  const name = [company.trim(), `${docType} ${reference}`.trim()].filter(Boolean).join(" - ");
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").replace(/\s+/g, " ").trim().slice(0, 120) || "document";
}

export async function elementToPdf(el: HTMLElement): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);

  const width = el.offsetWidth || 794;
  const holder = document.createElement("div");
  holder.setAttribute("aria-hidden", "true");
  holder.style.cssText = `position:fixed;left:-${width + 100}px;top:0;width:${width}px;pointer-events:none;z-index:-1;`;
  const clone = el.cloneNode(true) as HTMLElement;
  holder.appendChild(clone);
  document.body.appendChild(holder);

  try {
    // Le logo doit être chargé avant la capture.
    await Promise.all(
      Array.from(clone.querySelectorAll("img")).map((img) =>
        img.complete ? null : new Promise((r) => { img.onload = img.onerror = () => r(null); }),
      ),
    );
    const canvas = await html2canvas(clone, {
      scale: 2,
      useCORS: true,
      backgroundColor: "#ffffff",
      logging: false,
      width,
      windowWidth: width,
    });

    const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
    const img = canvas.toDataURL("image/jpeg", 0.92);
    const imgH = (canvas.height * A4_W_MM) / canvas.width;
    // Document plus long qu'une page A4 : il continue sur les pages suivantes.
    for (let y = 0, page = 0; y < imgH - 1; y += A4_H_MM, page++) {
      if (page > 0) pdf.addPage();
      pdf.addImage(img, "JPEG", 0, -y, A4_W_MM, imgH);
    }
    return pdf.output("blob");
  } finally {
    holder.remove();
  }
}
