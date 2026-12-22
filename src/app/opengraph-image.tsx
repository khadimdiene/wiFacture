/* eslint-disable @next/next/no-img-element, jsx-a11y/alt-text */
import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PLATFORM_NAME } from "@/lib/site";

export const alt = `${PLATFORM_NAME} : logiciel de facturation, caisse et gestion de stock pour commerçants`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const [photo, logo] = await Promise.all([
    readFile(join(process.cwd(), "public/images/marche-ziguinchor.jpg"), "base64"),
    readFile(join(process.cwd(), "public/brand/wure-logo-blanc.png"), "base64"),
  ]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "#1f004a" }}>
        <img src={`data:image/jpeg;base64,${photo}`} width={1200} height={630} style={{ position: "absolute", inset: 0, objectFit: "cover", width: 1200, height: 630 }} />
        <div style={{ position: "absolute", inset: 0, display: "flex", background: "linear-gradient(90deg, rgba(31,0,74,0.96) 0%, rgba(31,0,74,0.82) 50%, rgba(31,0,74,0.15) 100%)" }} />
        <div style={{ position: "relative", display: "flex", flexDirection: "column", justifyContent: "center", padding: 72, width: 780 }}>
          <img src={`data:image/png;base64,${logo}`} width={318} height={120} style={{ width: 318, height: 120 }} />
          <div style={{ marginTop: 28, fontSize: 60, fontWeight: 700, lineHeight: 1.05, color: "#fff", letterSpacing: -1.5 }}>
            Facturation, caisse et gestion de stock
          </div>
          <div style={{ marginTop: 22, fontSize: 30, lineHeight: 1.3, color: "rgba(255,255,255,0.85)" }}>
            Pour les commerçants et les PME d&apos;Afrique de l&apos;Ouest. En FCFA, avec Wave et Orange Money.
          </div>
        </div>
      </div>
    ),
    size,
  );
}
