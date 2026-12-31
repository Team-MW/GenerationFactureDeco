import { ArrowLeft, Check, CheckCircle2, Download, Hourglass, MapPin, PackageOpen, PenLine, Phone, Users, Wrench } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createSignLink } from "@/app/commandes/actions";
import DocumentDate from "@/components/orders/DocumentDate";
import DiscountToggle from "@/components/orders/DiscountToggle";
import InvoiceButton from "@/components/orders/InvoiceButton";
import InvoiceOptions from "@/components/orders/InvoiceOptions";
import PrintButton from "@/components/orders/PrintButton";
import CustomerEdit from "@/components/orders/CustomerEdit";
import EmailPanel from "@/components/orders/EmailPanel";
import OrderActions, { PaymentControl, PaymentList, RemoveExtraButton } from "@/components/orders/OrderActions";
import OrderEdit, { type EditArticle } from "@/components/orders/OrderEdit";
import SignPrompt from "@/components/orders/SignPrompt";
import { EventBadge, ExpoBadge, HandoverBadge, PreparedBadge, SignedBadge, StageBadge, StockBadge, Warning } from "@/components/orders/bits";
import { Card, CardHeader, buttonSecondary } from "@/components/ui";
import { dateFr, eur } from "@/lib/format";
import { DELIVERY_MODES, SHOPS, articleLabel, bonDate, parisDate, timeLabel, fullAddress, handedOf, isPickup, isStockComplete, orderTotals, parisToday, promoOf, signatureMatches, takenAwayOf } from "@/lib/orders/logic";
import { listEvents } from "@/lib/orders/events";
import { OrderEvent } from "@/components/orders/EventControls";
import { MAIL_CONFIGURED } from "@/lib/mail";
import { currentScope, loadDb, loadDbFresh } from "@/lib/orders/store";

export const dynamic = "force-dynamic";

const when = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ nouveau?: string }> }) {
  const { id } = await params;
  const { nouveau } = await searchParams;
  let db = await loadDb();
  let order = db.orders.find((o) => o.id === id);
  if (!order) {
    db = await loadDbFresh();
    order = db.orders.find((o) => o.id === id);
  }
  if (!order) notFound();
  // Articles du stock qu'on peut ajouter en corrigeant le bon.
  const editArticles: EditArticle[] = order.status === "cancelled" ? [] : db.articles.map((a) => ({ id: a.id, label: articleLabel(a), reference: a.reference, price: a.price, stock: a.stock }));
  const totals = orderTotals(order);
  const mode = DELIVERY_MODES[order.delivery.mode];
  const pickup = isPickup(order);
  const address = fullAddress(order);
  const signature = order.signature;
  // Signé, puis articles ou prix modifiés : le bon signé reste consultable, mais ne correspond plus à la commande.
  const signatureCurrent = signatureMatches(order);

  return (
    <>
      {/* Bon tout juste créé : on rappelle au vendeur de le faire signer avant que le client reparte. */}
      {nouveau === "1" && order.status !== "cancelled" && !signature && order.signToken ? <SignPrompt number={order.number} customer={order.customer.name} href={`/signer/${order.signToken}`} bon={`/api/commandes/${order.id}/bl`} /> : null}
      <Link href="/commandes" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900">
        <ArrowLeft size={16} /> Toutes les commandes
      </Link>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 md:text-2xl">{order.number}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {order.customer.name} · créé le {when(order.createdAt)}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <StageBadge order={order} />
            <StockBadge order={order} />
            <PreparedBadge order={order} />
            <HandoverBadge order={order} />
            <SignedBadge order={order} />
            <EventBadge order={order} />
          </div>
          {order.refund ? (
            <p className="mt-2 max-w-xl rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">
              Commande remboursée le {when(order.refund.at)} : {eur(order.refund.amount)} rendus au client{order.refund.sav ? ` (demande ${order.refund.sav})` : ""}. Elle n&apos;est plus comptée dans les ventes.
              {order.paid - order.refund.amount > 0.005 ? ` ${eur(order.paid - order.refund.amount)} ont été gardés : ils restent comptés dans les encaissements.` : ""}
            </p>
          ) : null}
        </div>
        {/* Téléphone : deux colonnes de boutons de même largeur. Écran large : à la suite. */}
        <div data-boutons-bon className="grid grid-cols-2 gap-2 max-sm:[&>a]:px-2.5 max-sm:[&>button]:px-2.5 sm:flex sm:flex-wrap [&>a]:justify-center [&>button]:justify-center">
          <PrintButton href={`/api/commandes/${order.id}/bl`} label="Imprimer le bon" />
          <OrderEdit order={order} articles={editArticles} />
          <InvoiceButton orderId={order.id} number={order.invoice?.number ?? null} customer={order.customer.name} cancelled={order.status === "cancelled"} />
          <Link href={`/clients/${order.id}`} className={buttonSecondary}>
            <Users size={16} /> Fiche client
          </Link>
          <Link href={`/sav?bon=${encodeURIComponent(order.number)}`} className={buttonSecondary}>
            <Wrench size={16} /> Ouvrir un SAV
          </Link>
          <a href={`/api/commandes/${order.id}/bl?telecharger`} className={buttonSecondary}>
            <Download size={16} /> Télécharger
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="flex flex-col gap-4 xl:col-span-2">
          {order.status !== "cancelled" ? (
            <Card className="p-4 md:p-5">
              {order.status === "active" && order.scheduledDate && !isStockComplete(order) ? (
                <div className="mb-4">
                  <Warning>Une date est fixée et un article n&apos;est pas compté en stock : la commande reste préparable et livrable.</Warning>
                </div>
              ) : null}
              <OrderActions order={order} />
            </Card>
          ) : null}

          <Card className="overflow-hidden">
            <CardHeader title="Articles" />
            <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
              {order.lines.map((line) => {
                // Remise en plusieurs fois : ce qui est déjà parti remplace l'état du stock.
                const gone = order.status === "active" ? handedOf(line) : 0;
                // Livraison : pièces emportées par le client au magasin (retrait direct), le reste est livré.
                const away = order.status === "active" && !pickup ? takenAwayOf(line) : 0;
                const goneWord = pickup ? "Retiré" : away === gone ? "Emporté" : away === 0 ? "Livré" : "Remis";
                const stock =
                  order.status !== "active" ? null : gone >= line.quantity ? (
                    <span data-ligne-remise="tout" className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-medium text-white">
                      <Check size={12} strokeWidth={2.5} /> {goneWord}
                    </span>
                  ) : gone > 0 ? (
                    <span data-ligne-remise="partie" className="inline-flex shrink-0 items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
                      <PackageOpen size={12} /> {goneWord} {gone}/{line.quantity}
                    </span>
                  ) : line.expo ? (
                    <ExpoBadge />
                  ) : line.reserved ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                      <Check size={12} strokeWidth={2.5} /> En stock
                    </span>
                  ) : (
                    <span data-ligne-attente={line.toOrder ? "commander" : "stock"} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                      <Hourglass size={12} /> {line.toOrder ? "À commander" : "En attente"}
                    </span>
                  );
                return (
                  <li key={line.id} className="flex items-center gap-3 px-4 py-3 md:px-5">
                    {/* Téléphone : le nom en entier, l'état du stock dessous. Écran large : tout sur une ligne. */}
                    <div className="min-w-0 flex-1">
                      <div className="break-words text-sm font-medium text-slate-900 sm:truncate">{line.name}</div>
                      <div className="tabular break-words text-xs text-slate-500">
                        {line.reference ? `${line.reference} · ` : ""}
                        {line.quantity} × {promoOf(line) ? <span data-prix-barre className="mr-1 line-through">{eur(promoOf(line)!)}</span> : null}
                        {eur(line.unitPrice)}
                        {promoOf(line) ? <span data-promo className="ml-2 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">Promotion</span> : null}
                      </div>
                      {stock ? <div className="mt-1.5 sm:hidden">{stock}</div> : null}
                    </div>
                    {stock ? <div className="hidden shrink-0 sm:block">{stock}</div> : null}
                    <div className="tabular shrink-0 text-right text-sm font-semibold text-slate-900 sm:w-24">{eur(line.unitPrice * line.quantity)}</div>
                  </li>
                );
              })}
              <li className="flex items-center gap-3 px-4 py-3 md:px-5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-slate-900">{mode.label}</div>
                  <div className="tabular text-xs text-slate-500">
                    {pickup
                      ? "Sans frais"
                      : order.delivery.offered
                        ? `Offerte (valeur ${eur(Math.max(0, order.delivery.basePrice + order.delivery.adjustment))})`
                        : order.delivery.adjustment > 0
                          ? `${eur(order.delivery.basePrice)} + supplément ${eur(order.delivery.adjustment)}`
                          : order.delivery.adjustment < 0
                            ? `${eur(order.delivery.basePrice)} − remise ${eur(-order.delivery.adjustment)}`
                            : "Tarif de base"}
                  </div>
                </div>
                <div className="tabular w-24 shrink-0 text-right text-sm font-semibold text-slate-900">
                  {!pickup && order.delivery.offered ? "Offerte" : eur(totals.delivery)}
                </div>
              </li>
              {order.extras.map((extra) => (
                <li key={extra.id} className="flex items-center gap-3 px-4 py-3 md:px-5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-slate-900">{extra.label}</div>
                    <div className="tabular text-xs text-slate-500">Prestation ajoutée le {when(extra.at)}</div>
                  </div>
                  {order.status === "active" ? <RemoveExtraButton orderId={order.id} extraId={extra.id} label={extra.label} /> : null}
                  <div className="tabular w-24 shrink-0 text-right text-sm font-semibold text-slate-900">{eur(extra.amount)}</div>
                </li>
              ))}
            </ul>
            <dl className="tabular flex flex-col gap-1.5 border-t border-slate-200 bg-slate-50 px-4 py-4 text-sm md:px-5">
              <div className="flex justify-between">
                <dt className="text-slate-500">Articles</dt>
                <dd>{eur(totals.subtotal)}</dd>
              </div>
              {totals.discount > 0 ? (
                <div className="flex justify-between">
                  <dt className="text-slate-500">Réduction{order.discount.type === "percent" ? ` (${order.discount.value} %)` : ""}</dt>
                  <dd>− {eur(totals.discount)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between">
                <dt className="text-slate-500">Livraison</dt>
                <dd>{!pickup && order.delivery.offered ? "Offerte" : eur(totals.delivery)}</dd>
              </div>
              {totals.extras > 0 ? (
                <div className="flex justify-between">
                  <dt className="text-slate-500">Prestations ajoutées</dt>
                  <dd>{eur(totals.extras)}</dd>
                </div>
              ) : null}
              <div className="mt-1 flex items-baseline justify-between border-t border-slate-200 pt-2">
                <dt className="font-semibold text-slate-900">Total TTC</dt>
                <dd className="text-lg font-semibold text-slate-900">{eur(totals.total)}</dd>
              </div>
            </dl>
          </Card>

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-4 pt-4 md:px-5">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900">Bon de commande</h2>
                <p className="mt-0.5 text-xs text-slate-500">Généré automatiquement · recto commande, verso conditions générales</p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <PrintButton href={`/api/commandes/${order.id}/bl`} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-900 underline underline-offset-4 disabled:opacity-50" />
                <a href={`/api/commandes/${order.id}/bl`} target="_blank" rel="noreferrer" className="text-sm font-medium text-slate-900 underline underline-offset-4">
                  Ouvrir en grand
                </a>
              </div>
            </div>
            <iframe key={order.history.length} src={`/api/commandes/${order.id}/bl?v=${order.history.length}#view=FitH&toolbar=1`} title={`Bon de commande ${order.number}`} className="mt-3 h-[640px] w-full border-t border-slate-100 bg-slate-100" />
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card className="p-4 md:p-5">
            <h2 className="text-sm font-semibold text-slate-900">Client</h2>
            <div className="mt-3 text-sm font-medium text-slate-900">{order.customer.name}</div>
            {order.customer.phone ? (
              <a href={`tel:${order.customer.phone.replace(/\s/g, "")}`} className="mt-1.5 flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900">
                <Phone size={15} className="text-slate-400" /> {order.customer.phone}
              </a>
            ) : null}
            {address ? (
              <div className="mt-1.5 flex items-start gap-2 text-sm text-slate-600">
                <MapPin size={15} className="mt-0.5 shrink-0 text-slate-400" /> {address}
              </div>
            ) : !pickup && order.status === "active" ? (
              <div data-adresse-manquante className="mt-1.5 flex items-start gap-2 rounded-lg bg-amber-50 px-2.5 py-2 text-sm text-amber-900">
                <MapPin size={15} className="mt-0.5 shrink-0" /> Adresse de livraison à compléter avant la livraison
              </div>
            ) : null}
            {order.customer.email ? <div className="mt-1.5 break-all text-sm text-slate-600">{order.customer.email}</div> : null}
            {order.customer.notes ? <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">{order.customer.notes}</p> : null}
            {order.status === "cancelled" ? null : <CustomerEdit order={order} />}
            <dl className="mt-4 border-t border-slate-100 pt-3 text-sm">
              <dt className="text-xs text-slate-500">{pickup ? "Retrait" : "Livraison"}</dt>
              <dd className="font-medium text-slate-900">
                {order.scheduledDate ? `${dateFr(order.scheduledDate)} · ${timeLabel(order)}` : "À programmer"}
              </dd>
              <dt className="mt-2 text-xs text-slate-500">Magasin</dt>
              <dd className="font-medium text-slate-900">{SHOPS[order.shop].label}</dd>
              {order.observations ? (
                <>
                  <dt className="mt-2 text-xs text-slate-500">Observations et délais</dt>
                  <dd className="text-slate-900">{order.observations}</dd>
                </>
              ) : null}
            </dl>
          </Card>

          {order.status !== "cancelled" ? (
            <Card className="p-4 md:p-5">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">Signature du client</h2>
              {signature ? (
                <>
                  <div className="flex items-center gap-2 text-sm font-medium text-emerald-700">
                    <CheckCircle2 size={17} /> Bon signé le {when(signature.at)}
                  </div>
                  <svg viewBox="0 0 600 200" role="img" aria-label="Signature du client" className="palette-keep mt-3 w-full rounded-lg border border-slate-200 bg-white">
                    <path d={signature.path} fill="none" stroke="#0f172a" strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  {!signatureCurrent ? (
                    <div className="mt-3">
                      <Warning>La commande a été modifiée après la signature : le bon signé est celui d&apos;avant la modification. Le lien de signature permet au client de signer la nouvelle version.</Warning>
                    </div>
                  ) : null}
                  <a href={`/api/commandes/${order.id}/bl?signe&telecharger`} className={`${buttonSecondary} mt-3 w-full justify-center`}>
                    <Download size={16} /> Télécharger le bon signé
                  </a>
                </>
              ) : (
                <p className="text-sm text-slate-600">Pas encore signé. Le lien de signature est envoyé au client dans l&apos;e-mail du bon de commande.</p>
              )}
              {signature && signatureCurrent ? null : order.signToken ? (
                <a href={`/signer/${order.signToken}`} target="_blank" rel="noreferrer" className={`${buttonSecondary} mt-3 w-full justify-center`}>
                  <PenLine size={16} /> Faire signer sur cet écran
                </a>
              ) : (
                <form action={createSignLink.bind(null, order.id)}>
                  <button type="submit" className={`${buttonSecondary} mt-3 w-full justify-center`}>
                    <PenLine size={16} /> Créer le lien de signature
                  </button>
                </form>
              )}
            </Card>
          ) : null}

          <Card className="p-4 md:p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">E-mails au client</h2>
            <EmailPanel key={order.customer.email} order={order} configured={MAIL_CONFIGURED} testMode={(await currentScope()) === "test"} />
          </Card>

          <Card className="p-4 md:p-5">
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Paiement</h2>
            <PaymentControl order={order} />
            <PaymentList order={order} labels={order.payments.map((payment) => when(payment.at))} />
          </Card>

          {order.status !== "cancelled" ? (
            <Card className="p-4 md:p-5">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">Bon de commande</h2>
              <div className="flex flex-col gap-4">
                <DocumentDate orderId={order.id} kind="bon" value={bonDate(order)} today={parisToday()} />
                {totals.discount > 0 ? <DiscountToggle orderId={order.id} hidden={Boolean(order.hideDiscount)} /> : null}
                <OrderEvent orderId={order.id} value={order.event ?? ""} events={listEvents(db.orders).map((e) => e.name)} />
              </div>
            </Card>
          ) : null}

          {order.invoice ? (
            <Card className="p-4 md:p-5">
              <h2 className="mb-3 text-sm font-semibold text-slate-900">Facture {order.invoice.number}</h2>
              <div className="mb-4">
                <DocumentDate orderId={order.id} kind="facture" value={parisDate(order.invoice.at)} today={parisToday()} />
              </div>
              <InvoiceOptions order={order} hasDiscount={totals.discount > 0} today={parisToday()} />
            </Card>
          ) : null}

          <Card className="p-4 md:p-5">
            <h2 className="text-sm font-semibold text-slate-900">Historique</h2>
            <ol className="mt-3 flex flex-col gap-3">
              {[...order.history].reverse().map((entry, index) => (
                <li key={index} className="flex gap-3 text-sm">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-slate-300" />
                  <span>
                    <span className="block text-slate-900">{entry.text}</span>
                    <span className="tabular text-xs text-slate-500">
                      {when(entry.at)}
                      {entry.by ? <span data-fait-par> · par {entry.by}</span> : null}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}
