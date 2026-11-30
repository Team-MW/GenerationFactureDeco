import { ArrowLeft, FilePlus2, Mail, MapPin, MessageCircle, Phone, Wrench } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, PageHeader, buttonPrimary, buttonSecondary } from "@/components/ui";
import { REASON_LABEL, buildCustomers } from "@/lib/customers";
import { dateFr, eur } from "@/lib/format";
import { loadDb } from "@/lib/orders/store";
import { getSav } from "@/lib/sav/store";
import { SAV_KINDS, SAV_STATUS } from "@/lib/sav/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Fiche client" };

const STATE_STYLE: Record<string, string> = { "En cours": "bg-sky-50 text-sky-700", Livrée: "bg-emerald-50 text-emerald-700", Retirée: "bg-emerald-50 text-emerald-700", Annulée: "bg-slate-100 text-slate-600", Remboursée: "bg-slate-900 text-white" };

/** Fiche d'un client : ses coordonnées, ses chiffres, toutes ses commandes et ses demandes de SAV. */
export default async function ClientPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const [db, sav] = await Promise.all([loadDb(), getSav()]);
  const customers = buildCustomers(db.orders, sav.tickets);
  // L'adresse de la fiche est celle de son plus ancien enregistrement ; on accepte aussi l'identifiant de n'importe
  // laquelle de ses commandes (lien « fiche client » depuis un bon).
  const customer = customers.find((c) => c.key === key) ?? customers.find((c) => c.orders.some((o) => o.id === key));
  if (!customer) notFound();
  const address = [customer.address, [customer.postalCode, customer.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const counted = customer.orders.filter((o) => o.counted);
  const whatsapp = customer.phone.startsWith("+") ? customer.phone.replace(/\D/g, "") : `33${customer.phone.replace(/\D/g, "").slice(1)}`;
  return (
    <>
      <Link href="/clients" className="mb-3 inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft size={15} /> Tous les clients
      </Link>
      <PageHeader title={customer.name} subtitle={`Client depuis le ${dateFr(customer.firstDate)} · dernière activité le ${dateFr(customer.lastDate)}`}>
        <Link href={`/commandes/nouveau?client=${customer.key}`} className={buttonPrimary}>
          <FilePlus2 size={16} /> Nouveau bon pour ce client
        </Link>
      </PageHeader>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Commandes", String(customer.orders.length), counted.length === customer.orders.length ? "aucune annulée" : `dont ${customer.orders.length - counted.length} annulée${customer.orders.length - counted.length > 1 ? "s" : ""} ou remboursée${customer.orders.length - counted.length > 1 ? "s" : ""}`],
          ["Total acheté", eur(customer.spent), counted.length ? `panier moyen ${eur(customer.spent / counted.length)}` : "aucune commande comptée"],
          ["Reste à payer", eur(customer.due), customer.due > 0 ? "sur ses commandes non soldées" : "rien à encaisser"],
          ["Demandes de SAV", String(customer.tickets.length), customer.tickets.some((t) => t.status === "nouvelle" || t.status === "planifiee") ? "dont une en cours" : "aucune en cours"],
        ].map(([label, value, hint]) => (
          <Card key={label} className="px-4 py-3">
            <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</div>
            <div className={`tabular mt-1 text-xl font-semibold ${label === "Reste à payer" && customer.due > 0 ? "text-amber-700" : "text-slate-900"}`}>{value}</div>
            <div className="mt-0.5 text-xs text-slate-500">{hint}</div>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Card className="p-4 sm:p-5 xl:col-span-1">
          <h2 className="text-sm font-semibold text-slate-900">Coordonnées</h2>
          <div className="mt-3 space-y-2 text-sm">
            {customer.phone ? (
              <div className="flex items-center gap-2 font-medium text-slate-900">
                <Phone size={15} className="shrink-0 text-slate-500" /> <span className="tabular">{customer.phone}</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-slate-500">
                <Phone size={15} /> Téléphone non renseigné
              </div>
            )}
            {customer.email ? (
              <a href={`mailto:${customer.email}`} className="flex items-center gap-2 text-slate-700 underline decoration-slate-300 underline-offset-4">
                <Mail size={15} className="shrink-0 text-slate-500" /> {customer.email}
              </a>
            ) : null}
            {address ? (
              <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`} target="_blank" rel="noreferrer" className="flex items-start gap-2 text-slate-700 underline decoration-slate-300 underline-offset-4">
                <MapPin size={15} className="mt-0.5 shrink-0 text-slate-500" /> {address}
              </a>
            ) : (
              <div className="flex items-center gap-2 text-slate-500">
                <MapPin size={15} /> Adresse non renseignée
              </div>
            )}
            {customer.notes ? <p className="pl-[23px] text-xs text-slate-500">Note de livraison : {customer.notes}</p> : null}
          </div>
          {customer.phone ? (
            <div className="mt-4 grid grid-cols-2 gap-2">
              <a href={`tel:${customer.phone.replace(/[^\d+]/g, "")}`} className={`${buttonPrimary} justify-center py-2.5`}>
                <Phone size={16} /> Appeler
              </a>
              <a href={`https://wa.me/${whatsapp}`} target="_blank" rel="noreferrer" className={`${buttonSecondary} justify-center`}>
                <MessageCircle size={16} /> WhatsApp
              </a>
            </div>
          ) : null}
          {customer.otherNames.length || customer.otherPhones.length || customer.otherEmails.length ? (
            <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-600">
              <div className="font-semibold uppercase tracking-wide text-slate-500">Aussi enregistré sous</div>
              <ul className="mt-1 list-inside list-disc">
                {[...customer.otherNames, ...customer.otherPhones, ...customer.otherEmails].map((value) => (
                  <li key={value}>{value}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {customer.reasons.length ? <p className="mt-3 text-xs text-slate-500">Plusieurs enregistrements réunis sur cette fiche : {customer.reasons.map((r) => REASON_LABEL[r]).join(", ")}.</p> : null}
        </Card>

        <div className="flex flex-col gap-4 xl:col-span-2">
          <Card className="overflow-hidden">
            <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900 sm:px-5">Commandes ({customer.orders.length})</h2>
            {customer.orders.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500">Aucun bon de commande : ce client n&apos;est connu que par une demande de SAV.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {customer.orders.map((order) => (
                  <li key={order.id}>
                    <Link href={`/commandes/${order.id}`} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-4 py-3 hover:bg-slate-50/70 sm:px-5">
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-slate-900">{order.number}</span>
                          <span className="text-xs text-slate-500">{dateFr(order.date)}</span>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATE_STYLE[order.state] ?? "bg-slate-100 text-slate-700"}`}>{order.state}</span>
                        </span>
                        <span className="mt-0.5 block text-sm text-slate-600">{order.lines.join(", ")}</span>
                      </span>
                      <span className="tabular text-right">
                        <span className={`block font-semibold ${order.counted ? "text-slate-900" : "text-slate-400 line-through"}`}>{eur(order.total)}</span>
                        {order.counted && order.total - order.paid > 0.01 ? <span className="block text-xs text-amber-700">reste {eur(order.total - order.paid)}</span> : order.counted ? <span className="block text-xs text-emerald-700">payée</span> : null}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5">
              <h2 className="text-sm font-semibold text-slate-900">Demandes de SAV ({customer.tickets.length})</h2>
              {customer.orders[0] ? (
                <Link href={`/sav?bon=${encodeURIComponent(customer.orders[0].number)}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 underline-offset-2 hover:underline">
                  <Wrench size={14} /> Ouvrir un SAV
                </Link>
              ) : null}
            </div>
            {customer.tickets.length === 0 ? (
              <p className="px-5 py-6 text-center text-sm text-slate-500">Aucune demande de SAV.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {customer.tickets.map((ticket) => (
                  <li key={ticket.id} className="px-4 py-3 sm:px-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-900">{ticket.number}</span>
                      <span className="text-xs text-slate-500">{dateFr(ticket.date)}</span>
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${SAV_STATUS[ticket.status].style}`}>{SAV_STATUS[ticket.status].label}</span>
                    </div>
                    <p className="mt-0.5 text-sm text-slate-600">
                      {SAV_KINDS[ticket.kind]}
                      {ticket.product ? ` · ${ticket.product}` : ""} · {ticket.problem}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
