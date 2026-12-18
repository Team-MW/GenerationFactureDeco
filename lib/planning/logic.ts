/**
 * Planning du personnel : logique pure (dates, heures, récurrences, alertes), partagée entre le serveur et le navigateur.
 * Aucune dépendance à la base.
 *
 * Conventions : les dates sont des chaînes AAAA-MM-JJ manipulées en UTC (pas de décalage d'heure d'été), les heures des
 * chaînes HH:MM, et les jours vont de 0 = lundi à 6 = dimanche, partout.
 */

/* ───────────────────────── Types ───────────────────────── */

export const KINDS = ["travail", "repos", "ecole", "extra", "conge", "maladie", "formation"] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_LABEL: Record<Kind, string> = { travail: "Travail", repos: "Repos", ecole: "École", extra: "Extra", conge: "Congé", maladie: "Maladie", formation: "Formation" };
/** Types de journée qui portent des heures. Seuls travail et extra comptent comme présence et heures travaillées. */
export const TIMED_KINDS: Kind[] = ["travail", "extra", "formation"];

export interface Plan {
  kind: Kind;
  start: string | null;
  end: string | null;
  /** Pause, en minutes. */
  pause: number;
  note: string;
  /** Étiquette comptable de la journée : « D » ou « B ». Vide = sans étiquette. */
  tag?: Tag | "";
  /** Heures supplémentaires, en minutes : elles s'ajoutent aux heures de la journée. */
  sup?: number;
  /** Étiquette des heures supplémentaires. Vide = celle de la journée. */
  sup_tag?: Tag | "";
}

export const TAGS = ["D", "B"] as const;
export type Tag = (typeof TAGS)[number];
/** Une journée, sans rien d'autre : type, heures, pause, note, étiquette et heures supplémentaires. */
export const planOf = (p: Plan): Plan => ({ kind: p.kind, start: p.start, end: p.end, pause: p.pause, note: p.note, ...(p.tag ? { tag: p.tag } : {}), ...(p.sup ? { sup: p.sup, ...(p.sup_tag ? { sup_tag: p.sup_tag } : {}) } : {}) });

export interface Pole {
  id: number;
  name: string;
  color: string;
  position: number;
}

export interface Employee {
  id: number;
  name: string;
  pole_id: number;
  role: string;
  contract_hours: number | null;
  color: string;
  duo: string | null;
  phone: string;
  notes: string;
  active: boolean;
  position: number;
  /** Dates de présence (stage, contrat court) : hors de ces dates, la personne n'est pas au planning. Vide = pas de limite. */
  start_date?: string | null;
  end_date?: string | null;
  /** Plusieurs périodes de présence (plusieurs stages, saisons…). Quand la liste existe, elle remplace les deux dates ci-dessus. */
  periods?: PresencePeriod[];
  /** Rythme d'alternance école / magasin, par semaines entières. */
  rhythm?: Rhythm | null;
  /** Intérimaire « à la journée » : seuls ces jours existent, rien ne se répète. Remplace la semaine type et les dates de présence. */
  days?: PlannedDay[] | null;
  /** Intérimaire : ce qu'il vient faire (« Travaux », « Livraison »…). Il est rangé à part, dans la section « Intérimaires ». */
  job?: string;
}

export const INTERIM_POLE = "Intérimaires";
export const isInterim = (role: string) => /int[ée]rim/i.test(role);
/** « Salarié(e) », ou « Intérimaire · Travaux ». */
export const statusLabel = (person: Pick<Employee, "role" | "job">) => [person.role, person.job].filter(Boolean).join(" · ");

/** Une journée programmée à une date précise. */
export interface PlannedDay extends Plan {
  date: string;
}

/** Une période de présence : début et fin compris. Un bord vide = pas de limite de ce côté. */
export interface PresencePeriod {
  start: string | null;
  end: string | null;
}

/** Alternance : `school_weeks` semaines d'école, puis `work_weeks` semaines au magasin, et ainsi de suite. */
export interface Rhythm {
  /** Lundi d'une première semaine d'école. */
  anchor: string;
  school_weeks: number;
  work_weeks: number;
}

/** Semaine type : une ligne par personne et par jour de semaine. */
export interface Template extends Plan {
  employee_id: number;
  weekday: number;
}

/** Modification ponctuelle d'une date précise : prioritaire sur la semaine type. */
export interface Shift extends Plan {
  employee_id: number;
  date: string;
}

export const CATEGORIES = ["evenement", "arrivage", "collecte", "travaux", "autre"] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABEL: Record<Category, string> = { evenement: "Événement", arrivage: "Camion", collecte: "Collecte", travaux: "Travaux", autre: "Autre" };

export const STATUSES = ["prevu", "recu", "retard", "annule"] as const;
export type ArrivalStatus = (typeof STATUSES)[number];
export const STATUS_LABEL: Record<ArrivalStatus, string> = { prevu: "Prévu", recu: "Reçu", retard: "En retard", annule: "Annulé" };

export interface EventDetails {
  transporteur?: string;
  vehicules?: string[];
  fournisseurs?: { nom: string; produits: string }[];
  depot?: string;
  statut?: ArrivalStatus;
  intervenant?: string;
}

export interface PlanningEvent {
  id: number;
  category: Category;
  title: string;
  start_date: string;
  end_date: string;
  recurrence: "none" | "weekly" | "monthly";
  /** weekly : liste de jours ; monthly : [jour]. */
  weekdays: number[];
  /** monthly : 1 à 5, ou -1 = dernier du mois. */
  nth: number | null;
  /** Fin de la récurrence. */
  until: string | null;
  start_time: string | null;
  end_time: string | null;
  location: string;
  details: EventDetails;
  notes: string;
}

export interface EventException {
  event_id: number;
  orig_date: string;
  action: "skip" | "move";
  new_date: string | null;
}

/** Personne affectée à UNE occurrence d'un événement (`date` = date d'origine de l'occurrence). */
export interface EventStaff {
  event_id: number;
  date: string;
  employee_id: number;
}

export const LIST_KEYS = ["depots", "transporteurs", "vehicules", "intervenants", "lieux"] as const;
export type ListKey = (typeof LIST_KEYS)[number];
export type Lists = Record<ListKey, string[]>;
export const LIST_LABEL: Record<ListKey, string> = { depots: "Dépôts", transporteurs: "Transporteurs", vehicules: "Véhicules", intervenants: "Intervenants", lieux: "Lieux" };

export const DEFAULT_LISTS: Lists = {
  depots: ["Mirail 1", "Mirail 2", "Portet"],
  transporteurs: ["Navrouz", "Decoshop (nous-mêmes)"],
  vehicules: ["Semi-remorque", "Poids lourd", "Fiat (utilitaire)", "Porteur"],
  intervenants: ["Robin (électricité)", "Hamid / Aziz (travaux)"],
  lieux: [],
};

export interface JournalLine {
  id: number;
  at: string;
  action: string;
  summary: string;
}

/** Ce que le navigateur reçoit : tout, sauf les modifications ponctuelles hors de la période demandée. */
export interface PlanningState {
  version: number;
  poles: Pole[];
  employees: Employee[];
  templates: Template[];
  shifts: Shift[];
  events: PlanningEvent[];
  exceptions: EventException[];
  staff: EventStaff[];
  settings: Lists;
}

/* ───────────────────────── Dates ───────────────────────── */

const DAY = 86_400_000;
export const DAY_NAMES = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
export const DAY_SHORT = ["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam.", "Dim."];
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const MONTHS_SHORT = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

export const isISODate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parseISO(value).getTime());
export const isTime = (value: unknown): value is string => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export function parseISO(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}
export const toISO = (date: Date) => date.toISOString().slice(0, 10);
export const addDays = (date: string, days: number) => toISO(new Date(parseISO(date).getTime() + days * DAY));
/** Jour de la semaine : 0 = lundi … 6 = dimanche. */
export const weekday = (date: string) => (parseISO(date).getUTCDay() + 6) % 7;
export const startOfWeek = (date: string) => addDays(date, -weekday(date));
/** Nombre de jours de `from` à `to` (négatif si `to` est avant). */
export const daysBetween = (from: string, to: string) => Math.round((parseISO(to).getTime() - parseISO(from).getTime()) / DAY);
/** Date d'aujourd'hui, à l'heure locale de l'appareil. */
export function todayISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
export function rangeDays(from: string, to: string): string[] {
  const days: string[] = [];
  for (let date = from; date <= to && days.length < 800; date = addDays(date, 1)) days.push(date);
  return days;
}
export function isoWeekNumber(date: string): number {
  const thursday = parseISO(addDays(startOfWeek(date), 3));
  const firstThursday = parseISO(addDays(startOfWeek(`${thursday.getUTCFullYear()}-01-04`), 3));
  return 1 + Math.round((thursday.getTime() - firstThursday.getTime()) / (7 * DAY));
}
export const startOfMonth = (date: string) => `${date.slice(0, 7)}-01`;
export function addMonths(date: string, months: number): string {
  const d = parseISO(startOfMonth(date));
  d.setUTCMonth(d.getUTCMonth() + months);
  return toISO(d);
}
export const endOfMonth = (date: string) => addDays(addMonths(date, 1), -1);

/** « Lundi 7 décembre 2026 » */
export function formatLong(date: string): string {
  const d = parseISO(date);
  return `${DAY_NAMES[weekday(date)]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
/** « 7 déc. » */
export function formatShort(date: string): string {
  const d = parseISO(date);
  return `${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]}`;
}
/** « Décembre 2026 » */
export function formatMonth(date: string): string {
  const d = parseISO(date);
  const month = MONTHS[d.getUTCMonth()];
  return `${month[0].toUpperCase()}${month.slice(1)} ${d.getUTCFullYear()}`;
}

/* ───────────────────────── Heures ───────────────────────── */

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const timeToMinutes = minutes;

/** Minutes de la journée, sans les heures supplémentaires : fin − début − pause. 0 si le type ne compte pas, si une heure manque ou si la fin n'est pas après le début. */
export function baseMinutes(plan: Plan): number {
  if (plan.kind !== "travail" && plan.kind !== "extra") return 0;
  if (!plan.start || !plan.end) return 0;
  const span = minutes(plan.end) - minutes(plan.start);
  return span <= 0 ? 0 : Math.max(0, span - Math.max(0, plan.pause || 0));
}
/** Heures supplémentaires de la journée, en minutes (seulement un jour de travail ou d'extra). */
export const supMinutes = (plan: Plan) => (plan.kind === "travail" || plan.kind === "extra" ? Math.max(0, Math.round(plan.sup || 0)) : 0);
/** Minutes travaillées : heures de la journée + heures supplémentaires. */
export const workedMinutes = (plan: Plan) => baseMinutes(plan) + supMinutes(plan);
/** Répartition des minutes travaillées par étiquette : D, B, et sans étiquette. */
export function taggedMinutes(plan: Plan): { D: number; B: number; none: number; supD: number; supB: number } {
  const result = { D: 0, B: 0, none: 0, supD: 0, supB: 0 };
  const sup = supMinutes(plan);
  const supTag = plan.sup_tag || plan.tag || "";
  result[plan.tag || "none"] += baseMinutes(plan);
  result[supTag || "none"] += sup;
  if (supTag) result[`sup${supTag}`] += sup;
  return result;
}
export const isPresent = (plan: Plan) => (plan.kind === "travail" || plan.kind === "extra") && Boolean(plan.start && plan.end);

/** Durée : « 8h », « 7h30 ». */
export function formatDuration(total: number): string {
  const sign = total < 0 ? "−" : "";
  const value = Math.abs(Math.round(total));
  return `${sign}${Math.floor(value / 60)}h${value % 60 ? String(value % 60).padStart(2, "0") : ""}`;
}
/** Heure : « 10h », « 14h30 ». */
export function formatTime(time: string | null): string {
  if (!time) return "";
  const [h, m] = time.split(":");
  return `${Number(h)}h${m === "00" ? "" : m}`;
}

export const REST: Plan = { kind: "repos", start: null, end: null, pause: 0, note: "" };

/* ───────────────────────── Planning d'une personne ───────────────────────── */

/** `outside` : la date est hors des dates de présence de la personne. `school` : semaine d'école du rythme d'alternance. */
export type ResolvedPlan = Plan & { overridden: boolean; outside?: boolean; school?: boolean };

type Period = Pick<Employee, "start_date" | "end_date" | "periods" | "days">;
/** Les périodes de présence d'une personne, dans l'ordre. Liste vide = toujours là. */
export function periodsOf(employee: Period): PresencePeriod[] {
  if (Array.isArray(employee.periods)) return employee.periods;
  return employee.start_date || employee.end_date ? [{ start: employee.start_date ?? null, end: employee.end_date ?? null }] : [];
}
/** La personne fait-elle partie de l'équipe ce jour-là ? */
export function inPeriod(employee: Period, date: string): boolean {
  if (employee.days) return employee.days.some((day) => day.date === date);
  const periods = periodsOf(employee);
  return periods.length === 0 || periods.some((period) => (!period.start || date >= period.start) && (!period.end || date <= period.end));
}
/** Ses dates de présence croisent-elles la période affichée ? */
export function overlapsPeriod(employee: Period, from: string, to: string): boolean {
  if (employee.days) return employee.days.some((day) => day.date >= from && day.date <= to);
  const periods = periodsOf(employee);
  return periods.length === 0 || periods.some((period) => (!period.start || period.start <= to) && (!period.end || period.end >= from));
}

/** La semaine de cette date est-elle une semaine d'école ? */
export function isSchoolWeek(rhythm: Rhythm | null | undefined, date: string): boolean {
  if (!rhythm || !isISODate(rhythm.anchor) || rhythm.school_weeks < 1 || rhythm.work_weeks < 1) return false;
  const cycle = rhythm.school_weeks + rhythm.work_weeks;
  const week = Math.round(daysBetween(startOfWeek(rhythm.anchor), startOfWeek(date)) / 7);
  return (((week % cycle) + cycle) % cycle) < rhythm.school_weeks;
}

/** « 1 sem. d'école / 3 sem. au magasin ». */
export const describeRhythm = (rhythm: Rhythm) => `${rhythm.school_weeks} sem. d'école / ${rhythm.work_weeks} sem. au magasin`;
export type Resolver = (employeeId: number, date: string) => ResolvedPlan;

/**
 * Renvoie la fonction qui donne la journée d'une personne : hors de ses dates de présence, rien ; sinon modification
 * ponctuelle, sinon semaine d'école de son alternance (du lundi au vendredi), sinon semaine type, sinon repos.
 */
export function makeResolver(state: Pick<PlanningState, "templates" | "shifts"> & { employees?: Employee[] }): Resolver {
  const people = new Map((state.employees ?? []).map((employee) => [employee.id, employee]));
  const shifts = new Map(state.shifts.map((shift) => [`${shift.employee_id}:${shift.date}`, shift]));
  const templates = new Map(state.templates.map((template) => [`${template.employee_id}:${template.weekday}`, template]));
  return (employeeId, date) => {
    const person = people.get(employeeId);
    if (person && !inPeriod(person, date)) return { ...REST, overridden: false, outside: true };
    const planned = person?.days?.find((day) => day.date === date);
    if (planned) return { ...planOf(planned), overridden: false };
    const shift = shifts.get(`${employeeId}:${date}`);
    if (shift) return { ...planOf(shift), overridden: true };
    if (person?.rhythm && weekday(date) < 5 && isSchoolWeek(person.rhythm, date)) return { kind: "ecole", start: null, end: null, pause: 0, note: "", overridden: false, school: true };
    const template = templates.get(`${employeeId}:${weekday(date)}`);
    if (template) return { ...planOf(template), overridden: false };
    return { ...REST, overridden: false };
  };
}

/* ───────────────────────── Événements ───────────────────────── */

export interface Occurrence {
  /** event_id:origDate */
  key: string;
  event: PlanningEvent;
  /** Date prévue par la règle. */
  origDate: string;
  /** Date réelle de début (différente si l'occurrence a été déplacée) et de fin. */
  date: string;
  endDate: string;
  recurring: boolean;
  moved: boolean;
}

/** Marge autour de la période : attrape une occurrence déplacée depuis une date hors de la période. */
const MARGIN = 62;

/** Le jour est-il le n-ième de son genre dans le mois (nth = -1 : le dernier) ? */
function isNthOfMonth(date: string, nth: number): boolean {
  const day = parseISO(date).getUTCDate();
  if (nth === -1) return day + 7 > parseISO(endOfMonth(date)).getUTCDate();
  return Math.floor((day - 1) / 7) + 1 === nth;
}

/** Dates prévues par la règle d'un événement récurrent, entre `from` et `to`. */
export function ruleDates(event: PlanningEvent, from: string, to: string): string[] {
  const start = event.start_date > from ? event.start_date : from;
  const end = event.until && event.until < to ? event.until : to;
  const days = event.recurrence === "monthly" ? event.weekdays.slice(0, 1) : event.weekdays;
  return rangeDays(start, end).filter((date) => days.includes(weekday(date)) && (event.recurrence !== "monthly" || isNthOfMonth(date, event.nth ?? 1)));
}

/** Toutes les occurrences qui touchent la période [from, to], triées par date puis par heure. */
export function expandEvents(events: PlanningEvent[], exceptions: EventException[], from: string, to: string): Occurrence[] {
  const byKey = new Map(exceptions.map((exception) => [`${exception.event_id}:${exception.orig_date}`, exception]));
  const result: Occurrence[] = [];
  for (const event of events) {
    const length = Math.max(0, daysBetween(event.start_date, event.end_date));
    if (event.recurrence === "none") {
      if (event.start_date <= to && event.end_date >= from) result.push({ key: `${event.id}:${event.start_date}`, event, origDate: event.start_date, date: event.start_date, endDate: event.end_date, recurring: false, moved: false });
      continue;
    }
    for (const origDate of ruleDates(event, addDays(from, -MARGIN), addDays(to, MARGIN))) {
      const exception = byKey.get(`${event.id}:${origDate}`);
      if (exception?.action === "skip") continue;
      const date = exception?.action === "move" && exception.new_date ? exception.new_date : origDate;
      const endDate = addDays(date, length);
      if (date <= to && endDate >= from) result.push({ key: `${event.id}:${origDate}`, event, origDate, date, endDate, recurring: true, moved: date !== origDate });
    }
  }
  return result.sort((a, b) => a.date.localeCompare(b.date) || (a.event.start_time ?? "").localeCompare(b.event.start_time ?? "") || a.event.id - b.event.id);
}

export const occurrencesOn = (occurrences: Occurrence[], date: string) => occurrences.filter((occurrence) => occurrence.date <= date && date <= occurrence.endDate);

const ORDINALS: Record<number, string> = { 1: "1er", 2: "2e", 3: "3e", 4: "4e", 5: "5e", [-1]: "dernier" };
const lower = (text: string) => text.toLowerCase();

/** Texte affiché pour la répétition : « Chaque dimanche », « Le 2e lundi du mois », « Du … au … ». */
export function describeRecurrence(event: PlanningEvent): string {
  const until = event.until ? ` jusqu'au ${formatShort(event.until)}` : "";
  if (event.recurrence === "weekly") {
    const days = [...event.weekdays].sort((a, b) => a - b).map((day) => lower(DAY_NAMES[day]));
    if (days.length === 7) return `Tous les jours${until}`;
    return `Chaque ${days.length > 1 ? `${days.slice(0, -1).join(", ")} et ${days[days.length - 1]}` : days[0]}${until}`;
  }
  if (event.recurrence === "monthly") return `Le ${ORDINALS[event.nth ?? 1] ?? "1er"} ${lower(DAY_NAMES[event.weekdays[0] ?? 0])} du mois${until}`;
  return event.end_date > event.start_date ? `Du ${formatShort(event.start_date)} au ${formatShort(event.end_date)}` : `Le ${formatShort(event.start_date)}`;
}

/** Titre d'un camion, fabriqué à partir du transporteur et des fournisseurs : « Camion Navrouz – Saltanat ». */
export function arrivalTitle(details: EventDetails): string {
  const suppliers = (details.fournisseurs ?? []).map((line) => line.nom.trim()).filter(Boolean);
  return `Camion${details.transporteur ? ` ${details.transporteur.replace(/\s*\(.*\)\s*$/, "")}` : ""}${suppliers.length ? ` – ${suppliers.join(", ")}` : ""}`;
}

/* ───────────────────────── Alertes ───────────────────────── */

export interface Alert {
  level: "danger" | "warning";
  text: string;
}

/** Alertes d'une personne sur une semaine (`plans` : ses 7 journées, du lundi au dimanche). */
export function weekAlerts(employee: Pick<Employee, "contract_hours">, plans: (Plan & { outside?: boolean; school?: boolean })[]): Alert[] {
  const alerts: Alert[] = [];
  const perDay = plans.map(workedMinutes);
  const total = perDay.reduce((sum, value) => sum + value, 0);
  if (total > 48 * 60) alerts.push({ level: "danger", text: `Plus de 48 h dans la semaine (${formatDuration(total)})` });
  perDay.forEach((value, day) => {
    if (value > 10 * 60) alerts.push({ level: "danger", text: `${DAY_NAMES[day]} : plus de 10 h (${formatDuration(value)})` });
  });
  if (plans.length === 7 && plans.every(isPresent)) alerts.push({ level: "danger", text: "Aucun jour de repos dans la semaine" });
  // Semaine incomplète (début ou fin de stage) ou semaine d'école : le contrat ne se compare pas.
  const full = !plans.some((plan) => plan.outside || plan.school);
  if (full && employee.contract_hours != null && employee.contract_hours > 0 && Math.abs(total - employee.contract_hours * 60) >= 60) {
    const gap = total - employee.contract_hours * 60;
    alerts.push({ level: "warning", text: `${formatDuration(Math.abs(gap))} ${gap > 0 ? "de plus" : "de moins"} que le contrat (${formatDuration(employee.contract_hours * 60)})` });
  }
  return alerts;
}

export interface DuoAlert {
  duo: string;
  present: string[];
  absent: string[];
}

/** Binômes séparés un jour donné : au moins un membre présent, mais pas tous. */
export function duoAlerts(employees: Employee[], resolve: Resolver, date: string): DuoAlert[] {
  const groups = new Map<string, Employee[]>();
  for (const employee of employees) {
    const duo = employee.duo?.trim();
    if (!employee.active || !duo) continue;
    groups.set(duo, [...(groups.get(duo) ?? []), employee]);
  }
  const alerts: DuoAlert[] = [];
  for (const [duo, members] of groups) {
    if (members.length < 2) continue;
    const present = members.filter((member) => isPresent(resolve(member.id, date)));
    if (present.length > 0 && present.length < members.length) alerts.push({ duo, present: present.map((m) => m.name), absent: members.filter((m) => !present.includes(m)).map((m) => m.name) });
  }
  return alerts;
}

/* ───────────────────────── Statistiques ───────────────────────── */

export interface PersonStats {
  employee: Employee;
  /** Minutes travaillées sur la période (travail + extra), dont celles des journées « extra ». */
  minutes: number;
  extraMinutes: number;
  /** Heures par étiquette comptable (heures supplémentaires comprises), dont les heures supplémentaires, et heures sans étiquette. */
  hoursD: number;
  hoursB: number;
  supD: number;
  supB: number;
  untagged: number;
  /** Jours avec présence, dont les dimanches. */
  workedDays: number;
  sundays: number;
  /** Nombre de jours par type de journée. */
  days: Record<Kind, number>;
  /** Journées différentes de la semaine type. */
  overrides: number;
  /** Journée la plus longue, en minutes. */
  longestDay: number;
  /** Moyenne par semaine : minutes ÷ (jours de la période ÷ 7). */
  weeklyAverage: number;
  /** Jours de la période où la personne fait partie de l'équipe (dates de présence). */
  countedDays: number;
  /** Heures dues d'après le contrat sur la période (contrat × jours comptés ÷ 7), et écart. null sans contrat. */
  expectedMinutes: number | null;
  gap: number | null;
}

/**
 * Bilan d'une personne sur une liste de jours.
 * Avec `only` (« D » ou « B »), le bilan ne compte que les heures de cette étiquette : heures, jours, dimanches, moyenne, plus longue journée.
 */
export function personStats(employee: Employee, resolve: Resolver, days: string[], only?: Tag): PersonStats {
  const count = Object.fromEntries(KINDS.map((kind) => [kind, 0])) as Record<Kind, number>;
  let minutes = 0;
  let extraMinutes = 0;
  let workedDays = 0;
  let sundays = 0;
  let overrides = 0;
  let longestDay = 0;
  let countedDays = 0;
  const tags = { D: 0, B: 0, none: 0, supD: 0, supB: 0 };
  for (const date of days) {
    const plan = resolve(employee.id, date);
    if (plan.outside) continue;
    countedDays += 1;
    count[plan.kind] += 1;
    if (plan.overridden) overrides += 1;
    const split = taggedMinutes(plan);
    const worked = only ? split[only] : workedMinutes(plan);
    minutes += worked;
    for (const key of ["D", "B", "none", "supD", "supB"] as const) tags[key] += split[key];
    if (plan.kind === "extra") extraMinutes += worked;
    if (only ? worked > 0 : isPresent(plan)) {
      workedDays += 1;
      if (weekday(date) === 6) sundays += 1;
    }
    longestDay = Math.max(longestDay, worked);
  }
  // À la journée : la moyenne se fait sur les semaines où la personne est venue, et il n'y a pas d'heures de contrat dues.
  const weeks = employee.days ? new Set(days.filter((date) => inPeriod(employee, date)).map(startOfWeek)).size : countedDays / 7;
  const expectedMinutes = !only && !employee.days && employee.contract_hours != null && employee.contract_hours > 0 ? Math.round(employee.contract_hours * 60 * weeks) : null;
  return { employee, minutes, extraMinutes, hoursD: tags.D, hoursB: tags.B, supD: tags.supD, supB: tags.supB, untagged: tags.none, workedDays, sundays, days: count, overrides, longestDay, countedDays, weeklyAverage: weeks > 0 ? Math.round(minutes / weeks) : 0, expectedMinutes, gap: expectedMinutes == null ? null : minutes - expectedMinutes };
}
