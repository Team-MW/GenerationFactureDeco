/**
 * Rangement des pointages : un paquet par mois dans la table des paramètres (Supabase),
 *   « pointage_2026-12 »       → { version, punches } du mois (« pointage_test_2026-12 » en mode test)
 *   « pointage_code »          → le code secret écrit dans le QR code du magasin
 *   « pointage_liens »         → à quelle personne du planning appartient chaque compte qui pointe, et le jour de
 *                                son premier pointage (« pointage_test_liens » en mode test)
 *   « pointage_cloture_2027-01 » → les chiffres d'un mois figés par la Direction (« pointage_test_cloture_… » en mode test)
 * ou dans data/pointage.json sans base de données (en mémoire sur un serveur sans disque).
 *
 * Deux personnes peuvent pointer à la même seconde : chaque écriture vérifie le numéro de version du mois
 * et recommence si quelqu'un d'autre vient d'écrire. Aucun pointage n'est donc écrasé.
 */
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { currentScope } from "./orders/store";
import { parisDay, type Punch } from "./pointage";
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

/* ───────────── Réglages de la page « Pointages et absences » ───────────── */

/**
 * `links`   : compte (son « who ») → identifiant de la personne du planning ; 0 = ce compte ne compte pour personne
 *             (la Direction, un compte d'essai). Seule la Direction écrit ici : rien n'est relié tout seul.
 * `names`   : compte → son nom, pour l'afficher les mois où il n'a pas pointé.
 * `since`   : compte → jour de son tout premier pointage.
 * `from`    : personne du planning → jour choisi par la Direction à partir duquel on lui compte ses absences.
 * `closed`  : jours où le magasin était fermé (personne n'était attendu).
 * `opened`  : jours où personne n'a scanné mais où la Direction a confirmé que le magasin était ouvert
 *             (ceux qui n'ont pas pointé sont alors comptés absents).
 * `scanned` : mois à partir duquel `since` doit être relu (les mois d'avant sont déjà connus).
 */
export interface PointageLinks {
  version: number;
  links: Record<string, number>;
  names: Record<string, string>;
  since: Record<string, string>;
  from: Record<string, string>;
  closed: string[];
  opened: string[];
  scanned: string;
}

const START_MONTH = "2026-12";
const linksKey = async () => `pointage_${(await currentScope()) === "test" ? "test_" : ""}liens`;
/** Un jour qui existe vraiment (« 2027-01-32 » est refusé : il ferait tomber les calculs de date). */
const isDay = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T12:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
};
const record = <T>(value: unknown, keep: (item: unknown) => item is T): Record<string, T> => {
  const result: Record<string, T> = {};
  if (value && typeof value === "object") for (const [key, item] of Object.entries(value)) if (key && keep(item)) result[key] = item;
  return result;
};
function tidyLinks(value: Partial<PointageLinks> | null): PointageLinks {
  return {
    version: Number(value?.version) > 0 ? Number(value?.version) : 0,
    links: record(value?.links, (id): id is number => Number.isInteger(id) && Number(id) >= 0),
    names: record(value?.names, (name): name is string => typeof name === "string"),
    since: record(value?.since, isDay),
    from: record(value?.from, isDay),
    closed: Array.isArray(value?.closed) ? [...new Set(value.closed.filter(isDay))].sort() : [],
    opened: Array.isArray(value?.opened) ? [...new Set(value.opened.filter(isDay))].sort() : [],
    scanned: typeof value?.scanned === "string" && validMonth(value.scanned) ? value.scanned : "",
  };
}

export async function getPointageLinks(): Promise<PointageLinks> {
  return tidyLinks(await read<PointageLinks>(await linksKey()));
}

/**
 * Modifie les réglages. `change` reçoit l'état à jour, le modifie et renvoie true s'il y a quelque chose à enregistrer.
 * Recommence si quelqu'un d'autre a écrit entre la lecture et l'écriture.
 */
export async function updatePointageLinks(change: (state: PointageLinks) => boolean): Promise<PointageLinks> {
  const key = await linksKey();
  for (let attempt = 0; attempt < 8; attempt++) {
    const current = tidyLinks(await read<PointageLinks>(key));
    const next: PointageLinks = { ...current, links: { ...current.links }, names: { ...current.names }, since: { ...current.since }, from: { ...current.from }, closed: [...current.closed], opened: [...current.opened] };
    if (!change(next)) return current;
    next.version = current.version + 1;
    if (!USES_SUPABASE) {
      localWrite(key, next);
      return next;
    }
    if (current.version === 0) {
      // Première écriture : la ligne n'existe pas encore. On l'écrit, puis on vérifie que c'est bien la nôtre qui est restée.
      await writeValue(key, next);
      const check = tidyLinks(await read<PointageLinks>(key));
      if (JSON.stringify({ ...check, version: 0 }) === JSON.stringify({ ...tidyLinks(next), version: 0 })) return next;
    } else if (await replaceValueIfVersion(key, current.version, next)) return next;
    await new Promise((resolve) => setTimeout(resolve, 40 + Math.random() * 120));
  }
  throw new StoreError("Le réglage n'a pas pu être enregistré. Réessayez dans un instant.");
}

const monthsFrom = (first: string, last: string) => {
  const months: string[] = [];
  let [year, month] = first.split("-").map(Number);
  while (`${year}-${String(month).padStart(2, "0")}` <= last && months.length < 240) {
    months.push(`${year}-${String(month).padStart(2, "0")}`);
    if (++month > 12) [year, month] = [year + 1, 1];
  }
  return months;
};

/**
 * Met à jour le jour du premier pointage (et le nom) de chaque compte, puis renvoie les réglages.
 * Les mois terminés ne sont lus qu'une fois : ensuite seul le mois en cours est relu. `currentMonth` : « AAAA-MM ».
 * Une panne à l'écriture ne bloque pas l'affichage : on renvoie ce qui a été calculé.
 */
export async function syncPointageLinks(currentMonth: string, attempt = 0): Promise<PointageLinks> {
  const state = await getPointageLinks();
  const first = state.scanned && state.scanned >= START_MONTH && state.scanned <= currentMonth ? state.scanned : START_MONTH;
  const punches = await getPunches(monthsFrom(first, currentMonth));
  const since: Record<string, string> = {};
  const names: Record<string, string> = {};
  for (const punch of [...punches].sort((a, b) => a.at.localeCompare(b.at))) {
    const time = Date.parse(punch.at);
    if (!Number.isFinite(time)) continue;
    const day = parisDay(time);
    if (!since[punch.who] || day < since[punch.who]) since[punch.who] = day;
    if (punch.name) names[punch.who] = punch.name;
  }
  let stale = false;
  const apply = (target: PointageLinks) => {
    // Les mois relus dépendent des réglages lus au début. Si quelqu'un les a écrits entre-temps (un premier pointage
    // retiré demande de tout relire), on n'écrit rien ici : on recommence avec les bons mois, deux fois au plus.
    if (attempt < 2 && target !== state && target.version !== state.version) {
      stale = true;
      return false;
    }
    let changed = target.scanned !== currentMonth;
    target.scanned = currentMonth;
    for (const [who, day] of Object.entries(since)) {
      if (!target.since[who] || day < target.since[who]) {
        target.since[who] = day;
        changed = true;
      }
    }
    for (const [who, name] of Object.entries(names)) {
      if (target.names[who] !== name) {
        target.names[who] = name;
        changed = true;
      }
    }
    return changed;
  };
  try {
    const saved = await updatePointageLinks(apply);
    return stale ? syncPointageLinks(currentMonth, attempt + 1) : saved;
  } catch (error) {
    console.error("[pointage] premiers pointages non enregistrés", error);
    apply(state);
    return state;
  }
}

/** Un pointage a été ajouté à la main, peut-être dans un mois déjà lu : on avance le premier pointage du compte s'il le faut. */
export async function noteFirstPunch(who: string, name: string, day: string): Promise<void> {
  if (!who || !isDay(day)) return;
  try {
    await updatePointageLinks((state) => {
      const earlier = !state.since[who] || day < state.since[who];
      const renamed = Boolean(name) && state.names[who] !== name;
      if (earlier) state.since[who] = day;
      if (renamed) state.names[who] = name;
      return earlier || renamed;
    });
  } catch (error) {
    console.error("[pointage] premier pointage non noté", error);
  }
}

/** Un pointage a été retiré : si c'était le premier du compte, on oublie ce jour et tout sera relu au prochain affichage. */
export async function forgetFirstPunch(who: string, day: string): Promise<void> {
  try {
    await updatePointageLinks((state) => {
      // Son premier pointage connu est plus ancien : rien ne change. Sinon (c'était lui, ou il n'est pas encore
      // noté), on l'oublie et tout est relu : l'écriture prévient aussi un affichage en cours.
      if (state.since[who] && state.since[who] < day) return false;
      delete state.since[who];
      state.scanned = "";
      return true;
    });
  } catch (error) {
    console.error("[pointage] premier pointage non oublié", error);
  }
}

/* ───────────── Clôture d'un mois ───────────── */

/**
 * Les chiffres d'un mois, figés par la Direction une fois la paie préparée. Le planning ne garde pas d'historique :
 * sans clôture, changer une semaine type ou un lien de compte recalcule aussi les mois passés.
 */
export interface MonthClosure<T> {
  /** Quand le mois a été clôturé (instant ISO). */
  at: string;
  by: string;
  data: T;
}

const closureKey = async (month: string) => `pointage_${(await currentScope()) === "test" ? "test_" : ""}cloture_${month}`;

export async function getClosure<T>(month: string): Promise<MonthClosure<T> | null> {
  if (!validMonth(month)) return null;
  const value = await read<Partial<MonthClosure<T>>>(await closureKey(month));
  if (!value || typeof value.at !== "string" || !value.at || !value.data || typeof value.data !== "object") return null;
  return { at: value.at, by: typeof value.by === "string" ? value.by : "", data: value.data as T };
}

/** Enregistre la clôture d'un mois ; `null` la retire (le mois est rouvert). */
export async function setClosure<T>(month: string, closure: MonthClosure<T> | null): Promise<void> {
  if (!validMonth(month)) throw new StoreError("Mois invalide.");
  const key = await closureKey(month);
  const value = closure ?? { at: "", by: "", data: null };
  if (USES_SUPABASE) await writeValue(key, value);
  else localWrite(key, value);
}
