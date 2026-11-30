import fs from "node:fs";
import path from "node:path";
import { isDate } from "../orders/build";
import { cleanTime } from "../orders/logic";
import { currentScope } from "../orders/store";
import { DATA_DIR, READ_ONLY, ensureDataDir } from "../settings";
import { MissingError, USES_SUPABASE, readValue, rpc, writeValue } from "../supabase";
import { SAV_KINDS, SAV_STATUS, type SavDb, type SavKind, type SavStatus, type SavTicket } from "./types";

/**
 * Demandes de SAV. En base : une ligne par demande dans la table deco_sav (script DB/07_fiches_produits_et_sav.sql).
 * Tant que ce script n'a pas été lancé, elles restent dans la table des paramètres (clé « gestion_sav ») ;
 * sans base de données, dans data/sav.json. Le mode test a ses propres demandes : les essais ne touchent jamais aux vraies.
 */
const memory = globalThis as unknown as { __sav?: Record<string, SavDb> };
const text = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);

/** Moment d'un rendez-vous : journée, demi-journée ou heure précise. */
export const cleanMoment = (value: unknown): string => (value === "matin" || value === "apres-midi" ? value : cleanTime(value));

/** Remet en forme ce qui vient de la base : rien d'invalide ne passe. */
export function cleanSav(input: unknown): SavDb {
  const raw = (input ?? {}) as Partial<SavDb>;
  const tickets: SavTicket[] = (Array.isArray(raw.tickets) ? raw.tickets : [])
    .slice(0, 5000)
    .filter((t) => t && t.id && t.number)
    .map((t) => ({
      id: text(t.id, 24),
      number: text(t.number, 20),
      createdAt: text(t.createdAt, 40),
      customer: {
        name: text(t.customer?.name, 120),
        phone: text(t.customer?.phone, 40),
        email: text(t.customer?.email, 160),
        address: text(t.customer?.address, 200),
        postalCode: text(t.customer?.postalCode, 12),
        city: text(t.customer?.city, 80),
      },
      orderNumber: text(t.orderNumber, 40),
      product: text(t.product, 200),
      kind: (t.kind in SAV_KINDS ? t.kind : "autre") as SavKind,
      problem: text(t.problem, 2000),
      status: (t.status in SAV_STATUS ? t.status : "nouvelle") as SavStatus,
      visitDate: isDate(t.visitDate) ? t.visitDate : null,
      visitMoment: cleanMoment(t.visitMoment),
      technician: text(t.technician, 80),
      visitNote: text(t.visitNote, 500),
      atShop: Boolean(t.atShop),
      geo: t.geo && Number.isFinite(Number(t.geo.lat)) && Number.isFinite(Number(t.geo.lon)) ? { lat: Number(t.geo.lat), lon: Number(t.geo.lon) } : null,
      geoFailed: Boolean(t.geoFailed),
      report: text(t.report, 2000),
      doneAt: t.doneAt ? text(t.doneAt, 40) : null,
      refunded: typeof t.refunded === "number" && t.refunded >= 0 ? Math.round(t.refunded * 100) / 100 : null,
      history: (Array.isArray(t.history) ? t.history : []).slice(-100).map((h) => ({ at: text(h?.at, 40), text: text(h?.text, 300) })),
    }));
  return { tickets, counter: Math.max(0, Math.floor(Number(raw.counter) || 0), tickets.length) };
}

const key = async () => ((await currentScope()) === "test" ? "gestion_sav_test" : "gestion_sav");
const file = (name: string) => path.join(DATA_DIR, `${name.replace("gestion_", "")}.json`);

/* ───────────────────────── Table deco_sav ───────────────────────── */

/** Une demande telle que la table deco_sav la range. */
interface SavRow {
  id: string;
  number: string;
  created_at: string;
  status: string;
  kind: string;
  /** Coordonnées du client, plus le lieu du rendez-vous et sa position sur la carte (aucune colonne à ajouter pour eux). */
  customer: SavTicket["customer"] & { atShop?: boolean; geo?: SavTicket["geo"]; geoFailed?: boolean };
  order_number: string;
  product: string;
  problem: string;
  visit_date: string | null;
  visit_moment: string;
  technician: string;
  visit_note: string;
  report: string;
  done_at: string | null;
  refunded: number | null;
  history: SavTicket["history"];
}

const fromRow = (r: SavRow) => ({ id: r.id, number: r.number, createdAt: r.created_at, status: r.status, kind: r.kind, customer: r.customer, orderNumber: r.order_number, product: r.product, problem: r.problem, visitDate: r.visit_date, visitMoment: r.visit_moment, technician: r.technician, visitNote: r.visit_note, atShop: Boolean(r.customer?.atShop), geo: r.customer?.geo ?? null, geoFailed: Boolean(r.customer?.geoFailed), report: r.report, doneAt: r.done_at, refunded: r.refunded === null || r.refunded === undefined ? null : Number(r.refunded), history: r.history });
const toRow = (t: SavTicket): SavRow => ({ id: t.id, number: t.number, created_at: t.createdAt, status: t.status, kind: t.kind, customer: { ...t.customer, atShop: t.atShop, geo: t.geo, geoFailed: t.geoFailed }, order_number: t.orderNumber, product: t.product, problem: t.problem, visit_date: t.visitDate, visit_moment: t.visitMoment, technician: t.technician, visit_note: t.visitNote, report: t.report, done_at: t.doneAt, refunded: t.refunded, history: t.history });

// La table n'existe pas encore : on ne repose pas la question à la base à chaque page, seulement une fois par minute.
const tableState = globalThis as unknown as { __savTableMissingAt?: number };

/** Les demandes lues dans la table deco_sav, ou null si la table n'existe pas encore (script DB/07 pas lancé). */
async function loadTable(scope: "real" | "test"): Promise<SavDb | null> {
  if (tableState.__savTableMissingAt && Date.now() - tableState.__savTableMissingAt < 60_000) return null;
  try {
    const loaded = await rpc<{ tickets?: SavRow[]; counter?: number } | null>("sav_load", { p_scope: scope });
    tableState.__savTableMissingAt = undefined;
    return cleanSav({ tickets: (loaded?.tickets ?? []).map(fromRow), counter: loaded?.counter ?? 0 });
  } catch (error) {
    if (!(error instanceof MissingError)) throw error;
    tableState.__savTableMissingAt = Date.now();
    return null;
  }
}

export async function getSav(): Promise<SavDb> {
  const name = await key();
  if (USES_SUPABASE) return (await loadTable(name === "gestion_sav_test" ? "test" : "real")) ?? cleanSav(await readValue<SavDb>(name));
  if (READ_ONLY) return cleanSav(memory.__sav?.[name]);
  try {
    return cleanSav(JSON.parse(fs.readFileSync(file(name), "utf8")));
  } catch {
    return cleanSav(null);
  }
}

/** Les vraies demandes (jamais celles du mode test) et l'endroit où elles sont rangées (page « État de la base »). */
export async function realSav(): Promise<{ db: SavDb; storage: "table" | "bloc" | "fichier" }> {
  if (USES_SUPABASE) {
    tableState.__savTableMissingAt = undefined; // on repose la question à la base, sans attendre la minute
    const table = await loadTable("real");
    return table ? { db: table, storage: "table" } : { db: cleanSav(await readValue<SavDb>("gestion_sav")), storage: "bloc" };
  }
  if (READ_ONLY) return { db: cleanSav(memory.__sav?.gestion_sav), storage: "fichier" };
  try {
    return { db: cleanSav(JSON.parse(fs.readFileSync(file("gestion_sav"), "utf8"))), storage: "fichier" };
  } catch {
    return { db: cleanSav(null), storage: "fichier" };
  }
}

/**
 * Demandes écrites dans l'ancien bloc « gestion_sav » par une ancienne version du site après la mise à niveau :
 * elles ne sont pas dans la table deco_sav, donc invisibles pour la nouvelle version.
 */
export async function savDrift(): Promise<string[]> {
  if (!USES_SUPABASE) return [];
  const table = await loadTable("real");
  if (!table) return [];
  const known = new Set(table.tickets.map((ticket) => ticket.id));
  return cleanSav(await readValue<SavDb>("gestion_sav")).tickets.filter((ticket) => !known.has(ticket.id)).map((ticket) => `${ticket.number} · ${ticket.customer.name}`);
}

/** Lit les demandes, applique la modification et enregistre ce qui a changé. */
export async function mutateSav<T>(change: (db: SavDb) => T): Promise<T> {
  const name = await key();
  const scope = name === "gestion_sav_test" ? "test" : "real";
  const table = USES_SUPABASE ? await loadTable(scope) : null;
  const db = table ?? (await getSav());
  const before = new Map(db.tickets.map((ticket) => [ticket.id, JSON.stringify(ticket)]));
  const result = change(db);
  const value = cleanSav(db);
  if (table) {
    // Une ligne par demande : seules les demandes modifiées sont écrites, les demandes supprimées sont retirées.
    const kept = new Set(value.tickets.map((ticket) => ticket.id));
    const changed = value.tickets.filter((ticket) => before.get(ticket.id) !== JSON.stringify(ticket));
    const deleted = [...before.keys()].filter((ticketId) => !kept.has(ticketId));
    await rpc<boolean>("sav_save", { p_scope: scope, p_tickets: changed.map(toRow), p_deleted: deleted, p_counter: value.counter });
  } else if (USES_SUPABASE) await writeValue(name, value);
  else if (READ_ONLY) (memory.__sav ??= {})[name] = value;
  else {
    ensureDataDir();
    fs.writeFileSync(file(name), JSON.stringify(value, null, 2));
  }
  return result;
}

/** Vide les demandes du mode test (quand on recharge la simulation). */
export async function resetTestSav(): Promise<void> {
  const name = "gestion_sav_test";
  const table = USES_SUPABASE ? await loadTable("test") : null;
  if (table) await rpc<boolean>("sav_save", { p_scope: "test", p_tickets: [], p_deleted: table.tickets.map((ticket) => ticket.id), p_counter: 0 });
  else if (USES_SUPABASE) await writeValue(name, cleanSav(null));
  else if (READ_ONLY) (memory.__sav ??= {})[name] = cleanSav(null);
  else fs.rmSync(file(name), { force: true });
}
