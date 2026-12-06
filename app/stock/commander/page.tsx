import SupplierOrders from "@/components/orders/SupplierOrders";
import { PageHeader } from "@/components/ui";
import { parisToday } from "@/lib/orders/logic";
import { stockRows, waitersByArticle } from "@/lib/orders/stock";
import { loadDb } from "@/lib/orders/store";
import { getPricing } from "@/lib/orders/charges";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "À commander" };

/** Articles vendus à des clients mais absents du stock : à commander au fournisseur, puis à réceptionner. */
export default async function SupplierOrdersPage() {
  const [db, settings, pricing] = await Promise.all([loadDb(), getSettings(), getPricing()]);
  const all = stockRows(db, pricing.transports);
  const rows = all.filter((row) => row.waiting > 0 || row.onOrder > 0 || row.incoming > 0);
  // Tous les produits, en version courte : pour en choisir un quand on note un arrivage.
  const catalog = all.map((row) => ({ id: row.id, name: row.name, dimensions: row.dimensions, color: row.color, supplier: row.supplier, reference: row.reference, category: row.category }));
  return (
    <>
      <PageHeader title="À commander" subtitle="Les articles vendus qui ne sont pas en stock, classés par fournisseur, avec leurs références" />
      <SupplierOrders rows={rows} waiters={waitersByArticle(db)} companyName={settings.companyName} today={parisToday()} arrivals={pricing.transports.filter((t) => t.expected)} catalog={catalog} />
    </>
  );
}
