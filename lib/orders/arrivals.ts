import { modelOf } from "./models";
import type { Transport } from "./pricing";

/**
 * Arrivages à venir : où en est chacun par rapport à sa date prévue, et son contenu.
 * Un arrivage dont la date est atteinte est « à contrôler » : le logiciel demande s'il est bien arrivé.
 */

const DAY = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY);
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

export interface ArrivalStatus {
  /** true = la date prévue est atteinte ou dépassée : à contrôler. */
  due: boolean;
  /** Jours avant la date prévue (négatif = date dépassée) ; null sans date. */
  days: number | null;
  label: string;
  tone: "late" | "today" | "soon" | "none";
}

/** Où en est un arrivage à venir, `today` au format AAAA-MM-JJ. */
export function arrivalStatus(transport: Pick<Transport, "date">, today: string): ArrivalStatus {
  if (!transport.date) return { due: false, days: null, label: "Date à préciser", tone: "none" };
  const days = daysBetween(today, transport.date);
  if (days < 0) return { due: true, days, label: `À contrôler · prévu il y a ${plural(-days, "jour")}`, tone: "late" };
  if (days === 0) return { due: true, days, label: "À contrôler · prévu aujourd'hui", tone: "today" };
  return { due: false, days, label: days === 1 ? "Arrive demain" : `Arrive dans ${plural(days, "jour")}`, tone: "soon" };
}

export interface ArrivalLine<T> {
  row: T;
  /** Pièces attendues. */
  qty: number;
  /** « Canapé Orion » */
  title: string;
  /** « Angle droit · Soft 03 » */
  detail: string;
}

/** Contenu d'un arrivage à venir, trié par modèle. Les produits supprimés depuis sont ignorés. */
export function arrivalLines<T extends { id: string; name: string; category?: string; dimensions?: string; color?: string }>(transport: Pick<Transport, "items">, rows: T[]): ArrivalLine<T>[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return (transport.items ?? [])
    .flatMap((item) => {
      const row = byId.get(item.articleId);
      if (!row) return [];
      const info = modelOf(row);
      return [{ row, qty: item.qty, title: info.title, detail: [info.detail, row.color].filter(Boolean).join(" · ") }];
    })
    .sort((a, b) => a.title.localeCompare(b.title, "fr") || a.detail.localeCompare(b.detail, "fr", { numeric: true }));
}

/** Dépôt écrit dans le nom de l'arrivage (« Arrivage 20/12 (Mirail) »), ou vide. */
export const guessDock = (text: string): "portet" | "mirail" | "" => (/mirail/i.test(text) ? "mirail" : /portet/i.test(text) ? "portet" : "");

/** Arrivages à venir, les plus proches d'abord (sans date à la fin). */
export function expectedArrivals(transports: Transport[]): Transport[] {
  return transports.filter((t) => t.expected).sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || a.number.localeCompare(b.number, "fr", { numeric: true }));
}

/** Nombre d'arrivages non vides dont la date est atteinte : ceux que le magasin doit contrôler. */
export const dueCount = (transports: Transport[], today: string) => transports.filter((t) => t.expected && (t.items?.length ?? 0) > 0 && arrivalStatus(t, today).due).length;
