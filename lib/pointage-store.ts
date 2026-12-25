/**
 * Rangement des pointages : un paquet par mois dans la table des paramètres (Supabase),
 *   « pointage_2026-12 »       → { version, punches } du mois (« pointage_test_2026-12 » en mode test)
 *   « pointage_code »          → le code secret écrit dans le QR code du magasin
 * ou dans data/pointage.json sans base de données (en mémoire sur un serveur sans disque).
 *
 * Deux personnes peuvent pointer à la même seconde : chaque écriture vérifie le numéro de version du mois
 * et recommence si quelqu'un d'autre vient d'écrire. Aucun pointage n'est donc écrasé.
 */
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { currentScope } from "./orders/store";
import type { Punch } from "./pointage";
import { DATA_DIR, READ_ONLY, ensureDataDir } from "./settings";
import { StoreError, USES_SUPABASE, readValue, replaceValueIfVersion, writeValue } from "./supabase";

interface MonthValue {
  version: number;
  punches: Punch[];
}

const CODE_KEY = "pointage_code";
const FILE = path.join(DATA_DIR, "pointage.json");
const memory = globalThis as unknown as { __pointage?: Record<string, unknown> };

const validMonth = (month: string) => /^\d{4}-\d{2}$/.test(month);
const monthKey = async (month: string) => `pointage_${(await currentScope()) === "test" ? "test_" : ""}${month}`;

function localAll(): Record<string, unknown> {
  if (READ_ONLY) return (memory.__pointage ??= {});
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return {};
  }
}

function localWrite(key: string, value: unknown) {
  const all = localAll();
  all[key] = value;
  if (!READ_ONLY) {
    ensureDataDir();
    fs.writeFileSync(FILE, JSON.stringify(all));
  }
}

async function read<T>(key: string): Promise<T | null> {
  if (USES_SUPABASE) return readValue<T>(key);
  return (localAll()[key] as T | undefined) ?? null;
}

const tidy = (value: MonthValue | null): MonthValue => ({ version: Number(value?.version) > 0 ? Number(value?.version) : 0, punches: Array.isArray(value?.punches) ? value.punches.filter((p) => p && typeof p.at === "string" && typeof p.who === "string") : [] });

/** Les pointages de plusieurs mois (« AAAA-MM »), réunis. */
export async function getPunches(months: string[]): Promise<Punch[]> {
  const wanted = [...new Set(months.filter(validMonth))];
  const values = await Promise.all(wanted.map(async (month) => tidy(await read<MonthValue>(await monthKey(month)))));
  return values.flatMap((value) => value.punches);
}

/**
 * Modifie les pointages d'un mois. `change` reçoit la liste à jour et renvoie la nouvelle liste (ou lève une erreur
 * pour refuser). Recommence si quelqu'un d'autre a écrit entre la lecture et l'écriture.
 */
export async function updateMonth<T>(month: string, change: (punches: Punch[]) => { punches: Punch[]; result: T }): Promise<T> {
  if (!validMonth(month)) throw new StoreError("Mois invalide.");
  const key = await monthKey(month);
  for (let attempt = 0; attempt < 8; attempt++) {
    const current = tidy(await read<MonthValue>(key));
    const { punches, result } = change([...current.punches]);
    const next: MonthValue = { version: current.version + 1, punches };
    if (!USES_SUPABASE) {
      localWrite(key, next);
      return result;
    }
    if (current.version === 0) {
      // Premier pointage du mois : la ligne n'existe pas encore. On l'écrit, puis on vérifie que c'est bien la nôtre qui est restée.
      await writeValue(key, next);
      const check = tidy(await read<MonthValue>(key));
      if (punches.every((p) => check.punches.some((q) => q.id === p.id))) return result;
    } else if (await replaceValueIfVersion(key, current.version, next)) return result;
    await new Promise((resolve) => setTimeout(resolve, 40 + Math.random() * 120));
  }
  throw new StoreError("Le pointage n'a pas pu être enregistré. Réessayez dans un instant.");
}

/** Le code secret du QR code. Créé au premier besoin. */
export async function getCode(): Promise<string> {
  const stored = await read<{ code?: string }>(CODE_KEY);
  if (typeof stored?.code === "string" && /^[a-f0-9]{16,64}$/.test(stored.code)) return stored.code;
  return renewCode();
}

/** Change le code : l'ancien QR code ne permet plus de pointer. */
export async function renewCode(): Promise<string> {
  const code = randomBytes(12).toString("hex");
  if (USES_SUPABASE) await writeValue(CODE_KEY, { code, at: new Date().toISOString() });
  else localWrite(CODE_KEY, { code, at: new Date().toISOString() });
  return code;
}
