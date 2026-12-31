import type { Order } from "./types";

/**
 * Bons pris sur un événement (salon, foire). Un bon d'événement est un bon comme les autres (numéro, stock, livraison,
 * signature) : il porte en plus le nom de l'événement, qui sert à le ranger dans « Événements ».
 */

/** Nom proposé tant qu'aucun événement n'a été enregistré. */
export const DEFAULT_EVENT = "Festu Expo";

const eventKey = (name: string) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
export const sameEvent = (a: string | undefined, b: string | undefined) => Boolean(a && b) && eventKey(a!) === eventKey(b!);

/** Événements déjà utilisés, le plus récent d'abord, avec leurs bons. */
export function listEvents(orders: Order[]): { name: string; orders: Order[] }[] {
  const events = new Map<string, { name: string; orders: Order[] }>();
  for (const order of [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    if (!order.event) continue;
    const key = eventKey(order.event);
    const event = events.get(key);
    if (event) event.orders.push(order);
    else events.set(key, { name: order.event, orders: [order] });
  }
  return [...events.values()];
}

/** Nom à enregistrer : reprend l'écriture d'un événement qui existe déjà (« festu expo » → « Festu Expo »). */
export function eventName(orders: Order[], wanted: unknown): string {
  const name = String(wanted ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  return orders.find((o) => sameEvent(o.event, name))?.event ?? name;
}
