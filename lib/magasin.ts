import fs from "node:fs";
import path from "node:path";
import { currentScope } from "./orders/store";
import { DATA_DIR, READ_ONLY, ensureDataDir } from "./settings";
import { StoreError, USES_SUPABASE, readValue, replaceValueIfVersion, writeValue } from "./supabase";

/**
 * Plan de la maquette 3D (public/magasin) : la place des meubles qui ont été déplacés.
 * Enregistré dans la table des paramètres (deco_settings), clé « magasin_plan » : aucune table à créer.
 * Sans base : data/magasin_plan.json. Le mode test a son propre plan.
 */
export interface StorePlan {
  version: number;
  /** Repère du meuble → [x, z, rotation], en mètres et en radians. Un meuble absent est à sa place d'origine. */
  items: Record<string, [number, number, number]>;
}

export class PlanConflict extends StoreError {}

const EMPTY: StorePlan = { version: 0, items: {} };
const memory = globalThis as unknown as { __magasin?: Record<string, StorePlan> };
const keyFor = (scope: string) => (scope === "test" ? "magasin_plan_test" : "magasin_plan");
const fileFor = (scope: string) => path.join(DATA_DIR, `${keyFor(scope)}.json`);

/** Vérifie les positions venues du navigateur. */
export function cleanItems(input: unknown): StorePlan["items"] {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new StoreError("Plan illisible.");
  const entries = Object.entries(input as Record<string, unknown>);
  if (entries.length > 400) throw new StoreError("Trop de meubles dans le plan.");
  const items: StorePlan["items"] = {};
  for (const [ref, value] of entries) {
    if (!/^[A-Z]?\d{0,3}$/.test(ref) || !ref) throw new StoreError("Repère de meuble inconnu.");
    if (!Array.isArray(value) || value.length !== 3 || !value.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 100)) throw new StoreError("Position de meuble invalide.");
    items[ref] = value.map((n: number) => Math.round(n * 1000) / 1000) as [number, number, number];
  }
  return items;
}

export async function getPlan(): Promise<StorePlan> {
  const scope = await currentScope();
  if (USES_SUPABASE) return (await readValue<StorePlan>(keyFor(scope))) ?? EMPTY;
  if (READ_ONLY) return memory.__magasin?.[scope] ?? EMPTY;
  try {
    return JSON.parse(fs.readFileSync(fileFor(scope), "utf8"));
  } catch {
    return EMPTY;
  }
}

/** Enregistre le plan, sauf si quelqu'un d'autre l'a modifié depuis `expected`. */
export async function savePlan(expected: number, input: unknown): Promise<StorePlan> {
  const scope = await currentScope();
  const items = cleanItems(input);
  const current = await getPlan();
  const next: StorePlan = { version: current.version + 1, items };
  const conflict = new PlanConflict("Quelqu'un a modifié le plan entre-temps. Rechargez la page, puis refaites vos déplacements.");
  if (current.version !== expected) throw conflict;
  if (USES_SUPABASE) {
    if (current.version === 0) await writeValue(keyFor(scope), next);
    else if (!(await replaceValueIfVersion(keyFor(scope), expected, next))) throw conflict;
  } else if (READ_ONLY) {
    (memory.__magasin ??= {})[scope] = next;
  } else {
    ensureDataDir();
    fs.writeFileSync(fileFor(scope), JSON.stringify(next));
  }
  return next;
}
