import ClientsBoard from "@/components/clients/ClientsBoard";
import { PageHeader } from "@/components/ui";
import { buildCustomers } from "@/lib/customers";
import { loadDb } from "@/lib/orders/store";
import { getSav } from "@/lib/sav/store";

export const dynamic = "force-dynamic";
export const metadata = { title: "Clients" };

/** Tous les clients, retrouvés à partir des bons de commande et des demandes de SAV. */
export default async function ClientsPage() {
  const [db, sav] = await Promise.all([loadDb(), getSav()]);
  const customers = buildCustomers(db.orders, sav.tickets);
  return (
    <>
      <PageHeader title="Clients" subtitle="Chaque client avec tout son historique : les commandes et les demandes de SAV d'une même personne sont réunies automatiquement" />
      <ClientsBoard
        customers={customers.map((c) => ({ key: c.key, name: c.name, phone: c.phone, email: c.email, city: c.city, postalCode: c.postalCode, otherNames: c.otherNames, orders: c.orders.length, tickets: c.tickets.length, openTickets: c.tickets.filter((t) => t.status === "nouvelle" || t.status === "planifiee").length, spent: c.spent, due: c.due, lastDate: c.lastDate, merged: c.reasons.length > 0, products: [...new Set(c.orders.flatMap((o) => o.lines.map((l) => l.replace(/^\d+ × /, ""))))].join(" ") }))}
      />
    </>
  );
}
