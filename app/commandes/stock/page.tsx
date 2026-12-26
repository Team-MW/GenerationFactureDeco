import AutoRefresh from "@/components/AutoRefresh";
import { ArrivalsBanner } from "@/components/orders/ArrivalCheck";
import StockGrid from "@/components/orders/StockGrid";
import { parisToday } from "@/lib/orders/logic";
import { PageHeader } from "@/components/ui";
import { getPricing } from "@/lib/orders/charges";
import { getPhotoIndex } from "@/lib/orders/photos";
import { getTrash } from "@/lib/orders/trash";
import { chargeRate } from "@/lib/orders/pricing";
import { averageMonthlyRevenue } from "@/lib/orders/revenue";
import { stockRows } from "@/lib/orders/stock";
import { loadDb } from "@/lib/orders/store";

export const dynamic = "force-dynamic";
export const metadata = { title: "Stock" };

/** Le stock, vu depuis la gestion des commandes : même tableau que l'espace « Stock » de l'accueil. */
export default async function StockPage() {
  const [db, pricing, photos, trash] = await Promise.all([loadDb(), getPricing(), getPhotoIndex().catch(() => ({})), getTrash().catch(() => [])]);
  const rows = stockRows(db, pricing.transports);
  return (
    <>
      {/* Les quantités saisies par un collègue (inventaire, ventes) apparaissent seules, avec la Valeur à jour. */}
      <AutoRefresh seconds={10} />
      <PageHeader title="Stock" subtitle="Produits et quantités · une entrée de stock sert d'abord les commandes en attente" />
      <ArrivalsBanner transports={pricing.transports} rows={rows} today={parisToday()} />
      <StockGrid trash={trash} feesNote={false} rows={rows} photos={photos} costItems={pricing.costItems} transports={pricing.transports} pricing={pricing} charges={chargeRate(pricing, averageMonthlyRevenue(db.orders).average)} />
    </>
  );
}
