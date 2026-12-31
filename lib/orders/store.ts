import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, READ_ONLY, ensureDataDir } from "../settings";
import { after } from "next/server";
import { note, resetNotes } from "../actor";
import { fillCategories } from "./classify";
import { cookies } from "next/headers";
import { StoreError, USES_SUPABASE, readValue, replaceValueIfVersion, rpc, table, writeValue } from "../supabase";
import { demoDb } from "./demo";
import { createCache } from "../swr";
import { readEntry } from "../supabase";
import type { Article, Db, Extra, Order, Payment, Refund, ShopId, Signature, OrderInvoice } from "./types";

/**
 * Stockage des articles et des commandes.
 *
 * - Si SUPABASE_URL et SUPABASE_SECRET_KEY sont définies : base Supabase (tables et
 *   fonctions décrites dans le dossier DB/). C'est le mode à utiliser en ligne.
 * - Sinon : fichier local data/gestion.json (pratique pour essayer sur son ordinateur).
 *
 * Toute l'application passe par loadDb() et mutate().
 */
const empty = (): Db => ({ articles: [], orders: [], counters: {}, depot: null });

const globals = globalThis as unknown as { __gestionQueue?: Promise<unknown> };

interface ArticleRow {
  id: string;
  name: string;
  reference: string;
  category?: string | null;
  dimensions?: string | null;
  color?: string | null;
  price: number;
  stock: number;
  created_at: string;
  // Fiche du produit en colonnes (script DB/07). Absentes tant que le script n'a pas été lancé :
  // la fiche vient alors du bloc « gestion_fiches ».
  supplier?: string | null;
  fabric?: string | null;
  color_code?: string | null;
  orientation?: string | null;
  showroom?: number | null;
  cost?: number | null;
  transport?: number | null;
  truck_cost?: number | null;
  truck_units?: number | null;
  truck_id?: string | null;
  truck_qty?: number | null;
  customs_rate?: number | null;
  customs_fixed?: number | null;
  fees?: number | null;
  extras?: Record<string, number> | null;
}

/** true quand la base range la fiche du produit dans ses propres colonnes (script DB/07 lancé). */
const hasSheetColumns = (row: ArticleRow | undefined) => typeof row?.supplier === "string";

/** La fiche d'un article lue dans les colonnes de sa ligne. */
const sheetFromColumns = (r: ArticleRow): Partial<Sheet> => ({
  category: r.category ?? "",
  dimensions: r.dimensions ?? "",
  color: r.color ?? "",
  supplier: r.supplier ?? "",
  fabric: r.fabric ?? "",
  colorCode: r.color_code ?? "",
  orientation: r.orientation ?? "",
  showroom: Number(r.showroom ?? 0),
  cost: Number(r.cost ?? 0),
  transport: Number(r.transport ?? 0),
  truckCost: Number(r.truck_cost ?? 0),
  truckUnits: Number(r.truck_units ?? 0),
  truckId: r.truck_id ?? "",
  truckQty: Number(r.truck_qty ?? 0),
  customsRate: Number(r.customs_rate ?? 0),
  customsFixed: Number(r.customs_fixed ?? 0),
  fees: Number(r.fees ?? 0),
  extras: r.extras && typeof r.extras === "object" ? r.extras : {},
});

interface OrderRow {
  id: string;
  number: string;
  created_at: string;
  customer: Order["customer"];
  lines: Order["lines"];
  discount: Order["discount"];
  delivery: Order["delivery"];
  scheduled_date: string | null;
  slot: Order["slot"];
  prepared: boolean;
  prepared_at: string | null;
  reminded: boolean;
  status: Order["status"];
  done_at: string | null;
  geo: Order["geo"];
  history: Order["history"];
  /** Champs ajoutés après coup, regroupés pour éviter une migration à chaque évolution. */
  extra: { shop?: ShopId; observations?: string; paid?: number; time?: string; payments?: Payment[]; extras?: Extra[]; geoFailed?: boolean; emails?: Order["emails"]; signToken?: string; signature?: Signature | null; refund?: Refund | null; invoice?: OrderInvoice | null; hideDiscount?: boolean; bonDate?: string; event?: string } | null;
}

/**
 * Fiche d'un article au-delà de son nom, son prix et son stock : catégorie, dimensions, coloris, fournisseur,
 * prix d'achat et transport. Ces fiches sont enregistrées ensemble dans la table des paramètres
 * (clé « gestion_fiches », identifiant d'article → fiche) : aucune colonne à ajouter à la base quand un champ
 * s'ajoute. Si les colonnes catégorie / dimensions / coloris existent (script DB/06_inventaire.sql), elles
 * servent de valeur de départ pour les articles qui n'ont pas encore de fiche.
 */
type Sheet = Pick<Article, "category" | "dimensions" | "color" | "supplier" | "fabric" | "colorCode" | "orientation" | "showroom" | "cost" | "transport" | "truckCost" | "truckUnits" | "truckId" | "truckQty" | "customsRate" | "customsFixed" | "fees" | "extras">;
type Sheets = Record<string, Partial<Sheet>>;
const SHEETS_KEY = "gestion_fiches";
/**
 * Local de stockage de chaque produit (identifiant d'article → « portet », « mirail » ou « both »), enregistré dans la
 * table des paramètres : aucune colonne à ajouter à la base.
 */
const LOCATIONS_KEY = "gestion_locaux";
type Locations = Record<string, string>;
/** Commandes passées aux fournisseurs et pas encore reçues (identifiant d'article → quantité et jour), même rangement que les locaux. */
const SUPPLIER_ORDERS_KEY = "gestion_commandes_fournisseur";
type SupplierOrders = Record<string, { qty: number; at: string }>;
const onOrderOf = (a: Article) => `${a.onOrder || 0}|${a.onOrderAt || ""}`;
const sheetOf = (a: Article): Sheet => ({ category: a.category, dimensions: a.dimensions, color: a.color, supplier: a.supplier, fabric: a.fabric, colorCode: a.colorCode, orientation: a.orientation, showroom: a.showroom, cost: a.cost, transport: a.transport, truckCost: a.truckCost, truckUnits: a.truckUnits, truckId: a.truckId, truckQty: a.truckQty, customsRate: a.customsRate, customsFixed: a.customsFixed, fees: a.fees, extras: a.extras });

const articleFromRow = (r: ArticleRow, sheet: Partial<Sheet> | undefined): Article => ({
  id: r.id,
  name: r.name,
  reference: r.reference,
  category: sheet?.category ?? r.category ?? "",
  dimensions: sheet?.dimensions ?? r.dimensions ?? "",
  color: sheet?.color ?? r.color ?? "",
  supplier: sheet?.supplier ?? "",
  fabric: typeof sheet?.fabric === "string" ? sheet.fabric : "",
  colorCode: typeof sheet?.colorCode === "string" ? sheet.colorCode : "",
  orientation: typeof sheet?.orientation === "string" ? sheet.orientation : "",
  showroom: Math.max(0, Math.floor(Number(sheet?.showroom ?? 0) || 0)),
  location: "",
  onOrder: 0,
  onOrderAt: "",
  cost: Number(sheet?.cost ?? 0) || 0,
  transport: Number(sheet?.transport ?? 0) || 0,
  truckCost: Number(sheet?.truckCost ?? 0) || 0,
  truckUnits: Number(sheet?.truckUnits ?? 0) || 0,
  truckId: typeof sheet?.truckId === "string" ? sheet.truckId : "",
  truckQty: Number(sheet?.truckQty ?? 0) || 0,
  customsRate: Number(sheet?.customsRate ?? 0) || 0,
  customsFixed: Number(sheet?.customsFixed ?? 0) || 0,
  fees: Number(sheet?.fees ?? 0) || 0,
  extras: sheet?.extras && typeof sheet.extras === "object" ? { ...sheet.extras } : {},
  price: Number(r.price),
  stock: Number(r.stock),
  createdAt: r.created_at,
});

const articleToRow = (a: Article): ArticleRow => ({
  id: a.id,
  name: a.name,
  reference: a.reference,
  category: a.category,
  dimensions: a.dimensions,
  color: a.color,
  price: a.price,
  stock: a.stock,
  created_at: a.createdAt,
  // Toujours envoyée : la base l'écrit dans ses colonnes si elles existent, sinon elle l'ignore.
  supplier: a.supplier,
  fabric: a.fabric,
  color_code: a.colorCode,
  orientation: a.orientation,
  showroom: Math.min(a.showroom, 2_000_000_000),
  cost: a.cost,
  transport: a.transport,
  truck_cost: a.truckCost,
  truck_units: a.truckUnits,
  truck_id: a.truckId,
  truck_qty: a.truckQty,
  customs_rate: a.customsRate,
  customs_fixed: a.customsFixed,
  fees: a.fees,
  extras: a.extras,
});

/** Une commande réglée avant l'existence du détail des encaissements reçoit une ligne unique équivalente. */
function withPayments(order: Order): Order {
  if (order.paid > 0 && order.payments.length === 0) {
    order.payments = [{ at: order.createdAt, amount: order.paid, method: "", by: "magasin" }];
  }
  return order;
}

const orderFromRow = (r: OrderRow): Order => withPayments({
  id: r.id,
  number: r.number,
  createdAt: r.created_at,
  shop: r.extra?.shop ?? "toulouse",
  observations: r.extra?.observations ?? "",
  paid: Number(r.extra?.paid ?? 0),
  payments: r.extra?.payments ?? [],
  extras: r.extra?.extras ?? [],
  customer: { ...r.customer, email: r.customer.email ?? "" },
  lines: r.lines,
  discount: r.discount,
  delivery: r.delivery,
  scheduledDate: r.scheduled_date,
  slot: r.slot,
  time: r.extra?.time ?? "",
  prepared: r.prepared,
  preparedAt: r.prepared_at,
  reminded: r.reminded,
  status: r.status,
  doneAt: r.done_at,
  geo: r.geo,
  geoFailed: r.extra?.geoFailed ?? false,
  emails: r.extra?.emails ?? [],
  history: r.history ?? [],
  signToken: r.extra?.signToken ?? "",
  signature: r.extra?.signature ?? null,
  refund: r.extra?.refund ?? null,
  invoice: r.extra?.invoice ?? null,
  hideDiscount: r.extra?.hideDiscount ?? false,
  bonDate: r.extra?.bonDate || undefined,
  event: r.extra?.event || undefined,
});

const orderToRow = (o: Order): OrderRow => ({
  id: o.id,
  number: o.number,
  created_at: o.createdAt,
  customer: o.customer,
  lines: o.lines,
  discount: o.discount,
  delivery: o.delivery,
  scheduled_date: o.scheduledDate,
  slot: o.slot,
  prepared: o.prepared,
  prepared_at: o.preparedAt,
  reminded: o.reminded,
  status: o.status,
  done_at: o.doneAt,
  geo: o.geo,
  history: o.history,
  extra: { shop: o.shop, observations: o.observations, paid: o.paid, time: o.time, payments: o.payments, extras: o.extras, geoFailed: o.geoFailed ?? false, emails: o.emails, signToken: o.signToken, signature: o.signature, refund: o.refund ?? null, invoice: o.invoice ?? null, hideDiscount: o.hideDiscount ?? false, bonDate: o.bonDate ?? "", event: o.event ?? "" },
});

async function loadRemote(): Promise<{ db: Db; version: number; columns: boolean }> {
  const [loaded, storedSheets, storedLocations, storedSupplierOrders] = await Promise.all([
    rpc<{ version?: number; counters?: Db["counters"]; depot?: Db["depot"]; articles?: ArticleRow[]; orders?: OrderRow[] } | null>("gestion_load"),
    readValue<Sheets>(SHEETS_KEY),
    readValue<Locations>(LOCATIONS_KEY),
    readValue<SupplierOrders>(SUPPLIER_ORDERS_KEY),
  ]);
  const locations = storedLocations ?? {};
  const supplierOrders = storedSupplierOrders ?? {};
  const raw = loaded ?? {};
  const sheets = storedSheets ?? {};
  // Script DB/07 lancé : la fiche est dans les colonnes de l'article, le bloc « gestion_fiches » n'est plus utilisé.
  const columns = hasSheetColumns(raw.articles?.[0]);
  return {
    version: Number(raw.version ?? 0),
    columns,
    db: {
      articles: (raw.articles ?? []).map((row) => ({ ...articleFromRow(row, columns ? sheetFromColumns(row) : sheets[row.id]), location: typeof locations[row.id] === "string" ? locations[row.id] : "", onOrder: Math.max(0, Math.floor(Number(supplierOrders[row.id]?.qty) || 0)), onOrderAt: String(supplierOrders[row.id]?.at ?? "") })),
      orders: (raw.orders ?? []).map(orderFromRow),
      counters: raw.counters ?? {},
      depot: raw.depot ?? null,
    },
  };
}

/**
 * Articles à supprimer pendant l'enregistrement en cours. La suppression est toujours demandée explicitement par
 * `removeArticle` : un article simplement absent de la liste (erreur de code) n'est jamais effacé de la base.
 */
const removals = new WeakMap<Db, Set<string>>();

/** Retire un article du stock. En base, sa ligne est effacée à l'enregistrement. */
export function removeArticle(db: Db, articleId: string): boolean {
  const at = db.articles.findIndex((a) => a.id === articleId);
  if (at < 0) return false;
  db.articles.splice(at, 1);
  removals.set(db, (removals.get(db) ?? new Set()).add(articleId));
  return true;
}

/** Lit, modifie, puis enregistre uniquement ce qui a changé. Recommence si un autre enregistrement est passé entre-temps. */
// Lectures : valeur de moins de 4 s servie telle quelle ; jusqu'à 20 s, servie puis rafraîchie derrière.
const remoteCache = createCache("gestion", loadRemote, 4000, 20000);

async function mutateRemote<T>(change: (db: Db) => T | Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const { db, version, columns } = await loadRemote();
    const before = new Map<string, string>();
    const sheetsBefore = new Map<string, string>();
    const locationsBefore = new Map<string, string>();
    const onOrderBefore = new Map<string, string>();
    for (const a of db.articles) {
      locationsBefore.set(a.id, a.location);
      onOrderBefore.set(a.id, onOrderOf(a));
      before.set(`a:${a.id}`, JSON.stringify(a));
      sheetsBefore.set(a.id, JSON.stringify(sheetOf(a)));
    }
    for (const o of db.orders) before.set(`o:${o.id}`, JSON.stringify(o));

    const result = await change(db);

    const changedArticles = db.articles.filter((a) => before.get(`a:${a.id}`) !== JSON.stringify(a));
    const articles = changedArticles.map(articleToRow);
    const orders = db.orders.filter((o) => before.get(`o:${o.id}`) !== JSON.stringify(o)).map(orderToRow);
    // Les fiches modifiées sont écrites d'abord : si l'enregistrement qui suit échoue, il sera rejoué ;
    // dans l'ordre inverse, un produit pourrait être créé sans sa fiche.
    const changedSheets = changedArticles.filter((a) => sheetsBefore.get(a.id) !== JSON.stringify(sheetOf(a)));
    // Avec les colonnes (script DB/07), la fiche part avec l'article dans gestion_save : une seule transaction.
    if (!columns && changedSheets.length > 0) {
      const sheets = (await readValue<Sheets>(SHEETS_KEY)) ?? {};
      for (const article of changedSheets) sheets[article.id] = sheetOf(article);
      await writeValue(SHEETS_KEY, sheets);
    }
    // Local de stockage : écrit à part, seulement quand il a changé (un nouveau produit sans local n'écrit rien).
    const moved = db.articles.filter((a) => (locationsBefore.get(a.id) ?? "") !== (a.location ?? ""));
    if (moved.length > 0) {
      const locations = (await readValue<Locations>(LOCATIONS_KEY)) ?? {};
      for (const article of moved) {
        if (article.location) locations[article.id] = article.location;
        else delete locations[article.id];
      }
      await writeValue(LOCATIONS_KEY, locations);
    }
    // Commandes fournisseur en cours : même principe.
    const reordered = db.articles.filter((a) => (onOrderBefore.get(a.id) ?? "0|") !== onOrderOf(a));
    if (reordered.length > 0) {
      const supplierOrders = (await readValue<SupplierOrders>(SUPPLIER_ORDERS_KEY)) ?? {};
      for (const article of reordered) {
        if (article.onOrder > 0) supplierOrders[article.id] = { qty: article.onOrder, at: article.onOrderAt };
        else delete supplierOrders[article.id];
      }
      await writeValue(SUPPLIER_ORDERS_KEY, supplierOrders);
    }
    const saved = await rpc<boolean>("gestion_save", {
      p_version: version,
      p_articles: articles,
      p_orders: orders,
      p_counters: db.counters,
      p_depot: db.depot,
    });
    if (saved === true) {
      // Articles supprimés : leur ligne est effacée (l'enregistrement ci-dessus ne sait qu'ajouter et modifier).
      // Seuls ceux qui existaient avant et ne sont plus dans la liste sont concernés.
      for (const articleId of removals.get(db) ?? []) {
        if (!before.has(`a:${articleId}`) || db.articles.some((a) => a.id === articleId)) continue;
        await table<null>(`deco_articles?id=eq.${encodeURIComponent(articleId)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
      }
      // La page qui se recharge après l'action retrouve ces données sans nouvel appel à la base.
      remoteCache.set({ db: structuredClone(db), version: version + 1, columns });
      return result;
    }
    // Conflit : quelqu'un d'autre vient d'enregistrer. On repart des données fraîches.
    await new Promise((resolve) => setTimeout(resolve, 40 + Math.random() * 120));
  }
  throw new StoreError("Trop de modifications en même temps. Réessayez.");
}

/* ───────────────────────── Fichier local ───────────────────────── */

const FILE = path.join(DATA_DIR, "gestion.json");

function loadFile(): Db {
  let text: string;
  try {
    text = fs.readFileSync(FILE, "utf8");
  } catch {
    return empty(); // premier lancement : pas encore de fichier
  }
  try {
    const db: Db = { ...empty(), ...JSON.parse(text) };
    for (const article of db.articles) withArticleDefaults(article);
    // Commandes enregistrées avant l'ajout de ces champs.
    for (const order of db.orders) {
      order.shop ??= "toulouse";
      order.observations ??= "";
      order.paid ??= 0;
      order.time ??= "";
      order.payments ??= [];
      order.extras ??= [];
      order.emails ??= [];
      order.signToken ??= "";
      order.signature ??= null;
      withPayments(order);
      order.customer.email ??= "";
    }
    return db;
  } catch {
    // Fichier abîmé : on s'arrête plutôt que de repartir de zéro et de réutiliser des numéros de bon.
    throw new StoreError("Le fichier data/gestion.json est illisible. Restaurez-le depuis une sauvegarde avant de continuer.");
  }
}

async function mutateFile<T>(change: (db: Db) => T | Promise<T>): Promise<T> {
  if (READ_ONLY) {
    throw new StoreError("Enregistrement impossible : la base de données n'est pas configurée sur la version en ligne.");
  }
  const db = loadFile();
  const result = await change(db);
  ensureDataDir();
  const temp = `${FILE}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(db, null, 2));
  fs.renameSync(temp, FILE);
  return result;
}

/* ───────────────────────── Mode test ───────────────────────── */

/**
 * Le mode test travaille sur un jeu de données à part (commandes fictives), jamais mélangé aux vraies.
 * Il s'active par un cookie posé depuis la page d'accueil : il est donc propre à chaque appareil.
 * Stockage : une seule valeur JSON { version, db } (table deco_settings, ou fichier local).
 */
export type Scope = "real" | "test";
export const TEST_COOKIE = "mode";

export async function currentScope(): Promise<Scope> {
  try {
    return (await cookies()).get(TEST_COOKIE)?.value === "test" ? "test" : "real";
  } catch {
    return "real"; // hors d'une requête (tâche de fond) : toujours les vraies données
  }
}

interface TestState {
  version: number;
  db: Db;
}

const TEST_KEY = "gestion_test";
const TEST_FILE = path.join(DATA_DIR, "gestion-test.json");
const testMemory = globalThis as unknown as { __gestionTest?: TestState };

async function readTest(): Promise<TestState | null> {
  if (USES_SUPABASE) return readValue<TestState>(TEST_KEY);
  if (READ_ONLY) return testMemory.__gestionTest ?? null;
  try {
    return JSON.parse(fs.readFileSync(TEST_FILE, "utf8"));
  } catch {
    return null;
  }
}

/** Enregistre le jeu de test. Renvoie false si une autre modification est passée entre-temps. */
async function writeTest(next: TestState, expectedVersion: number | null): Promise<boolean> {
  if (USES_SUPABASE) {
    if (expectedVersion === null) {
      await writeValue(TEST_KEY, next);
      return true;
    }
    return replaceValueIfVersion(TEST_KEY, expectedVersion, next);
  }
  if (READ_ONLY) {
    testMemory.__gestionTest = next;
    return true;
  }
  ensureDataDir();
  fs.writeFileSync(`${TEST_FILE}.tmp`, JSON.stringify(next, null, 2));
  fs.renameSync(`${TEST_FILE}.tmp`, TEST_FILE);
  return true;
}

/** Articles enregistrés avant l'ajout de la catégorie, des dimensions et du coloris. */
function withArticleDefaults(article: Article): Article {
  article.category ??= "";
  article.dimensions ??= "";
  article.color ??= "";
  article.supplier ??= "";
  article.fabric ??= "";
  article.colorCode ??= "";
  article.orientation ??= "";
  article.showroom ??= 0;
  article.location ??= "";
  article.onOrder ??= 0;
  article.onOrderAt ??= "";
  article.cost ??= 0;
  article.transport ??= 0;
  article.truckCost ??= 0;
  article.truckUnits ??= 0;
  article.truckId ??= "";
  article.truckQty ??= 0;
  article.customsRate ??= 0;
  article.customsFixed ??= 0;
  article.fees ??= 0;
  article.extras ??= {};
  return article;
}

/** Commandes de test enregistrées avant l'ajout de ces champs. */
function withDefaults(order: Order): Order {
  order.emails ??= [];
  order.signToken ??= "";
  order.signature ??= null;
  return order;
}

/** Charge le jeu de test ; le crée avec la simulation s'il n'existe pas encore. */
async function loadTest(): Promise<TestState> {
  const existing = await readTest();
  if (existing?.db) {
    for (const order of existing.db.orders) withDefaults(order);
    existing.db.articles.forEach(withArticleDefaults);
    return existing;
  }
  const fresh: TestState = { version: 1, db: demoDb() };
  await writeTest(fresh, null);
  return fresh;
}

const testCache = createCache("gestion-test", loadTest, 4000, 20000);

async function mutateTest<T>(change: (db: Db) => T | Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const state = await loadTest();
    const result = await change(state.db);
    const next = { version: state.version + 1, db: state.db };
    if (await writeTest(next, state.version)) {
      testCache.set(structuredClone(next));
      return result;
    }
    await new Promise((resolve) => setTimeout(resolve, 40 + Math.random() * 120));
  }
  throw new StoreError("Trop de modifications en même temps. Réessayez.");
}

/** Remet le jeu de test à zéro : recharge la simulation, datée d'aujourd'hui. */
export async function resetTestData(): Promise<void> {
  const current = await readTest();
  const next: TestState = { version: (current?.version ?? 0) + 1, db: demoDb() };
  await writeTest(next, null);
  testCache.set(structuredClone(next));
}

/* ───────────────────────── Interface commune ───────────────────────── */

/**
 * Après le script DB/07, une ancienne version du site encore en ligne continue d'écrire les fiches dans l'ancien bloc
 * « gestion_fiches », que la nouvelle version ne lit plus. Renvoie la date de la dernière écriture de ce bloc si elle
 * est postérieure à la mise à niveau, et les produits dont la fiche du bloc diffère des colonnes.
 */
export async function sheetDrift(): Promise<{ since: string | null; articles: string[] }> {
  if (!USES_SUPABASE) return { since: null, articles: [] };
  const [marker, block, fresh] = await Promise.all([readEntry<string>("migration_07_fiches"), readEntry<Sheets>(SHEETS_KEY), loadRemote()]);
  if (!marker || !block || !fresh.columns || Date.parse(block.updatedAt) <= Date.parse(marker.updatedAt) + 1000) return { since: null, articles: [] };
  const differs = (article: Article) => {
    const old = block.value[article.id];
    if (!old) return false;
    const current = sheetOf(article) as unknown as Record<string, unknown>;
    return Object.entries(old).some(([field, value]) => JSON.stringify(value ?? "") !== JSON.stringify(current[field] ?? ""));
  };
  return { since: block.updatedAt, articles: fresh.db.articles.filter(differs).map((a) => [a.name, a.dimensions, a.color].filter(Boolean).join(" · ")) };
}

/** Où et comment les vraies données sont rangées (page « État de la base »). */
export async function storageInfo(): Promise<{ database: boolean; sheetColumns: boolean }> {
  if (!USES_SUPABASE) return { database: false, sheetColumns: false };
  const fresh = await loadRemote();
  remoteCache.set(fresh);
  return { database: true, sheetColumns: fresh.columns };
}


export async function loadDb(): Promise<Db> {
  const scope = await currentScope();
  // Copie : une page ne doit jamais pouvoir modifier la valeur gardée en cache.
  const db = scope === "test" ? structuredClone((await testCache.read()).db) : USES_SUPABASE ? structuredClone((await remoteCache.read()).db) : loadFile();
  // Un produit sans catégorie (arrivé par une requête collée dans la base, ou d'avant le classement automatique) :
  // la page le montre déjà rangé, et le rangement est enregistré juste après l'envoi de la page (voir `withCategories`).
  // Après coup, et non tout de suite : loadDb peut être appelé pendant une autre modification, qui attendrait la sienne.
  if (db.articles.some((a) => !String(a.category ?? "").trim())) {
    fillCategories(db.articles);
    const save = () => mutateIn(scope, () => undefined).catch(() => undefined);
    try {
      after(save);
    } catch {
      void save();
    }
  }
  return db;
}

/**
 * Tout produit appartient à une catégorie : après chaque modification, ceux qui n'en ont pas sont rangés
 * automatiquement (lib/orders/classify.ts) avant l'enregistrement. Aucun produit n'est supprimé.
 */
function withCategories<T>(change: (db: Db) => T | Promise<T>): (db: Db) => Promise<T> {
  return async (db) => {
    const result = await change(db);
    for (const { article, category } of fillCategories(db.articles)) note(`Rangé automatiquement dans « ${category} »`, article.name, "/stock");
    return result;
  };
}

/** Lecture directe en base, sans cache : pour vérifier qu'un élément introuvable n'existe vraiment pas. */
export async function loadDbFresh(): Promise<Db> {
  if ((await currentScope()) === "test") {
    const fresh = await loadTest();
    testCache.set(structuredClone(fresh));
    return structuredClone(fresh.db);
  }
  if (!USES_SUPABASE) return loadFile();
  const fresh = await loadRemote();
  remoteCache.set(fresh);
  return structuredClone(fresh.db);
}

function enqueue<T>(scope: Promise<Scope>, change: (db: Db) => T | Promise<T>): Promise<T> {
  const start = scope.then((s) => () => (s === "test" ? mutateTest(change) : USES_SUPABASE ? mutateRemote(change) : mutateFile(change)));
  const run = () => start.then((go) => go());
  const next = (globals.__gestionQueue ?? Promise.resolve()).then(run, run);
  globals.__gestionQueue = next.catch(() => undefined);
  return next;
}

/** Applique une modification de façon atomique : les écritures de ce serveur sont exécutées une par une. */
export function mutate<T>(change: (db: Db) => T | Promise<T>): Promise<T> {
  // Le mode (réel ou test) est lu tout de suite, dans le contexte de la requête, avant la mise en file.
  // Chaque tentative repart d'une liste de notes vide : ce qui part au journal n'est jamais noté deux fois.
  return enqueue(
    currentScope(),
    withCategories((db) => {
      resetNotes();
      return change(db);
    }),
  );
}

/* ───────────── Accès sans cookie (page publique de signature) ───────────── */

/** Lit un jeu de données précis. `fresh` contourne le cache. Ne crée jamais le jeu de test. */
export async function loadScope(scope: Scope, fresh = false): Promise<Db> {
  if (scope === "test") {
    const state = await readTest();
    if (!state?.db) return empty();
    state.db.orders.forEach(withDefaults);
    state.db.articles.forEach(withArticleDefaults);
    return state.db;
  }
  if (!USES_SUPABASE) return loadFile();
  if (!fresh) return structuredClone((await remoteCache.read()).db);
  const loaded = await loadRemote();
  remoteCache.set(loaded);
  return structuredClone(loaded.db);
}

/** Comme mutate(), mais sur un jeu de données désigné explicitement. */
export function mutateIn<T>(scope: Scope, change: (db: Db) => T | Promise<T>): Promise<T> {
  return enqueue(Promise.resolve(scope), withCategories(change));
}

export { StoreError, USES_SUPABASE };
