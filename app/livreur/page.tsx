import AutoRefresh from "@/components/AutoRefresh";
import DriverBoard from "@/components/orders/DriverBoard";
import SectionShell from "@/components/orders/SectionShell";
import { isPickup, parisToday } from "@/lib/orders/logic";
import { loadDb } from "@/lib/orders/store";
import { getSav } from "@/lib/sav/store";
import { inTour } from "@/lib/sav/types";
import { DEFAULT_SETTINGS, getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Livreur" };

export default async function DriverPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const today = parisToday();
  const requested = (await searchParams).date;
  const date = requested && /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : today;
  const [{ orders, depot }, sav, settings] = await Promise.all([loadDb(), getSav(), getSettings()]);
  const deliveries = orders.filter((o) => o.scheduledDate === date && !isPickup(o) && o.status !== "cancelled");
  // Passages de SAV chez des clients ce jour-là : ils font partie de la tournée, avec le commentaire du SAV.
  const visits = sav.tickets.filter((ticket) => inTour(ticket, date));
  return (
    <SectionShell companyName={settings.companyName} section="Livreur" nav={[
        { href: "/livreur", label: "Tournée du jour", short: "Tournée", icon: "truck", exact: true },
        { href: "/livreur/planning", label: "Planning", short: "Planning", icon: "calendar" },
      ]}>
      <AutoRefresh />
      <DriverBoard companyName={settings.companyName} date={date} today={today} orders={deliveries} visits={visits} depot={depot} depotAddress={settings.depotAddress.trim() || DEFAULT_SETTINGS.depotAddress} />
    </SectionShell>
  );
}
