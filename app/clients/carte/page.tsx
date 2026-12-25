import CustomerMapPanel from "@/components/clients/CustomerMapPanel";
import { PageHeader } from "@/components/ui";
import { customerMap, topCities } from "@/lib/campaigns/map";
import { getPlaces } from "@/lib/campaigns/store";
import { buildCustomers } from "@/lib/customers";
import { loadDb } from "@/lib/orders/store";
import { getSav } from "@/lib/sav/store";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
// La recherche des adresses pas encore placées peut durer quelques dizaines de secondes.
export const maxDuration = 60;
export const metadata = { title: "Carte des clients" };

/**
 * Carte de la clientèle : un point par client. Elle est refaite à chaque ouverture à partir des bons de commande :
 * un nouveau client (nouveau bon) y apparaît tout seul, sans rien avoir à faire.
 */
export default async function CustomerMapPage() {
  const [db, sav, places, settings] = await Promise.all([loadDb(), getSav(), getPlaces(), getSettings()]);
  const customers = buildCustomers(db.orders, sav.tickets);
  const map = customerMap(customers, db.orders, places);
  return (
    <>
      <PageHeader title="Carte des clients" subtitle="Où habitent vos clients · elle se complète toute seule à chaque nouveau bon de commande" />
      <CustomerMapPanel company={settings.companyName} map={{ points: map.points, missing: map.missing.length, unplaced: map.unplaced, total: map.total }} cities={topCities(customers)} shop={db.depot ? { lat: db.depot.lat, lon: db.depot.lon } : null} />
    </>
  );
}
