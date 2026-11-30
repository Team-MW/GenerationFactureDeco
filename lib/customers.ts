import { orderTotals } from "./orders/logic";
import type { Order } from "./orders/types";
import type { SavTicket } from "./sav/types";

/**
 * Fichier clients. Il n'y a pas de table « clients » : la fiche d'un client est reconstruite à partir de ses bons de
 * commande et de ses demandes de SAV, toujours à jour, sans rien à ressaisir.
 *
 * Deux enregistrements sont rattachés au même client quand :
 *   1. ils ont le même téléphone ;
 *   2. ou la même adresse e-mail ;
 *   3. ou le même nom (ordre des mots, majuscules et accents ignorés) et le même code postal ; si un code postal
 *      manque, le même nom suffit tant que les téléphones ne se contredisent pas. Deux codes postaux différents
 *      séparent toujours deux homonymes ;
 *   4. ou la demande de SAV porte le numéro d'un bon de ce client.
 * Le rattachement est transitif : A = B par le téléphone et B = C par l'e-mail donnent un seul client.
 */

export type MatchReason = "telephone" | "email" | "nom" | "bon";

export const REASON_LABEL: Record<MatchReason, string> = { telephone: "même téléphone", email: "même e-mail", nom: "même nom", bon: "bon de commande cité dans le SAV" };

export interface CustomerOrder {
  id: string;
  number: string;
  /** Jour de la commande, AAAA-MM-JJ. */
  date: string;
  /** « En cours », « Livrée », « Retirée », « Annulée », « Remboursée ». */
  state: string;
  total: number;
  paid: number;
  /** false pour une commande annulée ou remboursée : elle ne compte pas dans le total acheté. */
  counted: boolean;
  lines: string[];
}

export interface CustomerTicket {
  id: string;
  number: string;
  date: string;
  status: SavTicket["status"];
  kind: SavTicket["kind"];
  product: string;
  problem: string;
}

export interface CustomerRecord {
  /** Identifiant stable de la fiche : celui de son enregistrement le plus ancien. */
  key: string;
  /** Coordonnées les plus récentes connues. */
  name: string;
  phone: string;
  email: string;
  address: string;
  postalCode: string;
  city: string;
  notes: string;
  /** Autres écritures du nom, autres téléphones ou e-mails vus sur ses commandes. */
  otherNames: string[];
  otherPhones: string[];
  otherEmails: string[];
  /** Pourquoi plusieurs enregistrements ont été réunis (vide s'il n'y en a qu'un). */
  reasons: MatchReason[];
  orders: CustomerOrder[];
  tickets: CustomerTicket[];
  /** Total acheté et reste à payer (commandes non annulées, livrées ou non), dates extrêmes. */
  spent: number;
  due: number;
  firstDate: string;
  lastDate: string;
}

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** « Benali Nadia », « NADIA  BENALI », « nadia-benali » → même clé. Vide si le nom est trop court pour identifier quelqu'un. */
export function nameKey(name: string): string {
  const words = plain(name).replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter((w) => w.length > 1 && !["m", "mr", "mme", "mlle", "monsieur", "madame"].includes(w));
  const key = words.sort().join(" ");
  return key.length >= 4 ? key : "";
}
/** « 06 12 34 56 78 », « +33 6 12 34 56 78 », « 0033612345678 » → « 0612345678 ». Vide si ce n'est pas un vrai numéro. */
export function phoneKey(phone: string): string {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0033")) digits = `0${digits.slice(4)}`;
  else if (digits.startsWith("33") && digits.length === 11) digits = `0${digits.slice(2)}`;
  // Un numéro d'essai ou incomplet (000…, moins de 9 chiffres) ne doit pas réunir des inconnus.
  return digits.length >= 9 && !/^0?0+$/.test(digits) ? digits : "";
}
export const emailKey = (email: string) => (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) ? email.trim().toLowerCase() : "");

interface Entry {
  id: string;
  at: string;
  customer: { name: string; phone: string; email: string; address: string; postalCode: string; city: string; notes?: string };
  order?: Order;
  ticket?: SavTicket;
}

const day = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(iso));
const round2 = (n: number) => Math.round(n * 100) / 100;
const orderState = (o: Order) => (o.refund ? "Remboursée" : o.status === "cancelled" ? "Annulée" : o.status === "done" ? (o.delivery.mode === "retrait" ? "Retirée" : "Livrée") : "En cours");

/** Regroupe les commandes et les demandes de SAV par client. Les clients les plus récents d'abord. */
export function buildCustomers(orders: Order[], tickets: SavTicket[] = []): CustomerRecord[] {
  const entries: Entry[] = [
    ...orders.map((order) => ({ id: order.id, at: order.createdAt, customer: order.customer, order })),
    ...tickets.map((ticket) => ({ id: `sav-${ticket.id}`, at: ticket.createdAt, customer: ticket.customer, ticket })),
  ].filter((entry) => entry.customer.name.trim() !== "");

  // Union-find : chaque enregistrement pointe vers le représentant de son client.
  const parent = entries.map((_, index) => index);
  const reasons = entries.map(() => new Set<MatchReason>());
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (a: number, b: number, why: MatchReason) => {
    const ra = find(a), rb = find(b);
    if (ra === rb) return;
    parent[rb] = ra;
    for (const reason of reasons[rb]) reasons[ra].add(reason);
    reasons[ra].add(why);
  };

  const byPhone = new Map<string, number>();
  const byEmail = new Map<string, number>();
  const byName = new Map<string, number[]>();
  const byOrderNumber = new Map<string, number>();
  entries.forEach((entry, index) => {
    if (entry.order) byOrderNumber.set(entry.order.number, index);
  });
  entries.forEach((entry, index) => {
    const phone = phoneKey(entry.customer.phone);
    const email = emailKey(entry.customer.email);
    if (phone) byPhone.has(phone) ? union(byPhone.get(phone)!, index, "telephone") : byPhone.set(phone, index);
    if (email) byEmail.has(email) ? union(byEmail.get(email)!, index, "email") : byEmail.set(email, index);
    const linked = entry.ticket?.orderNumber ? byOrderNumber.get(entry.ticket.orderNumber) : undefined;
    if (linked !== undefined) union(linked, index, "bon");
    const name = nameKey(entry.customer.name);
    if (name) byName.set(name, [...(byName.get(name) ?? []), index]);
  });
  // Même nom. Deux enregistrements sont réunis si leurs codes postaux sont identiques ; jamais s'ils sont différents
  // (deux homonymes) ; et quand un code postal manque, seulement si leurs téléphones ne se contredisent pas.
  const sameByName = (x: Entry["customer"], y: Entry["customer"]) => {
    const zx = x.postalCode.trim(), zy = y.postalCode.trim();
    if (zx && zy) return zx === zy;
    const px = phoneKey(x.phone), py = phoneKey(y.phone);
    return !(px && py && px !== py);
  };
  for (const indexes of byName.values()) {
    // Un enregistrement qui n'a que le nom (ni code postal ni téléphone) ne doit pas servir de pont entre deux homonymes.
    const bare = indexes.filter((i) => !entries[i].customer.postalCode.trim() && !phoneKey(entries[i].customer.phone));
    const informed = indexes.filter((i) => !bare.includes(i));
    for (let i = 1; i < informed.length; i++) for (let j = 0; j < i; j++) if (sameByName(entries[informed[i]].customer, entries[informed[j]].customer)) union(informed[j], informed[i], "nom");
    for (let i = 1; i < bare.length; i++) union(bare[0], bare[i], "nom");
    // Un seul client porte ce nom : les enregistrements « nom seul » sont les siens. Sinon, ils restent à part.
    if (bare.length && informed.length && new Set(informed.map(find)).size === 1) union(informed[0], bare[0], "nom");
  }

  const groups = new Map<number, number[]>();
  entries.forEach((_, index) => groups.set(find(index), [...(groups.get(find(index)) ?? []), index]));

  const records: CustomerRecord[] = [];
  for (const [root, indexes] of groups) {
    const list = indexes.map((i) => entries[i]).sort((a, b) => a.at.localeCompare(b.at));
    // Du plus récent au plus ancien, les bons de commande avant les demandes de SAV (leurs coordonnées sont plus complètes).
    const newestFirst = [...list].reverse().sort((a, b) => Number(Boolean(b.order)) - Number(Boolean(a.order)));
    // Pour chaque coordonnée, la plus récente qui soit renseignée.
    const latest = (field: "name" | "phone" | "email" | "address" | "postalCode" | "city" | "notes") => (newestFirst.map((e) => (e.customer[field] ?? "").trim()).find(Boolean) ?? "");
    const others = (values: string[], key: (v: string) => string, kept: string) => {
      const seen = new Set([key(kept)]);
      return values.filter((v) => v.trim() && !seen.has(key(v)) && Boolean(seen.add(key(v)))).map((v) => v.trim());
    };
    const name = latest("name"), phone = latest("phone"), email = latest("email");
    const customerOrders = list.filter((e) => e.order).map((e) => e.order!);
    const addressSource = newestFirst.find((e) => e.customer.address.trim());
    records.push({
      key: list[0].id,
      name,
      phone,
      email,
      address: addressSource?.customer.address.trim() ?? "",
      postalCode: addressSource?.customer.postalCode.trim() ?? latest("postalCode"),
      city: addressSource?.customer.city.trim() ?? latest("city"),
      notes: latest("notes"),
      otherNames: others(newestFirst.map((e) => e.customer.name), (v) => plain(v).replace(/\s+/g, " ").trim(), name),
      otherPhones: others(newestFirst.map((e) => e.customer.phone), (v) => phoneKey(v) || v.trim(), phone),
      otherEmails: others(newestFirst.map((e) => e.customer.email), (v) => v.trim().toLowerCase(), email),
      reasons: [...reasons[root]],
      orders: [...customerOrders].reverse().map((o) => ({ id: o.id, number: o.number, date: day(o.createdAt), state: orderState(o), total: orderTotals(o).total, paid: o.paid, counted: o.status !== "cancelled", lines: o.lines.map((l) => `${l.quantity} × ${l.name}`) })),
      tickets: [...list].reverse().filter((e) => e.ticket).map((e) => ({ id: e.ticket!.id, number: e.ticket!.number, date: day(e.ticket!.createdAt), status: e.ticket!.status, kind: e.ticket!.kind, product: e.ticket!.product, problem: e.ticket!.problem })),
      spent: round2(customerOrders.filter((o) => o.status !== "cancelled").reduce((t, o) => t + orderTotals(o).total, 0)),
      // Une commande livrée mais pas soldée est toujours due : même règle que le cockpit des ventes.
      due: round2(customerOrders.filter((o) => o.status !== "cancelled").reduce((t, o) => t + Math.max(0, orderTotals(o).total - o.paid), 0)),
      firstDate: day(list[0].at),
      lastDate: day(list[list.length - 1].at),
    });
  }
  return records.sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name, "fr"));
}

/** Ce que le formulaire de bon de commande a besoin de connaître d'un client pour le proposer et le pré-remplir. */
export interface KnownCustomer {
  key: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  postalCode: string;
  city: string;
  notes: string;
  orders: number;
  lastDate: string;
}

export const knownCustomers = (records: CustomerRecord[]): KnownCustomer[] =>
  records.map((r) => ({ key: r.key, name: r.name, phone: r.phone, email: r.email, address: r.address, postalCode: r.postalCode, city: r.city, notes: r.notes, orders: r.orders.length, lastDate: r.lastDate }));
