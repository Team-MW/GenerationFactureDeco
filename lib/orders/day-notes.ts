import { isPickup, sortKey } from "./logic";
import { renderDeliveryNotes } from "./pdf";
import { loadDb } from "./store";
import { getSettings } from "../settings";

/**
 * Tous les bons d'un jour dans un seul PDF, à la suite (chacun avec son verso), pour les imprimer en une fois.
 *   - `params.date`  : le jour, « AAAA-MM-JJ » ;
 *   - `params.ordre` : identifiants des commandes séparés par des virgules, dans l'ordre voulu (la tournée affichée) ;
 *                      sinon l'heure, puis le code postal ;
 *   - `pickups`      : compter aussi les retraits au magasin (Espace livraison) ou seulement les livraisons (livreur).
 */
export async function dayNotesResponse(params: URLSearchParams, pickups: boolean): Promise<Response> {
  const date = params.get("date") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return new Response("Jour invalide", { status: 400 });
  const wanted = (params.get("ordre") ?? "").split(",").filter(Boolean);
  const rank = (id: string) => (wanted.includes(id) ? wanted.indexOf(id) : wanted.length);
  const orders = (await loadDb()).orders
    .filter((o) => o.scheduledDate === date && o.status !== "cancelled" && (pickups || !isPickup(o)))
    .sort((a, b) => rank(a.id) - rank(b.id) || sortKey(a).localeCompare(sortKey(b)) || (a.customer.postalCode ?? "").localeCompare(b.customer.postalCode ?? ""));
  if (orders.length === 0) return new Response("Aucun bon ce jour-là", { status: 404 });
  const day = date.split("-").reverse().join("-");
  const pdf = await renderDeliveryNotes(orders, await getSettings(), `Bons du ${day.replace(/-/g, "/")}`);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(`Bons du ${day}.pdf`)}`,
      "Cache-Control": "no-store",
    },
  });
}
