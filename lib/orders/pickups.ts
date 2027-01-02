import { handedOf, handover, isPickup, orderBalance, parisToday, piecesText, sortKey, timeLabel } from "./logic";
import type { Order } from "./types";

/**
 * Retraits au magasin à confirmer : quand le moment prévu est passé, le logiciel demande « le client a bien retiré sa
 * commande ? » (voir components/orders/PickupCheck.tsx). Rien n'est clôturé tout seul : c'est l'employé qui répond.
 */
export interface PendingPickup {
  id: string;
  number: string;
  customer: string;
  phone: string;
  date: string;
  /** « 18h », « Matin »… */
  moment: string;
  /** Change dès que le retrait est reprogrammé : un « plus tard » ne vaut que pour la date d'avant. */
  key: string;
  /** Ce que le client doit encore emporter. */
  pieces: string;
  total: number;
  /** Une partie est déjà partie. */
  partial: boolean;
  /** Reste à payer, en euros. */
  rest: number;
}

/** Heure de Paris, « HH:MM ». */
export const parisTime = (date = new Date()) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);

export const pickupKey = (id: string, date: string, slot: string, time: string) => `${id}|${date}|${time || slot}`;

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** À partir de quand on pose la question, le jour prévu : une demi-heure après l'heure fixée, sinon en fin de demi-journée. */
const askAt = (order: Pick<Order, "slot" | "time">) => (order.time ? minutes(order.time) + 30 : order.slot === "matin" ? 12 * 60 + 30 : 17 * 60);

/** Retraits programmés aujourd'hui ou avant, pas encore notés retirés. Le plus ancien d'abord. */
export function pickupsUntilToday(orders: Order[], today = parisToday()): Order[] {
  return orders
    .filter((o) => o.status === "active" && isPickup(o) && o.scheduledDate && o.scheduledDate <= today)
    .sort((a, b) => a.scheduledDate!.localeCompare(b.scheduledDate!) || sortKey(a).localeCompare(sortKey(b)));
}

/** Parmi eux, ceux dont le moment prévu est passé : la question est posée. */
export function pickupsToConfirm(orders: Order[], today = parisToday(), time = parisTime()): Order[] {
  return pickupsUntilToday(orders, today).filter((o) => o.scheduledDate! < today || minutes(time) >= askAt(o));
}

export function pendingPickup(order: Order): PendingPickup {
  return {
    id: order.id,
    number: order.number,
    customer: order.customer.name,
    phone: order.customer.phone,
    date: order.scheduledDate ?? "",
    moment: timeLabel(order),
    key: pickupKey(order.id, order.scheduledDate ?? "", order.slot, order.time),
    pieces: piecesText(order.lines, (l) => l.quantity - handedOf(l)),
    total: handover(order).total,
    partial: handover(order).partial,
    rest: orderBalance(order).rest,
  };
}
