/**
 * Planning du personnel : lecture et enregistrement.
 *
 * Tout le planning tient dans un seul document JSON, avec un numéro de version qui augmente à chaque écriture :
 *   - en ligne : table des paramètres (deco_settings), clé « planning_personnel » — aucune table à créer ;
 *   - en local : fichier data/planning.json.
 * Une écriture n'est acceptée que si la version n'a pas changé entre-temps : deux postes qui modifient en même temps
 * ne s'écrasent jamais, la seconde modification est rejouée sur les données à jour.
 */
import fs from "node:fs";
import path from "node:path";
import { currentScope } from "../orders/store";
import { DATA_DIR, READ_ONLY, ensureDataDir } from "../settings";
import { StoreError, USES_SUPABASE, readValue, replaceValueIfVersion, table, writeValue } from "../supabase";
import { applyAction } from "./actions";
import { DEFAULT_LISTS, LIST_KEYS, todayISO, type JournalLine, type Lists, type PlanningState } from "./logic";
import { seedDoc, type PlanningDoc } from "./seed";

const memory = globalThis as unknown as { __planning?: Record<string, PlanningDoc> };

const key = async () => ((await currentScope()) === "test" ? "planning_personnel_test" : "planning_personnel");
const file = (name: string) => path.join(DATA_DIR, `${name.replace("_personnel", "")}.json`);

/** Complète un document ancien ou incomplet : aucune liste ne manque jamais. */
function clean(raw: PlanningDoc): PlanningDoc {
  const settings = { ...DEFAULT_LISTS } as Lists;
  for (const list of LIST_KEYS) if (Array.isArray(raw.settings?.[list])) settings[list] = raw.settings[list];
  return {
    version: Number(raw.version) || 1,
    poles: raw.poles ?? [],
    employees: raw.employees ?? [],
    templates: raw.templates ?? [],
    shifts: raw.shifts ?? [],
    events: raw.events ?? [],
    exceptions: raw.exceptions ?? [],
    staff: raw.staff ?? [],
    settings,
    journal: raw.journal ?? [],
    nextId: Number(raw.nextId) || 1000,
  };
}

async function read(name: string): Promise<PlanningDoc | null> {
  if (USES_SUPABASE) return readValue<PlanningDoc>(name);
  if (READ_ONLY) return memory.__planning?.[name] ?? null;
  try {
    return JSON.parse(fs.readFileSync(file(name), "utf8"));
  } catch {
    return null;
  }
}

async function load(name: string): Promise<PlanningDoc> {
  const stored = await read(name);
  if (stored) return clean(stored);
  // Premier lancement : le planning de départ est créé et enregistré.
  const doc = seedDoc(todayISO());
  if (USES_SUPABASE) await writeValue(name, doc);
  else if (READ_ONLY) (memory.__planning ??= {})[name] = doc;
  else {
    ensureDataDir();
    fs.writeFileSync(file(name), JSON.stringify(doc));
  }
  return doc;
}

/** Numéro de version seul, sans charger tout le planning : c'est ce que demandent les postes toutes les 10 secondes. */
export async function planningVersion(): Promise<number> {
  const name = await key();
  if (!USES_SUPABASE) return (await load(name)).version;
  const rows = await table<{ version?: number | string; value?: { version?: number } }[]>(`deco_settings?select=version:value->version&key=eq.${encodeURIComponent(name)}`, { method: "GET" });
  const version = Number(rows?.[0]?.version ?? rows?.[0]?.value?.version);
  return Number.isFinite(version) && version > 0 ? version : (await load(name)).version;
}

/** L'état envoyé au navigateur : tout, avec seulement les modifications ponctuelles de la période demandée. */
export async function planningState(from: string, to: string): Promise<PlanningState> {
  const doc = await load(await key());
  const byPosition = <T extends { position: number }>(list: T[]) => [...list].sort((a, b) => a.position - b.position);
  return {
    version: doc.version,
    poles: byPosition(doc.poles),
    employees: byPosition(doc.employees),
    templates: doc.templates,
    shifts: doc.shifts.filter((shift) => shift.date >= from && shift.date <= to),
    events: doc.events,
    exceptions: doc.exceptions,
    staff: doc.staff,
    settings: doc.settings,
  };
}

/** Les 200 dernières lignes du journal, la plus récente d'abord. */
export async function planningJournal(): Promise<JournalLine[]> {
  return (await load(await key())).journal.slice(-200).reverse();
}

/** Applique une action et enregistre. Tout ou rien : en cas d'erreur, rien n'est écrit. */
export async function runPlanningAction(type: string, payload: unknown): Promise<number> {
  const name = await key();
  for (let attempt = 0; attempt < 6; attempt++) {
    const doc = await load(name);
    const version = doc.version;
    applyAction(doc, type, payload);
    doc.version = version + 1;
    if (!USES_SUPABASE) {
      if (READ_ONLY) (memory.__planning ??= {})[name] = doc;
      else {
        ensureDataDir();
        fs.writeFileSync(file(name), JSON.stringify(doc));
      }
      return doc.version;
    }
    if (await replaceValueIfVersion(name, version, doc)) return doc.version;
    // Un autre poste vient d'enregistrer : on repart de ses données.
  }
  throw new StoreError("Le planning est modifié par plusieurs postes en même temps. Réessayez.");
}
