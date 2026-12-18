import fs from "node:fs";
import path from "node:path";
import { currentScope } from "./orders/store";
import { DATA_DIR, READ_ONLY, ensureDataDir } from "./settings";
import { StoreError, USES_SUPABASE, readValue, replaceValueIfVersion, writeValue } from "./supabase";

/**
 * Maquette 3D (public/magasin) : tout ce qui a été changé par rapport au magasin dessiné.
 * Enregistré dans la table des paramètres (deco_settings), clé « magasin_plan » : aucune table à créer.
 * Sans base : data/magasin_plan.json. Le mode test a son propre plan.
 */
export interface ItemEdit {
  /** Nom, prix affiché, note, couleur « #rrggbb » ; `h` = retiré du magasin. Un champ absent garde la valeur d'origine. */
  n?: string;
  p?: string;
  t?: string;
  c?: string;
  h?: 1;
}

export interface StoreLayout {
  /** Repère du meuble → [x, z, rotation], en mètres et en radians. Un meuble absent est à sa place d'origine. */
  items: Record<string, [number, number, number]>;
  edits: Record<string, ItemEdit>;
  /** Textes changés : « r1 » titre de la salle 1, « b1 » nom court de son bouton, « v0 » premier texte de la visite guidée… */
  titles: Record<string, string>;
  /** Meubles ajoutés : [repère, repère du modèle copié]. */
  added: [string, string][];
}

export interface StorePlan extends StoreLayout {
  version: number;
}

export class PlanConflict extends StoreError {}

const EMPTY: StorePlan = { version: 0, items: {}, edits: {}, titles: {}, added: [] };
const REF = /^(?=.)[A-Z]?\d{0,3}$/;
const MAX_ITEMS = 600;

/* ───────────── Petit rangement versionné, commun au plan et à l'équipe ───────────── */

const memory = globalThis as unknown as { __magasin?: Record<string, unknown> };
const keyFor = async (name: string) => ((await currentScope()) === "test" ? `${name}_test` : name);
const fileFor = (key: string) => path.join(DATA_DIR, `${key}.json`);

export async function readDoc<T>(name: string): Promise<T | null> {
  const key = await keyFor(name);
  if (USES_SUPABASE) return readValue<T>(key);
  if (READ_ONLY) return (memory.__magasin?.[key] as T) ?? null;
  try {
    return JSON.parse(fs.readFileSync(fileFor(key), "utf8"));
  } catch {
    return null;
  }
}

/** Enregistre `next` si la version en place est toujours `expected` (0 = rien d'enregistré). Renvoie false sinon. */
export async function writeDoc(name: string, expected: number, next: { version: number }): Promise<boolean> {
  const key = await keyFor(name);
  if (USES_SUPABASE) {
    if (expected > 0) return replaceValueIfVersion(key, expected, next);
    await writeValue(key, next);
  } else if (READ_ONLY) {
    (memory.__magasin ??= {})[key] = next;
  } else {
    ensureDataDir();
    fs.writeFileSync(fileFor(key), JSON.stringify(next));
  }
  return true;
}

/* ───────────── Contrôles ───────────── */

const entriesOf = (input: unknown, max: number): [string, unknown][] => {
  if (input === undefined || input === null) return [];
  if (typeof input !== "object" || Array.isArray(input)) throw new StoreError("Plan illisible.");
  const entries = Object.entries(input as Record<string, unknown>);
  if (entries.length > max) throw new StoreError("Trop de meubles dans le plan.");
  return entries;
};
const checkRef = (ref: unknown): string => {
  if (typeof ref !== "string" || !REF.test(ref)) throw new StoreError("Repère de meuble inconnu.");
  return ref;
};
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "");

/** Vérifie tout ce qui vient du navigateur. */
export function cleanLayout(input: unknown): StoreLayout {
  const raw = (input ?? {}) as Partial<Record<keyof StoreLayout, unknown>>;
  if (!raw.items || typeof raw.items !== "object") throw new StoreError("Plan illisible.");
  const layout: StoreLayout = { items: {}, edits: {}, titles: {}, added: [] };
  for (const [ref, value] of entriesOf(raw.items, MAX_ITEMS)) {
    if (!Array.isArray(value) || value.length !== 3 || !value.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 100)) throw new StoreError("Position de meuble invalide.");
    layout.items[checkRef(ref)] = value.map((n: number) => Math.round(n * 1000) / 1000) as [number, number, number];
  }
  for (const [ref, value] of entriesOf(raw.edits, MAX_ITEMS)) {
    const source = (value ?? {}) as Record<string, unknown>;
    const edit: ItemEdit = {};
    const name = text(source.n, 60);
    const price = text(source.p, 30);
    const note = text(source.t, 300);
    if (name) edit.n = name;
    if (price) edit.p = price;
    if (note) edit.t = note;
    if (/^#[0-9a-f]{6}$/i.test(String(source.c))) edit.c = String(source.c).toLowerCase();
    if (source.h) edit.h = 1;
    if (Object.keys(edit).length) layout.edits[checkRef(ref)] = edit;
  }
  for (const [key, value] of entriesOf(raw.titles, 80)) {
    if (!/^[rbv]\d{1,2}$/.test(key)) throw new StoreError("Titre inconnu.");
    const title = text(value, key[0] === "v" ? 200 : 60);
    if (title) layout.titles[key] = title;
  }
  const added = Array.isArray(raw.added) ? raw.added : [];
  if (added.length > 300) throw new StoreError("Trop de meubles ajoutés : 300 au maximum.");
  for (const line of added) {
    if (!Array.isArray(line) || !/^Z\d{1,3}$/.test(String(line[0]))) throw new StoreError("Meuble ajouté illisible.");
    layout.added.push([String(line[0]), checkRef(line[1])]);
  }
  return layout;
}

/* ───────────── Plan ───────────── */

export async function getPlan(): Promise<StorePlan> {
  return { ...EMPTY, ...(await readDoc<StorePlan>("magasin_plan")) };
}

/** Enregistre le plan, sauf si quelqu'un d'autre l'a modifié depuis `expected`. */
export async function savePlan(expected: number, input: unknown): Promise<StorePlan> {
  const layout = cleanLayout(input);
  const current = await getPlan();
  const next: StorePlan = { version: current.version + 1, ...layout };
  if (current.version !== expected || !(await writeDoc("magasin_plan", expected, next))) {
    throw new PlanConflict("Quelqu'un a modifié le plan entre-temps. Rechargez la page, puis refaites vos changements.");
  }
  return next;
}
