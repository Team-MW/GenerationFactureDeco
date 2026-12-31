import { Plus, Tent } from "lucide-react";
import Link from "next/link";
import AutoRefresh from "@/components/AutoRefresh";
import { RenameEvent } from "@/components/orders/EventControls";
import OrderList from "@/components/orders/OrderList";
import { EmptyState } from "@/components/orders/bits";
import { Card, PageHeader, buttonPrimary } from "@/components/ui";
import { eur } from "@/lib/format";
import { DEFAULT_EVENT, listEvents, sameEvent } from "@/lib/orders/events";
import { orderBalance } from "@/lib/orders/logic";
import { loadDb } from "@/lib/orders/store";
import { canOpen } from "@/lib/roles";
import { currentAccess } from "@/lib/roles-server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Événements" };

export default async function EventsPage({ searchParams }: { searchParams: Promise<{ nom?: string }> }) {
  const [{ orders }, { nom }, access] = await Promise.all([loadDb(), searchParams, currentAccess()]);
  const events = listEvents(orders);
  const current = events.find((e) => sameEvent(e.name, nom)) ?? events[0];
  const create = (
    <Link href={`/commandes/nouveau?evenement=${encodeURIComponent(current?.name ?? DEFAULT_EVENT)}`} data-nouveau-evenement className={buttonPrimary}>
      <Plus size={16} /> Nouveau bon événement
    </Link>
  );
  // Une commande annulée ou remboursée n'est pas une vente.
  const sold = (current?.orders ?? []).filter((o) => o.status !== "cancelled" && !o.refund).map((o) => orderBalance(o));
  const sum = (key: "total" | "paid" | "rest") => eur(sold.reduce((total, b) => total + b[key], 0));
  // Les montants cumulés sont réservés à ceux qui voient le chiffre d'affaires.
  const figures = [{ label: "Bons", value: String(sold.length) }, ...(canOpen(access, "/commandes/ventes") ? [{ label: "Ventes", value: sum("total") }, { label: "Encaissé", value: sum("paid") }, { label: "Reste à payer", value: sum("rest") }] : [])];
  return (
    <>
      <AutoRefresh seconds={30} />
      <PageHeader title="Événements" subtitle="Les bons pris sur les salons, foires et expos">
        {create}
      </PageHeader>
      {!current ? (
        <Card>
          <EmptyState icon={<Tent size={26} strokeWidth={1.6} />} title="Aucun bon d'événement" text={`Créez le premier bon : il sera rangé ici, dans « ${DEFAULT_EVENT} ». Le nom se change sur le bon.`}>
            {create}
          </EmptyState>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {events.length > 1 ? (
            <div data-evenements className="-mx-1 flex gap-1 overflow-x-auto px-1">
              {events.map((e) => (
                <Link key={e.name} href={`/commandes/evenements?nom=${encodeURIComponent(e.name)}`} aria-current={e === current ? "page" : undefined} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium transition ${e === current ? "bg-black text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                  {e.name} <span className={e === current ? "text-neutral-400" : "text-slate-400"}>{e.orders.length}</span>
                </Link>
              ))}
            </div>
          ) : null}
          <Card className="p-4 md:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-slate-900">{current.name}</h2>
              <RenameEvent key={current.name} name={current.name} />
            </div>
            <dl data-chiffres className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {figures.map((f) => (
                <div key={f.label}>
                  <dt className="text-xs text-slate-500">{f.label}</dt>
                  <dd className="tabular mt-0.5 text-lg font-semibold text-slate-900">{f.value}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <OrderList key={current.name} orders={current.orders} start="toutes" />
        </div>
      )}
    </>
  );
}
