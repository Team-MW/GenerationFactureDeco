import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, READ_ONLY, ensureDataDir } from "./settings";
import { USES_SUPABASE, readValue, writeValue } from "./supabase";

/**
 * Plans du magasin (magasin entier, showroom, dépôts…). Chaque plan est un rectangle mesuré en mètres, dans lequel
 * on pose des zones (showroom, réserve, caisse…), des murs et des meubles. Le même dessin sert au plan 2D et au plan 3D.
 * Enregistrés dans la table des paramètres (clé « gestion_plans »), ou dans data/plans.json sans base de données.
 * Les plans sont les mêmes en mode réel et en mode test.
 */
export type PlanKind = "zone" | "mur" | "meuble";

export interface PlanItem {
  id: string;
  name: string;
  kind: PlanKind;
  /** Position du coin haut-gauche, en mètres depuis le coin haut-gauche du plan. */
  x: number;
  y: number;
  /** Largeur et profondeur au sol, en mètres. */
  w: number;
  d: number;
  /** Hauteur en mètres (plan 3D). Une zone n'a pas de hauteur : c'est une surface au sol. */
  h: number;
  /** Couleur « #rrggbb ». */
  color: string;
}

export interface Plan {
  id: string;
  name: string;
  /** Dimensions du local, en mètres. */
  width: number;
  depth: number;
  items: PlanItem[];
}

const KEY = "gestion_plans";
const FILE = path.join(DATA_DIR, "plans.json");
const memory = globalThis as unknown as { __plans?: Plan[] };

const text = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);
/** Nombre borné, arrondi au centimètre. */
const meters = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(Math.min(max, Math.max(min, n)) * 100) / 100 : fallback;
};
const ident = (value: unknown, fallback: string) => text(value, 24).replace(/[^A-Za-z0-9_-]/g, "") || fallback;

/** Plans proposés la première fois : vides, aux dimensions à corriger. */
export const DEFAULT_PLANS: Plan[] = [
  { id: "magasin", name: "Magasin entier", width: 30, depth: 20, items: [] },
  { id: "showroom", name: "Showroom", width: 20, depth: 12, items: [] },
];

export function cleanPlans(input: unknown): Plan[] {
  const list = (Array.isArray(input) ? input : []).slice(0, 12).map((plan, index) => {
    const width = meters(plan?.width, 2, 200, 20);
    const depth = meters(plan?.depth, 2, 200, 12);
    return {
      id: ident(plan?.id, `plan${index + 1}`),
      name: text(plan?.name, 40) || `Plan ${index + 1}`,
      width,
      depth,
      items: (Array.isArray(plan?.items) ? plan.items : []).slice(0, 400).map((item: Partial<PlanItem> | undefined, n: number): PlanItem => {
        const kind: PlanKind = item?.kind === "mur" || item?.kind === "meuble" ? item.kind : "zone";
        const w = meters(item?.w, 0.1, width, 1);
        const d = meters(item?.d, 0.1, depth, 1);
        return {
          id: ident(item?.id, `e${n + 1}`),
          name: text(item?.name, 40),
          kind,
          // Un élément reste toujours entièrement dans le local.
          x: meters(item?.x, 0, width - w, 0),
          y: meters(item?.y, 0, depth - d, 0),
          w,
          d,
          h: kind === "zone" ? 0 : meters(item?.h, 0.05, 6, kind === "mur" ? 2.5 : 0.8),
          color: /^#[0-9a-f]{6}$/i.test(String(item?.color)) ? String(item?.color).toLowerCase() : "#cbd5e1",
        };
      }),
    };
  });
  // Deux plans ne portent jamais le même identifiant.
  const seen = new Set<string>();
  return list.map((plan, index) => {
    const id = seen.has(plan.id) ? `${plan.id}-${index + 1}` : plan.id;
    seen.add(id);
    return { ...plan, id };
  });
}

export async function getPlans(): Promise<Plan[]> {
  let stored: unknown = null;
  if (USES_SUPABASE) stored = await readValue<Plan[]>(KEY);
  else if (READ_ONLY) stored = memory.__plans;
  else {
    try {
      stored = JSON.parse(fs.readFileSync(FILE, "utf8"));
    } catch {
      stored = null;
    }
  }
  const plans = cleanPlans(stored);
  return plans.length ? plans : DEFAULT_PLANS;
}

export async function savePlans(input: unknown): Promise<Plan[]> {
  const value = cleanPlans(input);
  if (USES_SUPABASE) await writeValue(KEY, value);
  else if (READ_ONLY) memory.__plans = value;
  else {
    ensureDataDir();
    fs.writeFileSync(FILE, JSON.stringify(value, null, 2));
  }
  return value;
}
