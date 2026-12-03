import { renderInvoice } from "@/lib/orders/pdf";
import { loadDb, loadDbFresh } from "@/lib/orders/store";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** La facture d'une commande en PDF. Elle doit d'abord avoir été générée (bouton de la fiche ou case à la création). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const order = (await loadDb()).orders.find((o) => o.id === id) ?? (await loadDbFresh()).orders.find((o) => o.id === id);
  if (!order) return new Response("Commande introuvable", { status: 404 });
  if (!order.invoice) return new Response("Aucune facture n'a encore été générée pour cette commande.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const pdf = await renderInvoice(order, await getSettings());
  const name = encodeURIComponent(`Facture ${order.invoice.number} - ${order.customer.name.replace(/[\\/:*?"<>|]/g, " ")}.pdf`);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${new URL(request.url).searchParams.has("telecharger") ? "attachment" : "inline"}; filename*=UTF-8''${name}`,
      "Cache-Control": "no-store",
    },
  });
}
