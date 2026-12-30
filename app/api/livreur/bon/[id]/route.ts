import { isPickup } from "@/lib/orders/logic";
import { renderDeliveryNote } from "@/lib/orders/pdf";
import { loadDb, loadDbFresh } from "@/lib/orders/store";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/**
 * Le bon d'une livraison, pour le livreur (espace « Livreur », voir lib/roles.ts) : le même PDF que dans la gestion des
 * commandes, mais seulement pour une livraison programmée (pas un retrait au magasin, pas une commande annulée).
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = (await loadDb()).orders.find((o) => o.id === id) ?? (await loadDbFresh()).orders.find((o) => o.id === id);
  if (!order || order.status === "cancelled" || isPickup(order) || !order.scheduledDate) return new Response("Livraison introuvable", { status: 404 });
  const pdf = await renderDeliveryNote(order, await getSettings());
  const name = encodeURIComponent(`${order.number} - ${order.customer.name.replace(/[\\/:*?"<>|]/g, " ")}.pdf`);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${new URL(request.url).searchParams.has("telecharger") ? "attachment" : "inline"}; filename*=UTF-8''${name}`,
      "Cache-Control": "no-store",
    },
  });
}
