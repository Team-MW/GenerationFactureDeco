import { pendingPickup, pickupsToConfirm } from "@/lib/orders/pickups";
import { loadDb } from "@/lib/orders/store";

export const dynamic = "force-dynamic";

/** Retraits dont le moment prévu est passé et que personne n'a encore confirmés (fenêtre « bien retiré ? »). */
export async function GET() {
  const { orders } = await loadDb();
  return Response.json({ due: pickupsToConfirm(orders).map(pendingPickup) }, { headers: { "Cache-Control": "no-store" } });
}
