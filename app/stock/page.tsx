import AutoRefresh from "@/components/AutoRefresh";
import StockGrid from "@/components/orders/StockGrid";
import { PageHeader } from "@/components/ui";
import { getPricing } from "@/lib/orders/charges";
import { chargeRate } from "@/lib/orders/pricing";
import { averageMonthlyRevenue } from "@/lib/orders/revenue";
import { stockRows } from "@/lib/orders/stock";
import { loadDb } from "@/lib/orders/store";

export const dynamic = "force-dynamic";
export const metadata = { title: "Stock" };

/** Tout le stock dans un seul grand tableau : recherche, filtres, ajout de produits, entrées et sorties. */
export default async function StockPage() {
  const [db, pricing] = await Promise.all([loadDb(), getPricing()]);
  const rows = stockRows(db, pricing.transports);
  return (
    <>
      <AutoRefresh />
      <PageHeader title="Stock" subtitle="Produits et quantités · une entrée de stock sert d'abord les commandes en attente" />
      <StockGrid rows={rows} costItems={pricing.costItems} transports={pricing.transports} pricing={pricing} charges={chargeRate(pricing, averageMonthlyRevenue(db.orders).average)} />
    </>
  );
}
