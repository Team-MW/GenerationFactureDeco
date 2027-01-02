import { ClipboardList, Plus, Tent } from "lucide-react";
import Link from "next/link";
import AutoRefresh from "@/components/AutoRefresh";
import OrderList from "@/components/orders/OrderList";
import { PickupsToday } from "@/components/orders/PickupCheck";
import { EmptyState } from "@/components/orders/bits";
import { Card, PageHeader, buttonPrimary, buttonSecondary } from "@/components/ui";
import { isStockComplete, parisToday } from "@/lib/orders/logic";
import { pendingPickup, pickupsUntilToday } from "@/lib/orders/pickups";
import { loadDb } from "@/lib/orders/store";

export const dynamic = "force-dynamic";
export const metadata = { title: "Gestion commandes" };

export default async function OrdersPage() {
  const { orders } = await loadDb();
  const active = orders.filter((o) => o.status === "active");
  const waiting = active.filter((o) => !isStockComplete(o)).length;
  return (
    <>
      <AutoRefresh seconds={30} />
      <PageHeader
        title="Commandes"
        subtitle={orders.length ? `${active.length} en cours · ${active.length - waiting} en stock · ${waiting} en attente de stock` : "Bons de commande et suivi du stock"}
      >
        <Link href="/commandes/evenements" className={buttonSecondary}>
          <Tent size={16} /> Événements
        </Link>
        <Link href="/commandes/nouveau" className={buttonPrimary}>
          <Plus size={16} /> Nouveau bon
        </Link>
      </PageHeader>
      {orders.length === 0 ? (
        <Card>
          <EmptyState icon={<ClipboardList size={26} strokeWidth={1.6} />} title="Aucune commande" text="Créez votre premier bon de commande : les articles et le stock se mettent à jour automatiquement.">
            <Link href="/commandes/nouveau" className={buttonPrimary}>
              <Plus size={16} /> Nouveau bon de commande
            </Link>
          </EmptyState>
        </Card>
      ) : (
        <>
          <PickupsToday pickups={pickupsUntilToday(orders).map(pendingPickup)} today={parisToday()} />
          <OrderList orders={orders} />
        </>
      )}
    </>
  );
}
