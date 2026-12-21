import { requireUser, jsonError, HttpError } from "@/lib/server/supabase-server";
import { reconcileWavePayment, reconcileFedapayPayment } from "@/lib/server/billing";
import { waveConfigured } from "@/lib/server/wave";
import { fedapayConfigured } from "@/lib/server/fedapay";

/**
 * Au retour de la page de paiement (Wave ou FedaPay), le navigateur demande l'état de son paiement.
 * Si le webhook n'est pas encore arrivé, on interroge le prestataire directement (rattrapage).
 */
export async function GET(request: Request) {
  try {
    const { client } = await requireUser(request);
    const id = new URL(request.url).searchParams.get("id") ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, "Paiement invalide.");

    // Lecture avec les droits de l'utilisateur : seule son entreprise est visible.
    const { data: pay } = await client
      .from("payments")
      .select("id, status, provider, provider_ref, plan, billing_cycle, amount, period_end")
      .eq("id", id)
      .maybeSingle();
    if (!pay) throw new HttpError(404, "Paiement introuvable.");

    let status = pay.status as string;
    if (status === "en_attente" && pay.provider === "wave" && pay.provider_ref && waveConfigured()) {
      status = await reconcileWavePayment(pay.id, pay.provider_ref);
    } else if (status === "en_attente" && pay.provider === "fedapay" && pay.provider_ref && fedapayConfigured()) {
      status = await reconcileFedapayPayment(pay.id, pay.provider_ref);
    }

    const { data: fresh } = await client.from("payments").select("status, period_end, plan, amount").eq("id", id).maybeSingle();
    return Response.json({ status: fresh?.status ?? status, period_end: fresh?.period_end ?? null, plan: pay.plan, amount: pay.amount });
  } catch (err) {
    return jsonError(err);
  }
}
