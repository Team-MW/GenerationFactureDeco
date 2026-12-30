"use client";

import { Banknote, Check, ChevronLeft, ChevronRight, Loader2, MapPin, MessageSquareText, Navigation, Phone, Plus, Route, Truck, Undo2, Wrench } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import PrintButton from "./PrintButton";
import { addExtra, collectPayment, completeOrder, locateAddress, locateDeliveries } from "@/app/commandes/actions";
import { completeSavVisit, failSavVisit, locateSavVisits } from "@/app/sav/actions";
import { SAV_KINDS, savAddress, type SavTicket } from "@/lib/sav/types";
import { toast } from "@/lib/client";
import { eur } from "@/lib/format";
import { DELIVERY_MODES, PAYMENT_METHODS, methodLabel, shopName, addDays, dayLabel, fullAddress, handedOf, hourLabel, orderBalance, parisDate, piecesText, sortKey, takenAwayOf, timeLabel } from "@/lib/orders/logic";
import { solveOpenPath, solveRoundTrip } from "@/lib/orders/tour";
import type { Depot, Order, PaymentMethod } from "@/lib/orders/types";
import { Card, buttonPrimary, buttonSecondary } from "../ui";
import { useAction } from "./OrderActions";
import { confirmDialog } from "../ConfirmDialog";
import { EmptyState, inputClass } from "./bits";
import type { MapPoint } from "./RouteMap";

const RouteMap = dynamic(() => import("./RouteMap"), { ssr: false, loading: () => <div className="h-72 w-full animate-pulse bg-slate-100 md:h-full md:min-h-[520px]" /> });

/** Un arrêt de la tournée : une livraison, ou un passage de SAV chez un client. */
type TourStop = { id: string; geo: { lat: number; lon: number } | null; done: boolean; name: string; address: string; moment: string; key: string } & ({ kind: "order"; order: Order } | { kind: "sav"; ticket: SavTicket });

const momentLabel = (moment: string) => (moment === "matin" ? "Matin" : moment === "apres-midi" ? "Après-midi" : moment ? hourLabel(moment) : "Journée");
/** Lien Waze : en guidage direct avec les coordonnées quand l'adresse est placée sur la carte, sinon avec l'adresse écrite. */
const wazeOf = (stop: Pick<TourStop, "geo" | "address">) => (stop.geo ? `https://waze.com/ul?ll=${stop.geo.lat}%2C${stop.geo.lon}&navigate=yes` : `https://waze.com/ul?q=${encodeURIComponent(stop.address)}&navigate=yes`);

interface Trip {
  /** Identifiants des arrêts dans l'ordre de passage. */
  order: string[];
  line: [number, number][];
  distanceKm: number;
  minutes: number;
  /** true = ordre garanti le plus rapide ; false = très bonne solution approchée (beaucoup d'arrêts). */
  exact: boolean;
}

const OSRM = "https://router.project-osrm.org";

/**
 * Calcule la meilleure tournée :
 * 1. le service OSRM donne les temps de route réels entre tous les points (seules les coordonnées sont envoyées) ;
 * 2. l'ordre de passage est calculé ici, de façon exacte jusqu'à 14 arrêts ;
 * 3. OSRM trace ensuite le trajet dans cet ordre, avec la distance et la durée.
 */
async function computeTrip(depot: Depot | null, stops: TourStop[]): Promise<Trip | null> {
  const located = stops.filter((o) => o.geo);
  const points = [...(depot ? [{ id: "depot", lat: depot.lat, lon: depot.lon }] : []), ...located.map((o) => ({ id: o.id, lat: o.geo!.lat, lon: o.geo!.lon }))];
  if (points.length < 2) return null;
  const coords = (list: typeof points) => list.map((p) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`).join(";");

  const tableResponse = await fetch(`${OSRM}/table/v1/driving/${coords(points)}?annotations=duration`);
  if (!tableResponse.ok) return null;
  const durations: (number | null)[][] | undefined = (await tableResponse.json()).durations;
  if (!durations) return null;
  // Un trajet impossible (adresse isolée du réseau routier) est compté comme très long plutôt qu'ignoré.
  const cost = durations.map((row) => row.map((v) => (v == null ? 1e7 : v)));

  const solved = depot ? solveRoundTrip(cost) : solveOpenPath(cost);
  const ordered = solved.order.map((i) => points[i]);
  const path = depot ? [points[0], ...ordered, points[0]] : ordered;

  const routeResponse = await fetch(`${OSRM}/route/v1/driving/${coords(path)}?overview=full&geometries=geojson`);
  if (!routeResponse.ok) return null;
  const route = (await routeResponse.json()).routes?.[0];
  if (!route) return null;
  return {
    order: ordered.map((p) => p.id),
    line: (route.geometry.coordinates as [number, number][]).map(([lon, lat]) => [lat, lon]),
    distanceKm: route.distance / 1000,
    minutes: Math.round(route.duration / 60),
    exact: solved.exact,
  };
}

const num = (s: string) => Number(String(s).replace(",", ".")) || 0;

/** Encaissement sur place : reste à payer, règlement reçu, prestation ajoutée. */
function Cashbox({ order }: { order: Order }) {
  const { pending, run } = useAction();
  const balance = orderBalance(order);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("especes");
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState("");
  const [price, setPrice] = useState("");
  const collected = order.payments.filter((p) => p.by === "livreur");
  const value = amount === "" ? balance.rest : num(amount);

  return (
    <div className="mt-3 rounded-lg border border-slate-200 p-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm font-medium text-slate-700">{balance.settled ? "Commande payée" : "À encaisser"}</span>
        <span className={`tabular text-lg font-semibold ${balance.settled ? "text-emerald-700" : "text-slate-900"}`}>{balance.settled ? "0,00 €" : eur(balance.rest)}</span>
      </div>
      <div className="tabular mt-0.5 text-xs text-slate-500">
        Total {eur(balance.total)} · déjà réglé {eur(balance.paid)}
      </div>

      {order.extras.length > 0 ? (
        <ul className="tabular mt-2 flex flex-col gap-1 border-t border-slate-100 pt-2 text-sm text-slate-700">
          {order.extras.map((extra) => (
            <li key={extra.id} className="flex justify-between gap-3">
              <span className="min-w-0 truncate">+ {extra.label}</span>
              <span className="shrink-0 font-medium">{eur(extra.amount)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {collected.length > 0 ? (
        <ul className="tabular mt-2 flex flex-col gap-1 border-t border-slate-100 pt-2 text-sm text-emerald-800">
          {collected.map((payment, index) => (
            <li key={index} className="flex justify-between gap-3">
              <span>Encaissé · {methodLabel(payment) || "—"}</span>
              <span className="font-medium">{eur(payment.amount)}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {order.status !== "cancelled" && !balance.settled ? (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <label>
            <span className="mb-1 block text-xs font-medium text-slate-700">Montant reçu (€)</span>
            <input className={inputClass} inputMode="decimal" placeholder={String(balance.rest).replace(".", ",")} value={amount} onChange={(e) => setAmount(e.target.value)} />
          </label>
          <label>
            <span className="mb-1 block text-xs font-medium text-slate-700">Mode</span>
            <select className={inputClass} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
              {Object.entries(PAYMENT_METHODS).map(([key, text]) => (
                <option key={key} value={key}>
                  {text}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={pending || value <= 0}
            onClick={() =>
              run(async () => {
                const result = await collectPayment(order.id, value, method);
                if (result.ok) setAmount("");
                return result;
              }, `${eur(value)} encaissés`)
            }
            className={`${buttonPrimary} col-span-2 mt-auto h-[42px] justify-center sm:col-span-1 md:h-[38px]`}
          >
            {pending ? <Loader2 size={16} className="animate-spin" /> : <Banknote size={16} />} Encaisser
          </button>
        </div>
      ) : null}

      {order.status !== "cancelled" ? (
        adding ? (
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-[2fr_1fr_auto]">
            <label className="col-span-2 sm:col-span-1">
              <span className="mb-1 block text-xs font-medium text-slate-700">Prestation ajoutée sur place</span>
              <input className={inputClass} placeholder="Ex. : montage d'une armoire en plus" value={label} onChange={(e) => setLabel(e.target.value)} autoFocus />
            </label>
            <label>
              <span className="mb-1 block text-xs font-medium text-slate-700">Prix (€)</span>
              <input className={inputClass} inputMode="decimal" placeholder="0" value={price} onChange={(e) => setPrice(e.target.value)} />
            </label>
            <div className="mt-auto flex gap-2">
              <button
                type="button"
                disabled={pending || !label.trim() || num(price) <= 0}
                onClick={() =>
                  run(async () => {
                    const result = await addExtra(order.id, label, num(price));
                    if (result.ok) {
                      setLabel("");
                      setPrice("");
                      setAdding(false);
                    }
                    return result;
                  }, "Prestation ajoutée au total")
                }
                className={`${buttonPrimary} h-[42px] md:h-[38px]`}
              >
                Ajouter
              </button>
              <button type="button" onClick={() => setAdding(false)} className={`${buttonSecondary} h-[42px] md:h-[38px]`}>
                Annuler
              </button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setAdding(true)} className="mt-1.5 inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-slate-700 underline-offset-2 hover:underline">
            <Plus size={15} /> Ajouter une prestation (s'ajoute au total)
          </button>
        )
      ) : null}
    </div>
  );
}

/**
 * Lien Waze vers l'adresse d'une commande : ouvre l'application directement en guidage.
 * Avec les coordonnées quand l'adresse est placée sur la carte, sinon avec l'adresse écrite.
 */
function wazeUrl(order: Order): string {
  return order.geo ? `https://waze.com/ul?ll=${order.geo.lat}%2C${order.geo.lon}&navigate=yes` : `https://waze.com/ul?q=${encodeURIComponent(fullAddress(order))}&navigate=yes`;
}

/** Appel du client en un geste : gros bouton avec son numéro. Sans numéro, on le dit clairement. */
function CallButton({ name, phone }: { name: string; phone: string }) {
  if (!phone.trim()) return <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-center text-xs text-slate-500">Pas de numéro de téléphone pour ce client</p>;
  return (
    <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} aria-label={`Appeler ${name} au ${phone}`} className="mt-3 flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-3 text-base font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.99]">
      <Phone size={18} className="shrink-0" />
      <span className="whitespace-nowrap">
        Appeler<span className="hidden sm:inline"> le client</span>
      </span>
      <span className="tabular whitespace-nowrap font-normal text-emerald-50">· {phone}</span>
    </a>
  );
}

/** Le bon d'une livraison, ouvert au livreur (app/api/livreur/bon). */
const bonHref = (id: string) => `/api/livreur/bon/${encodeURIComponent(id)}`;

function Stop({ order, index, next }: { order: Order; index: number; next: boolean }) {
  const { pending, run } = useAction();
  const done = order.status === "done";
  const address = fullAddress(order);
  const waze = wazeUrl(order);
  return (
    <Card className={`p-4 ${done ? "opacity-70" : ""}`}>
      <div className="flex items-start gap-3">
        <span className={`tabular grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-semibold text-white ${done ? "bg-emerald-600" : "bg-black"}`}>
          {done ? <Check size={18} strokeWidth={2.5} /> : index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="truncate text-base font-semibold text-slate-900">{order.customer.name}</div>
            <span className="flex shrink-0 flex-col items-end gap-1">
              {next ? <span className="rounded-full bg-black px-2.5 py-1 text-xs font-semibold text-white">Prochain arrêt</span> : null}
              <span className="rounded-full bg-sky-100 px-2.5 py-1 text-xs font-medium text-sky-800">{DELIVERY_MODES[order.delivery.mode].short}</span>
            </span>
          </div>
          {address ? (
            <a
              href={waze}
              target="_blank"
              rel="noreferrer"
              aria-label={`Ouvrir ${address} dans Waze`}
              className="flex items-start gap-1.5 rounded-lg py-2 text-sm font-medium text-slate-900 underline decoration-slate-300 underline-offset-4 active:bg-slate-100"
            >
              <Navigation size={15} className="mt-0.5 shrink-0 text-sky-600" /> {address}
            </a>
          ) : (
            <div className="mt-0.5 flex items-start gap-1.5 text-sm text-slate-600">
              <MapPin size={15} className="mt-0.5 shrink-0 text-slate-400" /> Adresse non renseignée
            </div>
          )}
          <div className="tabular mt-0.5 text-xs text-slate-500">
            {order.number} · {timeLabel(order)} · {shopName(order.shop)}
          </div>
        </div>
      </div>

      {/* À livrer : seulement ce qui n'est pas déjà parti (retrait direct au magasin, ou livraison précédente). */}
      <ul data-a-livrer className="mt-3 flex flex-col gap-1 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
        {order.lines.map((line) => {
          const left = done ? line.quantity : line.quantity - handedOf(line);
          return left > 0 ? (
            <li key={line.id} className="flex gap-2">
              <span className="tabular font-semibold text-slate-900">{left} ×</span> {line.name}
            </li>
          ) : null;
        })}
      </ul>
      {!done && piecesText(order.lines, takenAwayOf) ? (
        <p data-deja-emporte className="mt-2 rounded-lg bg-indigo-50 px-3 py-2 text-sm font-medium text-indigo-900">
          Déjà emporté par le client au magasin, ne pas livrer : {piecesText(order.lines, takenAwayOf)}
        </p>
      ) : null}
      {!done && piecesText(order.lines, (l) => handedOf(l) - takenAwayOf(l)) ? (
        <p className="mt-2 rounded-lg bg-indigo-50 px-3 py-2 text-sm font-medium text-indigo-900">Déjà livré : {piecesText(order.lines, (l) => handedOf(l) - takenAwayOf(l))}</p>
      ) : null}
      {order.customer.notes ? <p className="mt-2 text-sm text-slate-600">Note : {order.customer.notes}</p> : null}
      <Cashbox order={order} />
      {!order.geo && address ? <p className="mt-2 text-xs text-amber-800">Adresse non localisée sur la carte : corrigez-la dans la commande (« Modifier les coordonnées »). Waze la cherchera avec l'adresse écrite.</p> : null}
      {!order.prepared && !done ? <p className="mt-2 text-xs text-amber-800">Commande pas encore préparée par le magasin.</p> : null}

      {done ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-emerald-700">Livrée</p>
          <PrintButton href={bonHref(order.id)} label="Imprimer le bon" className={buttonSecondary} title={`Imprimer le bon ${order.number}`} data-imprimer-bon={order.id} />
        </div>
      ) : (
        <>
        <CallButton name={order.customer.name} phone={order.customer.phone} />
        <div className="mt-2 grid grid-cols-3 gap-2">
          <a href={waze} target="_blank" rel="noreferrer" aria-label={`Ouvrir l'itinéraire vers ${order.customer.name} dans Waze`} className={`${buttonSecondary} justify-center px-2`}>
            <Navigation size={16} /> Waze
          </a>
          <PrintButton href={bonHref(order.id)} label="Imprimer" className={`${buttonSecondary} justify-center px-2`} title={`Imprimer le bon ${order.number}`} data-imprimer-bon={order.id} />
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              void confirmDialog({
                title: `Confirmer la livraison chez ${order.customer.name} ?`,
                message: orderBalance(order).settled ? "La commande sera marquée livrée." : `Attention : il reste ${eur(orderBalance(order).rest)} à encaisser sur cette commande.`,
                confirmLabel: "Oui, livrée",
              }).then((ok) => ok && run(() => completeOrder(order.id), "Livraison confirmée"));
            }}
            className={`${buttonPrimary} justify-center px-2 py-2.5`}
          >
            {pending ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Livrée
          </button>
        </div>
        </>
      )}
    </Card>
  );
}

/** Passage de SAV dans la tournée : ce que le client signale, le commentaire du SAV, et le compte rendu du livreur. */
function SavStop({ ticket, stop, index, next }: { ticket: SavTicket; stop: TourStop; index: number; next: boolean }) {
  const { pending, run } = useAction();
  const [mode, setMode] = useState<"" | "fait" | "echec">("");
  const [text, setText] = useState("");
  const done = ticket.status === "terminee";
  const waze = wazeOf(stop);
  return (
    <Card className={`border-l-4 border-l-amber-500 p-4 ${done ? "opacity-70" : ""}`}>
      <div className="flex items-start gap-3">
        <span className={`tabular grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-semibold text-white ${done ? "bg-emerald-600" : "bg-black"}`}>{done ? <Check size={18} strokeWidth={2.5} /> : index + 1}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="truncate text-base font-semibold text-slate-900">{ticket.customer.name}</div>
            <span className="flex shrink-0 flex-col items-end gap-1">
              {next ? <span className="rounded-full bg-black px-2.5 py-1 text-xs font-semibold text-white">Prochain arrêt</span> : null}
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
                <Wrench size={12} /> SAV
              </span>
            </span>
          </div>
          <a href={waze} target="_blank" rel="noreferrer" aria-label={`Ouvrir ${stop.address} dans Waze`} className="flex items-start gap-1.5 rounded-lg py-2 text-sm font-medium text-slate-900 underline decoration-slate-300 underline-offset-4 active:bg-slate-100">
            <Navigation size={15} className="mt-0.5 shrink-0 text-sky-600" /> {stop.address}
          </a>
          <div className="tabular mt-0.5 text-xs text-slate-500">
            {ticket.number} · {momentLabel(ticket.visitMoment)} · {SAV_KINDS[ticket.kind]}
            {ticket.orderNumber ? ` · bon ${ticket.orderNumber}` : ""}
          </div>
        </div>
      </div>

      <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
        {ticket.product ? <div className="font-semibold text-slate-900">{ticket.product}</div> : null}
        <p className="whitespace-pre-wrap">{ticket.problem}</p>
      </div>
      {ticket.visitNote ? (
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          <MessageSquareText size={16} className="mt-0.5 shrink-0" />
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide">Commentaire du SAV</div>
            <p className="whitespace-pre-wrap">{ticket.visitNote}</p>
          </div>
        </div>
      ) : null}
      {ticket.technician ? <p className="mt-2 text-xs text-slate-500">Prévu pour : {ticket.technician}</p> : null}
      {!ticket.geo ? <p className="mt-2 text-xs text-amber-800">Adresse non localisée sur la carte : vérifiez-la dans la demande de SAV.</p> : null}

      {done ? (
        <p className="mt-3 text-sm font-medium text-emerald-700">Intervention faite{ticket.report ? ` · ${ticket.report.split("\n").pop()}` : ""}</p>
      ) : mode ? (
        <div className="mt-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-700">{mode === "fait" ? "Ce qui a été fait (visible par le SAV)" : "Pourquoi l'intervention n'a pas pu être faite"}</span>
            <textarea className={`${inputClass} min-h-[72px]`} placeholder={mode === "fait" ? "Ex. : pied remplacé, client satisfait" : "Ex. : client absent, pièce manquante"} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
          </label>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={pending || (mode === "echec" && !text.trim())}
              onClick={() =>
                run(async () => {
                  const result = mode === "fait" ? await completeSavVisit(ticket.id, text) : await failSavVisit(ticket.id, text);
                  if (result.ok) {
                    setMode("");
                    setText("");
                  }
                  return result;
                }, mode === "fait" ? "Intervention enregistrée" : "Le SAV est prévenu : rendez-vous à refixer")
              }
              className={`${buttonPrimary} justify-center py-2.5`}
            >
              {pending ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Confirmer
            </button>
            <button type="button" onClick={() => setMode("")} className={`${buttonSecondary} justify-center`}>
              Annuler
            </button>
          </div>
        </div>
      ) : (
        <>
        <CallButton name={ticket.customer.name} phone={ticket.customer.phone} />
        <div className="mt-2 grid grid-cols-2 gap-2">
          <a href={waze} target="_blank" rel="noreferrer" aria-label={`Ouvrir l'itinéraire vers ${ticket.customer.name} dans Waze`} className={`${buttonSecondary} justify-center`}>
            <Navigation size={16} /> Waze
          </a>
          <button type="button" onClick={() => setMode("echec")} className={`${buttonSecondary} justify-center`}>
            <Undo2 size={16} /> Pas pu faire
          </button>
          <button type="button" onClick={() => setMode("fait")} className={`${buttonPrimary} col-span-2 justify-center py-2.5`}>
            <Check size={16} /> SAV fait
          </button>
        </div>
        </>
      )}
    </Card>
  );
}

/**
 * Choix du point de départ de la tournée : le dépôt DECOSHOP (par défaut) ou une adresse saisie à la main.
 * L'adresse manuelle ne vaut que pour cette tournée : le dépôt enregistré ne change pas.
 */
function StartPicker({ companyName, depotAddress, depotLocated, manual, onManual }: { companyName: string; depotAddress: string; depotLocated: boolean; manual: Depot | null; onManual: (start: Depot | null) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(manual?.address ?? "");
  const [busy, setBusy] = useState(false);
  const choice = "flex min-w-0 flex-1 items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-sm transition";
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const result = await locateAddress(value);
    setBusy(false);
    if (!result.ok) return toast(result.error, "error");
    onManual(result.data);
    setEditing(false);
  };
  return (
    <div className="mb-4">
      <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">Départ de la tournée</div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button type="button" aria-pressed={!manual} onClick={() => { if (manual) onManual(null); setEditing(false); }} className={`${choice} ${!manual ? "border-black bg-black text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"}`}>
          <MapPin size={16} className="shrink-0" />
          <span className="min-w-0">
            <span className="block font-semibold">{companyName}</span>
            <span className={`block truncate text-xs ${!manual ? "text-neutral-300" : "text-slate-500"}`}>
              {depotAddress}
              {depotLocated ? "" : " · recherche sur la carte…"}
            </span>
          </span>
        </button>
        <button type="button" aria-pressed={Boolean(manual)} onClick={() => setEditing(true)} className={`${choice} ${manual ? "border-black bg-black text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"}`}>
          <Navigation size={16} className="shrink-0" />
          <span className="min-w-0">
            <span className="block font-semibold">Autre adresse</span>
            <span className={`block truncate text-xs ${manual ? "text-neutral-300" : "text-slate-500"}`}>{manual ? manual.address : "Saisir un autre point de départ"}</span>
          </span>
        </button>
      </div>
      {editing ? (
        <form onSubmit={submit} className="mt-2 flex flex-wrap items-end gap-2">
          <label className="min-w-[240px] flex-1">
            <span className="mb-1 block text-xs font-medium text-slate-700">Adresse de départ pour cette tournée</span>
            <input className={inputClass} value={value} onChange={(e) => setValue(e.target.value)} placeholder="Numéro, rue, code postal, ville" autoFocus />
          </label>
          <button type="submit" disabled={busy || !value.trim()} className={`${buttonPrimary} h-[42px] md:h-[38px]`}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Route size={16} />} Calculer depuis cette adresse
          </button>
          <button type="button" onClick={() => setEditing(false)} className={`${buttonSecondary} h-[42px] md:h-[38px]`}>
            Annuler
          </button>
        </form>
      ) : null}
    </div>
  );
}

export default function DriverBoard({ date, today, orders, visits = [], depot: storedDepot, depotAddress, companyName }: { date: string; today: string; orders: Order[]; visits?: SavTicket[]; depot: Depot | null; depotAddress: string; companyName: string }) {
  // Tant que la nouvelle adresse de départ n'est pas placée sur la carte, on n'utilise pas l'ancienne.
  const shop = storedDepot?.address === depotAddress ? storedDepot : null;
  // Départ choisi à la main pour cette tournée (conservé tant que l'onglet reste ouvert).
  const [manualStart, setManualStart] = useState<Depot | null>(null);
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("depart-tournee");
      if (saved) setManualStart(JSON.parse(saved));
    } catch {
      // stockage indisponible : on reste sur le dépôt
    }
  }, []);
  const chooseStart = (start: Depot | null) => {
    setManualStart(start);
    try {
      if (start) sessionStorage.setItem("depart-tournee", JSON.stringify(start));
      else sessionStorage.removeItem("depart-tournee");
    } catch {
      // sans importance
    }
    setAutoRun((n) => n + 1); // le changement de départ relance le calcul du trajet le plus rapide
  };
  const [autoRun, setAutoRun] = useState(0);
  const depot = manualStart ?? shop;
  const router = useRouter();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [busy, setBusy] = useState(false);

  // Coordonnées manquantes : recherchées une fois à l'ouverture de la journée.
  const depotLocated = shop !== null;
  const missing = orders.some((o) => !o.geo && !o.geoFailed && fullAddress(o)) || !depotLocated;
  const missingVisits = visits.some((t) => !t.geo && !t.geoFailed);
  useEffect(() => {
    if (!missing && !missingVisits) return;
    let cancelled = false;
    Promise.all([missing ? locateDeliveries(date) : null, missingVisits ? locateSavVisits(date) : null]).then(() => !cancelled && router.refresh());
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, depotAddress]);

  useEffect(() => setTrip(null), [date, depotAddress]);

  // Livraisons et passages de SAV forment une seule tournée.
  const stops = useMemo<TourStop[]>(
    () => [
      ...orders.map((order): TourStop => ({ kind: "order", order, id: order.id, geo: order.geo, done: order.status !== "active", name: order.customer.name, address: fullAddress(order), moment: timeLabel(order), key: `${sortKey(order)} ${order.customer.postalCode}` })),
      ...visits.map((ticket): TourStop => ({ kind: "sav", ticket, id: ticket.id, geo: ticket.geo, done: ticket.status !== "planifiee", name: ticket.customer.name, address: savAddress(ticket.customer), moment: momentLabel(ticket.visitMoment), key: `${ticket.visitMoment === "matin" ? "08:00" : ticket.visitMoment === "apres-midi" ? "13:00" : ticket.visitMoment || "12:29"} ${ticket.customer.postalCode}` })),
    ],
    [orders, visits],
  );
  const sorted = useMemo(() => {
    if (trip) {
      const rank = new Map(trip.order.map((id, i) => [id, i]));
      return [...stops].sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
    }
    return [...stops].sort((a, b) => a.key.localeCompare(b.key));
  }, [stops, trip]);

  const nextStop = sorted.find((stop) => !stop.done) ?? null;

  const points: MapPoint[] = useMemo(
    () => [
      ...(depot ? [{ lat: depot.lat, lon: depot.lon, label: "D", title: manualStart ? `Départ : ${depot.address}` : `Départ : ${companyName}`, depot: true }] : []),
      ...sorted.flatMap((stop, i) => (stop.geo ? [{ lat: stop.geo.lat, lon: stop.geo.lon, label: String(i + 1), title: `${i + 1}. ${stop.kind === "sav" ? "SAV · " : ""}${stop.name}`, done: stop.done }] : [])),
    ],
    [sorted, depot],
  );

  const optimize = async () => {
    if (!depot) return void toast("Le point de départ n'est pas encore placé sur la carte. Réessayez dans un instant.", "info");
    setBusy(true);
    try {
      const result = await computeTrip(depot, stops.filter((stop) => !stop.done));
      if (result) {
        setTrip(result);
        toast(`${result.exact ? "Trajet le plus rapide" : "Tournée optimisée"} depuis ${manualStart ? manualStart.address : companyName}`);
      } else {
        toast("Il faut au moins deux points localisés pour tracer un itinéraire.", "info");
      }
    } catch {
      toast("Calcul d'itinéraire indisponible pour le moment.", "error");
    } finally {
      setBusy(false);
    }
  };

  // Départ changé : on recalcule tout de suite depuis le nouveau point.
  useEffect(() => {
    if (autoRun > 0) void optimize();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun]);

  // Caisse de la tournée : ce qu'il reste à encaisser, et ce que le livreur a reçu ce jour-là.
  const cash = useMemo(() => {
    let due = 0, collected = 0, inCash = 0;
    for (const order of orders) {
      if (order.status !== "cancelled") due += orderBalance(order).rest;
      for (const payment of order.payments) {
        if (payment.by !== "livreur" || parisDate(payment.at) !== date) continue;
        collected += payment.amount;
        if (payment.method === "especes") inCash += payment.amount;
      }
    }
    return { due: Math.round(due * 100) / 100, collected: Math.round(collected * 100) / 100, cash: Math.round(inCash * 100) / 100 };
  }, [orders, date]);

  const go = (target: string) => router.push(`/livreur?date=${target}`);
  const remaining = stops.filter((stop) => !stop.done).length;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 basis-full items-center gap-1 sm:basis-0">
          <button type="button" aria-label="Jour précédent" onClick={() => go(addDays(date, -1))} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">
            <ChevronLeft size={18} />
          </button>
          <div className="min-w-0 flex-1 px-2">
            <div className="text-base font-semibold leading-tight text-slate-900">{dayLabel(date, today)}</div>
            <div className="text-xs text-slate-500">
              {stops.length === 0 ? "Aucun arrêt" : `${remaining} arrêt${remaining > 1 ? "s" : ""} à faire sur ${stops.length}`}
              {visits.length ? ` · dont ${visits.length} SAV` : ""}
              {trip ? ` · ${trip.distanceKm.toFixed(0)} km · environ ${Math.floor(trip.minutes / 60)} h ${String(trip.minutes % 60).padStart(2, "0")} de route` : ""}
            </div>
          </div>
          <button type="button" aria-label="Jour suivant" onClick={() => go(addDays(date, 1))} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">
            <ChevronRight size={18} />
          </button>
        </div>
        {date !== today ? (
          <button type="button" onClick={() => go(today)} className={buttonSecondary}>
            Aujourd&apos;hui
          </button>
        ) : null}
        {orders.length > 0 ? (
          // Tous les bons du jour dans un seul fichier, dans l'ordre de la tournée affichée.
          <PrintButton
            href={`/api/livreur/bons?date=${date}&ordre=${sorted.filter((stop) => stop.kind === "order").map((stop) => encodeURIComponent(stop.id)).join(",")}`}
            label={`Imprimer les bons (${orders.length})`}
            className={buttonSecondary}
            title="Tous les bons de livraison du jour, à la suite, dans l'ordre de la tournée"
            data-imprimer-bons={date}
          />
        ) : null}
        <button type="button" onClick={optimize} disabled={busy || stops.length === 0} className={buttonPrimary}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Route size={16} />} Optimiser la tournée
        </button>
      </div>

      <StartPicker companyName={companyName} depotAddress={depotAddress} depotLocated={depotLocated} manual={manualStart} onManual={chooseStart} />

      {nextStop ? (
        <a
          href={wazeOf(nextStop)}
          target="_blank"
          rel="noreferrer"
          className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl bg-black px-4 py-4 text-white shadow-sm transition active:scale-[0.99] md:px-5"
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-white text-black">
            <Navigation size={22} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-medium uppercase tracking-wide text-neutral-400">
              Prochain arrêt · {sorted.findIndex((stop) => stop.id === nextStop.id) + 1} sur {sorted.length} · {nextStop.moment}
              {nextStop.kind === "sav" ? " · SAV" : ""}
            </span>
            <span className="block truncate text-lg font-semibold leading-tight">{nextStop.name}</span>
            <span className="block text-sm leading-snug text-neutral-300">{nextStop.address || "Adresse non renseignée"}</span>
          </span>
          <span className="w-full rounded-lg bg-white px-3 py-2.5 text-center text-sm font-semibold text-black sm:w-auto">Ouvrir Waze</span>
        </a>
      ) : stops.length > 0 ? (
        <p className="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">Tous les arrêts du jour sont faits.</p>
      ) : null}

      {orders.length > 0 ? (
        <Card className="tabular mb-4 grid grid-cols-3 divide-x divide-slate-100 text-center">
          <div className="px-2 py-3">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Reste à encaisser</div>
            <div className="mt-0.5 text-lg font-semibold text-slate-900">{eur(cash.due)}</div>
          </div>
          <div className="px-2 py-3">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Encaissé en tournée</div>
            <div className="mt-0.5 text-lg font-semibold text-emerald-700">{eur(cash.collected)}</div>
          </div>
          <div className="px-2 py-3">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Dont espèces</div>
            <div className="mt-0.5 text-lg font-semibold text-slate-900">{eur(cash.cash)}</div>
          </div>
        </Card>
      ) : null}

      {stops.length === 0 ? (
        <Card>
          <EmptyState icon={<Truck size={26} strokeWidth={1.6} />} title="Aucun arrêt ce jour-là" text="Les livraisons programmées et les passages de SAV fixés chez un client apparaissent ici automatiquement." />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card className="overflow-hidden md:sticky md:top-2 md:order-2 md:h-[calc(100dvh-200px)]">
            <RouteMap points={points} route={trip?.line ?? null} />
          </Card>
          <div className="flex flex-col gap-3 md:order-1">
            {sorted.map((stop, index) =>
              stop.kind === "sav" ? <SavStop key={stop.id} ticket={stop.ticket} stop={stop} index={index} next={stop.id === nextStop?.id} /> : <Stop key={stop.id} order={stop.order} index={index} next={stop.id === nextStop?.id} />,
            )}
          </div>
        </div>
      )}
    </>
  );
}
