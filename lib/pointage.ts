/**
 * Pointage : chaque personne pointe son arrivée et son départ en scannant le QR code du magasin,
 * et le temps passé dans l'entreprise est calculé à partir de ces pointages.
 *
 * Ce fichier ne contient que les règles de calcul (fonctions pures, sans dépendance) :
 *   - une journée = des paires « arrivée → départ » ; le temps de la journée est la somme de ces paires ;
 *   - une arrivée sans départ, aujourd'hui : la personne est présente, le temps court jusqu'à maintenant ;
 *   - une arrivée sans départ, un jour passé : « départ non pointé », ce temps-là n'est pas compté
 *     (la Direction corrige en ajoutant le départ) ;
 *   - les jours et les heures sont ceux de Paris.
 */

export type PunchKind = "in" | "out";

export interface Punch {
  id: string;
  /** Qui : l'adresse e-mail du compte (en minuscules), ou un nom si le compte n'en a pas. */
  who: string;
  /** Nom affiché au moment du pointage. */
  name: string;
  /** Horodatage ISO (UTC). */
  at: string;
  kind: PunchKind;
  /** Rempli quand le pointage a été ajouté à la main par la Direction : son nom. */
  by?: string;
}

export interface DaySummary {
  date: string;
  punches: Punch[];
  /** Minutes travaillées, temps en cours compris. */
  minutes: number;
  /** La personne est arrivée et n'est pas repartie, aujourd'hui : le temps court. Horodatage de cette arrivée. */
  since: string;
  /** Jour passé terminé sur une arrivée sans départ : temps non compté, à corriger. */
  forgotten: boolean;
}

const PARIS = "Europe/Paris";
const dateFormat = new Intl.DateTimeFormat("en-CA", { timeZone: PARIS });
const timeFormat = new Intl.DateTimeFormat("fr-FR", { timeZone: PARIS, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Jour (AAAA-MM-JJ) d'un horodatage, à l'heure de Paris. */
export const parisDay = (iso: string | number | Date) => dateFormat.format(new Date(iso));
/** Heure « 09:02 » d'un horodatage, à l'heure de Paris. */
export const parisClock = (iso: string | number | Date) => timeFormat.format(new Date(iso));

/** Jour + heure de Paris (« 2026-12-25 », « 09:02 ») → horodatage ISO. Chaîne vide si la saisie est invalide. */
export function parisIso(date: string, time: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return "";
  const [y, m, d] = date.split("-").map(Number);
  const [h, min] = time.split(":").map(Number);
  if (h > 23 || min > 59) return "";
  const guess = Date.UTC(y, m - 1, d, h, min);
  if (Number.isNaN(guess)) return "";
  // Décalage de Paris à cet instant : heure affichée à Paris − heure UTC.
  const shown = `${parisDay(guess)}T${parisClock(guess)}:00Z`;
  const offset = Date.parse(shown) - guess;
  return new Date(guess - offset).toISOString();
}

/** Mois « AAAA-MM » d'un jour. */
export const monthOf = (date: string) => date.slice(0, 7);

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Lundi de la semaine d'un jour. */
export function weekStart(date: string): string {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return addDays(date, -((day + 6) % 7));
}

/** Mois précédent ou suivant : « 2026-12 », +1 → « 2027-01 ». */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** « 7 h 30 », « 45 min », « 0 min ». */
export function duration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return `${h} h ${String(m).padStart(2, "0")}`;
}

/** Heures décimales pour un tableur : 450 minutes → « 7,50 ». */
export const decimalHours = (minutes: number) => (Math.max(0, minutes) / 60).toFixed(2).replace(".", ",");

const byTime = (a: Punch, b: Punch) => a.at.localeCompare(b.at);

/** Le temps d'une personne sur un jour, à partir de ses pointages de ce jour. `now` : l'instant présent (ms). */
export function summarizeDay(punches: Punch[], date: string, now: number): DaySummary {
  const list = punches.filter((p) => parisDay(p.at) === date).sort(byTime);
  let ms = 0;
  let start: number | null = null;
  let startIso = "";
  for (const punch of list) {
    const at = Date.parse(punch.at);
    if (punch.kind === "in") {
      // Deux arrivées de suite : la première compte.
      if (start === null) {
        start = at;
        startIso = punch.at;
      }
    } else if (start !== null) {
      ms += Math.max(0, at - start);
      start = null;
    }
  }
  const today = parisDay(now) === date;
  const running = start !== null && today;
  if (running) ms += Math.max(0, now - (start as number));
  return { date, punches: list, minutes: ms / 60000, since: running ? startIso : "", forgotten: start !== null && !today };
}

/** Prochain pointage attendu d'une personne aujourd'hui : un départ si elle est arrivée, sinon une arrivée. */
/**
 * Le code secret porté par le QR code du magasin (son texte est l'adresse « …/pointage?c=<code> »).
 * Chaîne vide si le QR code lu n'est pas celui du pointage.
 */
export function codeFromQr(text: string): string {
  try {
    const url = new URL(String(text).trim());
    return /\/pointage\/?$/.test(url.pathname) ? (url.searchParams.get("c") ?? "").trim() : "";
  } catch {
    return "";
  }
}

export function nextKind(punches: Punch[], who: string, now: number): PunchKind {
  const today = parisDay(now);
  const last = punches.filter((p) => p.who === who && parisDay(p.at) === today).sort(byTime).at(-1);
  return last?.kind === "in" ? "out" : "in";
}

export interface PersonSummary {
  who: string;
  name: string;
  /** Aujourd'hui. */
  today: DaySummary;
  /** Minutes de la semaine en cours (du lundi à aujourd'hui) et du mois affiché. */
  week: number;
  month: number;
  /** Jours du mois affiché où la personne a pointé, du plus récent au plus ancien. */
  days: DaySummary[];
  /** Nombre de jours avec un départ non pointé, dans le mois affiché. */
  forgotten: number;
}

/**
 * Le temps de chaque personne. `punches` : tous les pointages utiles (mois affiché + semaine en cours).
 * `month` : mois affiché (« AAAA-MM »). Les personnes sont triées par nom.
 */
export function summarize(punches: Punch[], month: string, now: number): PersonSummary[] {
  const today = parisDay(now);
  const monday = weekStart(today);
  const people = new Map<string, Punch[]>();
  for (const punch of punches) people.set(punch.who, [...(people.get(punch.who) ?? []), punch]);
  const rows: PersonSummary[] = [];
  for (const [who, list] of people) {
    const dates = [...new Set(list.map((p) => parisDay(p.at)))].sort();
    const byDate = new Map(dates.map((date) => [date, summarizeDay(list, date, now)]));
    const days = dates.filter((date) => monthOf(date) === month).map((date) => byDate.get(date) as DaySummary).reverse();
    const week = dates.filter((date) => date >= monday && date <= today).reduce((total, date) => total + (byDate.get(date)?.minutes ?? 0), 0);
    // Le nom le plus récent : une personne qui change de nom dans son compte garde une seule ligne.
    const name = [...list].sort(byTime).at(-1)?.name || who;
    rows.push({ who, name, today: byDate.get(today) ?? summarizeDay([], today, now), week, month: days.reduce((total, day) => total + day.minutes, 0), days, forgotten: days.filter((day) => day.forgotten).length });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name, "fr"));
}
