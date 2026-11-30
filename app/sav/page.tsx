import SavBoard, { type SavOrder } from "@/components/sav/SavBoard";
import { PageHeader } from "@/components/ui";
import { floaOf, orderTotals, parisDate, parisToday } from "@/lib/orders/logic";
import { loadDb } from "@/lib/orders/store";
import { getSav } from "@/lib/sav/store";

export const dynamic = "force-dynamic";
export const metadata = { title: "SAV" };

/** Service après-vente : on enregistre la demande du client, puis on fixe un rendez-vous chez lui. */
export default async function SavPage({ searchParams }: { searchParams: Promise<{ bon?: string }> }) {
  const startFrom = ((await searchParams).bon ?? "").slice(0, 40);
  const [sav, db] = await Promise.all([getSav(), loadDb()]);
  // Les bons de commande servent à pré-remplir le client et le produit d'une nouvelle demande.
  const orders: SavOrder[] = db.orders
    // Toutes les commandes, même anciennes ou annulées : un SAV peut concerner une vente de l'an dernier.
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3000)
    .map((order) => ({
      id: order.id,
      number: order.number,
      createdOn: parisDate(order.createdAt),
      state: order.refund ? "Remboursée" : order.status === "cancelled" ? "Annulée" : order.status === "done" ? (order.delivery.mode === "retrait" ? "Retirée" : "Livrée") : "En cours",
      lines: order.lines.map((line) => `${line.quantity} × ${line.name}`),
      customer: { name: order.customer.name, phone: order.customer.phone, email: order.customer.email, address: order.customer.address, postalCode: order.customer.postalCode, city: order.customer.city },
      products: order.lines.map((line) => line.name),
      paid: order.paid,
      floa: floaOf(order).amount,
      total: orderTotals(order).total,
      closed: order.status === "cancelled",
      deliveredOn: order.status === "done" && order.doneAt ? parisDate(order.doneAt) : null,
    }));
  return (
    <>
      <PageHeader title="SAV" subtitle="Retrouvez la commande du client, enregistrez sa demande, puis envoyez le livreur ou donnez rendez-vous au magasin" />
      <SavBoard tickets={sav.tickets} orders={orders} today={parisToday()} startFrom={startFrom} />
    </>
  );
}
