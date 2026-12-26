/**
 * Pointages et absences : compare, jour par jour, ce que le planning prévoyait pour une personne et ce qu'elle a
 * réellement pointé. Sert à la page Planning › « Pointages et absences », pour préparer les salaires.
 *
 * Ce fichier ne contient que des règles de calcul (fonctions pures, sans base de données). Tout est en minutes
 * entières ; les jours et les heures sont ceux de Paris.
 *
 * LES RÈGLES
 *
 *  1. Minute d'un pointage : les secondes sont coupées (10:02:59 compte 10:02). Ce qui est affiché est ce qui est compté.
 *
 *  2. Heures prévues d'un jour : celles du planning, pour une journée « Travail » ou « Extra » qui a ses horaires :
 *     fin − début − pause. Les heures supplémentaires notées au planning sont affichées à part : ne pas les faire
 *     n'est jamais une absence. Repos, école, formation, congé, maladie : rien n'est attendu.
 *
 *  3. Paires : une arrivée ouvre, le départ suivant ferme. Présence brute = somme des paires. Pause pointée = temps
 *     entre un départ et l'arrivée suivante. Aucune paire ne passe minuit.
 *
 *  4. Pause prévue non pointée : elle est retirée de la présence, sans jamais la retirer deux fois, et seulement
 *     quand la personne est restée assez longtemps pour l'avoir prise : au-delà de 6 heures de présence (ou, pour une
 *     petite journée, au-delà de ses heures prévues moins la pause). On retire ce qui dépasse ce seuil, sans dépasser
 *     la pause qui reste à prendre.
 *        prévu 10:00–19:00, pause 60 min ; pointé 10:00 → 19:00 : 9 h de présence, 8 h retenues, aucune absence.
 *        pointé 10:00 → 13:00 : 3 h retenues (rien n'est retiré), 5 h d'absence.
 *        pause pointée de 90 min : les 30 min de trop manquent d'elles-mêmes (30 min d'absence).
 *
 *  5. Écart du jour = heures retenues − heures prévues.
 *        5 minutes ou moins, dans un sens ou dans l'autre : la journée est comptée entière ;
 *        au-delà : tout l'écart compte, en heures d'absence (il en manque) ou en heures en plus (il y en a trop).
 *     Un jour a soit de l'absence, soit des heures en plus, jamais les deux. Rien ne se compense d'un jour sur l'autre.
 *
 *  6. Jour prévu sans aucun pointage : toute la journée est une absence. Pour une journée « Extra » (en plus du contrat),
 *     ce qui manque est compté à part, en « extra non fait » : ce n'est pas une absence.
 *
 *  7. Retard : arrivée plus de 5 minutes après l'heure prévue. Départ avant l'heure : plus de 5 minutes avant la fin
 *     prévue. Ce sont des explications : leurs minutes sont déjà dans les heures d'absence (et un retard rattrapé le
 *     soir reste noté comme retard, sans absence).
 *
 *  8. Dans le doute, rien n'est compté : un jour « à vérifier » n'entre ni dans les heures faites ni dans les
 *     absences tant que la Direction ne l'a pas corrigé ; ses heures prévues sont comptées à part (« à vérifier »).
 *     Sont à vérifier : un départ non pointé, des pointages qui ne se suivent pas (deux arrivées de suite…), plus
 *     de 13 heures pointées, un pointage un jour de congé, de maladie, d'école ou de formation (le temps pointé reste
 *     visible, à part, en « hors planning »), et un jour prévu où personne de l'équipe n'a scanné le QR code tant que
 *     la Direction n'a pas dit si le magasin était fermé ou ouvert.
 *
 *  9. Venu un jour non prévu (repos, magasin noté fermé) : le temps pointé est compté à part, en « hors planning ».
 *     Il n'est jamais mélangé aux heures faites ni aux heures en plus : c'est la Direction qui décide de le payer.
 *     Un jour noté « magasin fermé », personne n'est attendu : aucune absence, même pour celui qui est passé.
 *
 * 10. Congé et maladie (notés au planning) : jamais une absence. Comptés à part, en jours et en heures : celles que
 *     la personne aurait faites ce jour-là d'après sa semaine type.
 *
 * 11. Début du comptage : on ne compte rien à une personne avant le lendemain de son tout premier pointage (ou la
 *     date choisie par la Direction). Une personne sans compte relié n'a aucun chiffre : « — », jamais « 0 ».
 *
 * 12. Aujourd'hui n'est jamais dans les totaux : la journée n'est pas finie. Le mois en cours est compté jusqu'à hier.
 *
 * Contrôle, vrai chaque jour et donc sur le mois :
 *     heures prévues = heures faites − heures en plus + heures d'absence + extra non fait + heures à vérifier.
 */
import { KIND_LABEL, baseMinutes, formatTime, supMinutes, timeToMinutes, type Employee, type Kind, type Plan, type ResolvedPlan } from "./planning/logic";
import { parisClock, parisDay, type Punch } from "./pointage";

/** Jour de mise en service du pointage : rien n'est compté avant. */
export const POINTAGE_START = "2026-12-25";
/** Écart, en minutes, en dessous duquel on ne compte ni retard, ni absence, ni heure en plus. */
export const TOLERANCE = 5;
/** Présence, en minutes, au-delà de laquelle la pause prévue non pointée est retirée (6 heures). */
export const PAUSE_AFTER = 360;
/** Au-delà de 13 heures pointées dans un jour, c'est sûrement un oubli : la journée est à vérifier. */
export const MAX_DAY = 780;

/* ───────────────────────── Les pointages d'un jour ───────────────────────── */

export interface Pairing {
  /** Les pointages du jour, dans l'ordre. */
  punches: Punch[];
  /** Présence brute : somme des paires arrivée → départ fermées. */
  gross: number;
  /** Pauses pointées : temps entre un départ et l'arrivée suivante. */
  breaks: number;
  /** Première arrivée et dernier départ, « HH:MM ». Vide s'il n'y en a pas. */
  firstIn: string;
  lastOut: string;
  /** Une arrivée est restée sans départ : son horodatage. */
  open: string;
  /** Pointages qui ne se suivent pas : arrivée alors qu'on est déjà arrivé, départ sans arrivée. */
  ignored: number;
  /** La plus longue paire, en minutes. */
  longest: number;
}

const minuteOf = (iso: string) => Math.floor(Date.parse(iso) / 60000);
/** Un pointage lisible : une date valable et un sens connu. */
export const validPunch = (punch: Punch) => Boolean(punch) && Number.isFinite(Date.parse(punch.at)) && (punch.kind === "in" || punch.kind === "out");

/** Forme les paires d'un jour (jour de Paris), tous les comptes de la personne réunis. */
export function pairDay(punches: Punch[], date: string): Pairing {
  const list = punches
    .filter((punch) => validPunch(punch) && parisDay(punch.at) === date)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.kind === b.kind ? a.id.localeCompare(b.id) : a.kind === "in" ? -1 : 1));
  let gross = 0;
  let breaks = 0;
  let ignored = 0;
  let longest = 0;
  let firstIn = "";
  let lastOut = "";
  let opened: Punch | null = null;
  let lastOutMinute: number | null = null;
  for (const punch of list) {
    if (punch.kind === "in") {
      if (opened) {
        ignored += 1;
        continue;
      }
      opened = punch;
      if (!firstIn) firstIn = parisClock(punch.at);
      if (lastOutMinute !== null) breaks += Math.max(0, minuteOf(punch.at) - lastOutMinute);
    } else if (opened) {
      const span = Math.max(0, minuteOf(punch.at) - minuteOf(opened.at));
      gross += span;
      longest = Math.max(longest, span);
      lastOutMinute = minuteOf(punch.at);
      lastOut = parisClock(punch.at);
      opened = null;
    } else ignored += 1;
  }
  return { punches: list, gross, breaks, firstIn, lastOut, open: opened ? opened.at : "", ignored, longest };
}

/**
 * Minutes de pause à retirer d'une présence (règle 4).
 *   `base`   : heures prévues du jour (pause déjà déduite) ; `pause` : pause prévue au planning ;
 *   `gross`  : présence brute pointée ; `breaks` : pauses déjà pointées.
 */
export function pauseToRemove(base: number, pause: number, gross: number, breaks: number): number {
  const remaining = Math.max(0, Math.round(pause || 0) - breaks);
  const threshold = Math.min(PAUSE_AFTER, Math.max(0, base - Math.round(pause || 0)));
  return Math.min(remaining, Math.max(0, gross - threshold));
}

/* ───────────────────────── Bilan d'un jour ───────────────────────── */

export const DAY_STATES = ["present", "incomplet", "absent", "horsplan", "averifier", "ferme", "nonsuivi", "conge", "maladie", "repos", "ecole", "formation", "encours"] as const;
export type DayState = (typeof DAY_STATES)[number];
export const STATE_LABEL: Record<DayState, string> = {
  present: "Présent",
  incomplet: "Heures manquantes",
  absent: "Absent",
  horsplan: "Hors planning",
  averifier: "À vérifier",
  ferme: "Magasin fermé",
  nonsuivi: "Non compté",
  conge: "Congé",
  maladie: "Maladie",
  repos: "Repos",
  ecole: "École",
  formation: "Formation",
  encours: "Aujourd'hui",
};

/** Pourquoi un jour est « à vérifier ». */
export type CheckReason = "" | "depart" | "ordre" | "duree" | "conge" | "personne";
export const CHECK_LABEL: Record<Exclude<CheckReason, "">, string> = {
  depart: "Départ non pointé",
  ordre: "Pointages à revoir : deux arrivées ou deux départs de suite",
  duree: "Plus de 13 heures pointées : un pointage a dû être oublié",
  conge: "A pointé alors que le planning note un congé, une maladie, l'école ou une formation",
  personne: "Personne n'a scanné le QR code ce jour-là : magasin fermé ?",
};

export interface DayReport {
  date: string;
  state: DayState;
  /** Jour « à vérifier » : la raison. */
  check: CheckReason;
  /** Type de journée au planning, et ce qui était prévu en clair (« 10h–19h · pause 60 min », « Repos »). */
  kind: Kind;
  plannedLabel: string;
  /** Horaires prévus, « HH:MM » (vides si la journée n'a pas d'horaires). */
  start: string;
  end: string;
  /** Heures prévues (pause déduite, sans les heures supplémentaires). 0 si la personne n'était pas attendue. */
  planned: number;
  /** Heures supplémentaires notées au planning ce jour-là. */
  sup: number;
  punches: Punch[];
  /** Présence brute pointée, pause retirée d'office, et heures retenues. */
  gross: number;
  pause: number;
  worked: number;
  absence: number;
  extra: number;
  /** Journée « Extra » : ce qui n'a pas été fait (à la place de l'absence). */
  missedExtra: number;
  /** Temps pointé un jour où rien n'était attendu : repos, magasin noté fermé, congé, maladie, école, formation. */
  offPlan: number;
  /** Jour à vérifier : ses heures prévues, en attente. */
  toCheck: number;
  /** Minutes de retard et de départ avant l'heure (0 dans la tolérance). Déjà comprises dans `absence`. */
  late: number;
  early: number;
  /** Arrivé et reparti à plus d'une heure des horaires : des pointages ont peut-être été oubliés. */
  suspect: boolean;
  /** Congé ou maladie noté au planning ce jour-là, et les heures qu'il représente d'après la semaine type. */
  leaveKind: "" | "conge" | "maladie";
  leave: number;
  /** Arrivée restée ouverte : son horodatage (aujourd'hui : la personne est là). */
  open: string;
  /** Ce jour entre dans les heures du mois (prévues, faites, absence, en plus, à vérifier, hors planning). */
  counted: boolean;
  /** La Direction a noté le magasin fermé ce jour-là, alors que la personne aurait dû travailler. */
  shut?: boolean;
}

/** « 10h–19h · pause 60 min », « Extra 10h–18h », « Repos »… */
export function plannedText(plan: Plan): string {
  if ((plan.kind === "travail" || plan.kind === "extra") && plan.start && plan.end) {
    const parts = [`${plan.kind === "extra" ? "Extra " : ""}${formatTime(plan.start)}–${formatTime(plan.end)}`];
    if (plan.pause > 0) parts.push(`pause ${plan.pause} min`);
    if (supMinutes(plan) > 0) parts.push(`+ ${hoursText(supMinutes(plan))} sup`);
    return parts.join(" · ");
  }
  if (plan.kind === "travail" || plan.kind === "extra") return `${KIND_LABEL[plan.kind]} (sans horaires)`;
  return KIND_LABEL[plan.kind];
}

export interface DayInput {
  date: string;
  /** Sa journée au planning, et sa journée d'après la semaine type seule (pour chiffrer un congé ou une maladie). */
  plan: ResolvedPlan;
  usual: Plan;
  pairing: Pairing;
  /** Aujourd'hui (AAAA-MM-JJ, Paris). */
  today: string;
  /** La personne est suivie ce jour-là (règle 11). */
  tracked: boolean;
  /** La Direction a noté le magasin fermé ce jour-là. */
  closed?: boolean;
  /** Plusieurs personnes étaient attendues ce jour-là et personne n'a scanné : magasin fermé ? panne ? (pas encore tranché). */
  nobody?: boolean;
}

/** Le bilan d'un jour pour une personne. */
export function dayReport({ date, plan, usual, pairing, today, tracked, closed = false, nobody = false }: DayInput): DayReport {
  // Magasin noté fermé : personne n'est attendu ce jour-là, comme un jour de repos (rien de prévu, aucune absence).
  const shut = closed && !plan.outside && baseMinutes(plan) > 0;
  const planned = plan.outside || closed ? 0 : baseMinutes(plan);
  const expected = planned > 0;
  const hasPunches = pairing.punches.length > 0;
  const leaveKind = !plan.outside && (plan.kind === "conge" || plan.kind === "maladie") ? plan.kind : "";
  const base: DayReport = {
    date,
    state: "repos",
    check: "",
    kind: plan.kind,
    plannedLabel: plan.outside ? "Hors de ses dates de présence" : shut ? `Magasin fermé (d'habitude ${plannedText(plan)})` : plannedText(plan),
    // Un jour noté fermé garde ses horaires : ils servent à proposer l'heure d'un départ oublié.
    start: expected || shut ? (plan.start ?? "") : "",
    end: expected || shut ? (plan.end ?? "") : "",
    planned,
    sup: expected ? supMinutes(plan) : 0,
    punches: pairing.punches,
    gross: pairing.gross,
    pause: 0,
    worked: 0,
    absence: 0,
    extra: 0,
    missedExtra: 0,
    offPlan: 0,
    toCheck: 0,
    late: 0,
    early: 0,
    suspect: false,
    leaveKind,
    leave: leaveKind ? baseMinutes(usual) : 0,
    open: pairing.open,
    counted: false,
    ...(shut ? { shut: true } : {}),
  };
  // Jour à vérifier : rien en présence ni en absence ; les heures prévues attendent la correction.
  const check = (reason: Exclude<CheckReason, "">): DayReport => ({ ...base, state: "averifier", check: reason, toCheck: planned, counted: true });
  const tooLong = pairing.gross > MAX_DAY || pairing.longest > MAX_DAY;

  // Aujourd'hui : la journée n'est pas finie, rien n'est compté.
  if (date === today) return { ...base, state: "encours" };

  // Jour où la personne n'était pas attendue.
  if (!expected) {
    const quiet: DayState = shut ? "ferme" : !plan.outside && (plan.kind === "conge" || plan.kind === "maladie" || plan.kind === "ecole" || plan.kind === "formation") ? plan.kind : "repos";
    if (!hasPunches) return { ...base, state: quiet };
    if (!tracked) return { ...base, state: "nonsuivi" };
    if (pairing.open) return check("depart");
    if (pairing.ignored) return check("ordre");
    if (tooLong) return check("duree");
    // Un scan sans suite (5 minutes ou moins) : ignoré.
    if (pairing.gross <= TOLERANCE) return { ...base, state: quiet };
    // Pointé un jour de congé, de maladie, d'école ou de formation : le planning ou le pointage est à revoir.
    // Le temps pointé reste visible, à part (« hors planning ») : c'est la Direction qui décide.
    if (quiet !== "repos" && quiet !== "ferme") return { ...check("conge"), offPlan: pairing.gross };
    // Venu un jour de repos ou un jour où le magasin est noté fermé : le temps pointé est compté à part (règle 9).
    return { ...base, state: "horsplan", offPlan: pairing.gross, counted: true };
  }

  // Jour prévu.
  if (!tracked) return { ...base, state: "nonsuivi" };
  if (pairing.open) return check("depart");
  if (pairing.ignored) return check("ordre");
  if (tooLong) return check("duree");
  // Une journée « Extra » non faite n'est pas une absence : elle est comptée à part.
  const missing = (minutes: number) => (plan.kind === "extra" ? { missedExtra: minutes } : { absence: minutes });
  if (!hasPunches) return nobody ? check("personne") : { ...base, state: "absent", ...missing(planned), counted: true };

  const pause = pauseToRemove(planned, plan.pause, pairing.gross, pairing.breaks);
  const net = Math.max(0, pairing.gross - pause);
  const gap = net - planned;
  const within = Math.abs(gap) <= TOLERANCE;
  const late = plan.start && pairing.firstIn ? Math.max(0, timeToMinutes(pairing.firstIn) - timeToMinutes(plan.start)) : 0;
  const early = plan.end && pairing.lastOut ? Math.max(0, timeToMinutes(plan.end) - timeToMinutes(pairing.lastOut)) : 0;
  return {
    ...base,
    state: !within && gap < 0 ? "incomplet" : "present",
    pause,
    worked: within ? planned : net,
    ...(!within && gap < 0 ? missing(-gap) : {}),
    extra: !within && gap > 0 ? gap : 0,
    late: late > TOLERANCE ? late : 0,
    early: early > TOLERANCE ? early : 0,
    suspect: late >= 60 && early >= 60,
    counted: true,
  };
}

/* ───────────────────────── Bilan du mois ───────────────────────── */

export interface MonthTotals {
  /** Jours prévus comptés, et heures prévues ces jours-là. */
  plannedDays: number;
  planned: number;
  /** Jours avec des heures retenues, et heures retenues (pause retirée). */
  workedDays: number;
  worked: number;
  /** Heures d'absence, dont les journées entières sans pointage (`absentDays`, `absentFull`) et les journées incomplètes. */
  absence: number;
  absentDays: number;
  absentFull: number;
  incompleteDays: number;
  /** Retards et départs avant l'heure : nombre et minutes (déjà dans `absence` quand ils ne sont pas rattrapés). */
  lateCount: number;
  late: number;
  earlyCount: number;
  early: number;
  /** Heures en plus (au-delà des heures prévues, un jour prévu). */
  extra: number;
  /** Journées « Extra » non faites, en tout ou en partie : heures et jours. */
  missedExtra: number;
  missedExtraDays: number;
  /** Temps pointé les jours où rien n'était prévu : heures et jours. Compté nulle part ailleurs. */
  offPlan: number;
  offPlanDays: number;
  /** Heures supplémentaires notées au planning sur les jours comptés (à rapprocher des heures en plus). */
  sup: number;
  /** Congés et maladie : jours et heures (d'après la semaine type). */
  congeDays: number;
  conge: number;
  maladieDays: number;
  maladie: number;
  /** Jours à vérifier, et les heures prévues qu'ils représentent (ni faites ni absentes en attendant). */
  toCheck: number;
  toCheckPlanned: number;
  /** Jours où des pointages ont peut-être été oubliés (arrivé et reparti à plus d'une heure des horaires). */
  suspect: number;
}

export const emptyTotals = (): MonthTotals => ({ plannedDays: 0, planned: 0, workedDays: 0, worked: 0, absence: 0, absentDays: 0, absentFull: 0, incompleteDays: 0, lateCount: 0, late: 0, earlyCount: 0, early: 0, extra: 0, missedExtra: 0, missedExtraDays: 0, offPlan: 0, offPlanDays: 0, sup: 0, congeDays: 0, conge: 0, maladieDays: 0, maladie: 0, toCheck: 0, toCheckPlanned: 0, suspect: 0 });

/** Additionne des jours. Les congés et maladies viennent du planning : ils sont comptés même pour un jour non suivi. */
export function totalsOf(days: DayReport[]): MonthTotals {
  const totals = emptyTotals();
  for (const day of days) {
    if (day.state === "encours") continue;
    if (day.leaveKind === "conge") {
      totals.congeDays += 1;
      totals.conge += day.leave;
    }
    if (day.leaveKind === "maladie") {
      totals.maladieDays += 1;
      totals.maladie += day.leave;
    }
    if (!day.counted) continue;
    if (day.state === "averifier") {
      totals.toCheck += 1;
      totals.toCheckPlanned += day.toCheck;
    }
    if (day.planned > 0) {
      totals.plannedDays += 1;
      totals.planned += day.planned;
      totals.sup += day.sup;
    }
    if (day.worked > 0) {
      totals.workedDays += 1;
      totals.worked += day.worked;
    }
    totals.absence += day.absence;
    if (day.state === "absent" && day.absence > 0) {
      totals.absentDays += 1;
      totals.absentFull += day.absence;
    }
    if (day.state === "incomplet") totals.incompleteDays += 1;
    if (day.late > 0) {
      totals.lateCount += 1;
      totals.late += day.late;
    }
    if (day.early > 0) {
      totals.earlyCount += 1;
      totals.early += day.early;
    }
    totals.extra += day.extra;
    if (day.missedExtra > 0) {
      totals.missedExtra += day.missedExtra;
      totals.missedExtraDays += 1;
    }
    if (day.offPlan > 0) {
      totals.offPlan += day.offPlan;
      totals.offPlanDays += 1;
    }
    if (day.suspect) totals.suspect += 1;
  }
  return totals;
}

/** Additionne les totaux de plusieurs personnes. */
export function sumTotals(list: MonthTotals[]): MonthTotals {
  const total = emptyTotals();
  for (const item of list) for (const key of Object.keys(total) as (keyof MonthTotals)[]) total[key] += item[key];
  return total;
}

/** Les jours d'un mois « AAAA-MM », du premier au dernier. */
export function monthDays(month: string): string[] {
  const [year, m] = month.split("-").map(Number);
  const count = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return Array.from({ length: count }, (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`);
}

/** Le lendemain d'un jour « AAAA-MM-JJ ». */
export const nextDay = (date: string) => new Date(Date.parse(`${date}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * À partir de quel jour on compte pour une personne (règle 11) : la date choisie par la Direction, sinon le lendemain
 * de son premier pointage ; jamais avant la mise en service. Vide : la personne n'est pas suivie.
 */
export function trackingStart(chosen: string | undefined, firstPunch: string | undefined): string {
  const start = chosen || (firstPunch ? nextDay(firstPunch) : "");
  return start && start < POINTAGE_START ? POINTAGE_START : start;
}

/* ───────────────────────── Comptes ↔ personnes du planning ───────────────────────── */

export interface Account {
  who: string;
  name: string;
}

/** Compte créé par la Direction pour une personne qui n'a pas de compte : « planning:12 » appartient à la personne 12. */
export const manualWho = (employeeId: number) => `planning:${employeeId}`;
export const manualId = (who: string) => (/^planning:\d+$/.test(who) ? Number(who.slice(9)) : 0);

/** « Yasmine  H. » → « yasmine h » : minuscules, sans accents ni ponctuation. */
export const normalizeName = (text: string) =>
  String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/**
 * Les mots qui désignent un compte. `first` : son prénom, c'est-à-dire le premier mot de son nom ; le début de son
 * adresse e-mail (sans les chiffres) ne sert que si le compte n'a pas de nom à lui. `all` : tous ses mots.
 */
function accountWords(account: Account): { first: string; all: string[] } {
  const mail = account.who.includes("@") ? normalizeName(account.who.split("@")[0].replace(/\d+/g, " ")) : "";
  const named = Boolean(account.name) && !account.name.includes("@") && account.name.trim().toLowerCase() !== account.who.trim().toLowerCase();
  const own = named ? normalizeName(account.name) : "";
  return { first: (own || mail).split(" ")[0] ?? "", all: `${own} ${mail}`.split(" ").filter(Boolean) };
}

/**
 * À quelle personne appartient chaque compte : seulement ce que la Direction a validé (`links`, 0 = « ne compte pour
 * personne ») et les comptes « planning:… » créés pour une personne. Un compte absent du résultat n'est pas relié.
 */
export function linkedAccounts(accounts: Account[], employees: Pick<Employee, "id">[], links: Record<string, number>): Map<string, number> {
  const known = new Set(employees.map((employee) => employee.id));
  const result = new Map<string, number>();
  for (const { who } of accounts) {
    const chosen = links[who] ?? (manualId(who) || undefined);
    if (chosen === undefined) continue;
    // Personne supprimée du planning : un compte qui scanne redevient « à relier » ; un compte créé à la main pour
    // elle (« planning:… ») ne compte plus pour personne, sans rien demander.
    if (chosen === 0 || known.has(chosen)) result.set(who, chosen);
    else if (manualId(who)) result.set(who, 0);
  }
  return result;
}

/**
 * Proposition de lien pour les comptes pas encore reliés. Un lien faux donnerait les heures de quelqu'un à un autre :
 * un compte n'est proposé pour une personne que si son prénom (le premier mot de son nom) est exactement celui de la
 * fiche (3 lettres au moins), que les autres mots de la fiche se retrouvent dans le compte (« Jean Pierre » n'est pas
 * « Jean Dupont »), et seulement sans le moindre doute : une seule personne possible pour ce compte, un seul compte
 * possible pour cette personne, et personne n'a déjà ce lien. Une ressemblance ne suffit pas : « Ziad » ou « Ziaur »
 * pour « Zia », un nom de famille « Mehdi », deux « Yasmine » au planning : rien n'est proposé.
 * Une proposition n'est jamais un lien : c'est la Direction qui valide.
 */
export function suggestLinks(accounts: Account[], employees: Pick<Employee, "id" | "name">[], linked: Map<string, number>): Map<string, number> {
  const taken = new Set([...linked.values()].filter(Boolean));
  const people = employees.map((employee) => {
    const words = normalizeName(employee.name).split(" ").filter(Boolean);
    return { id: employee.id, first: words[0] ?? "", rest: words.slice(1).filter((word) => word.length >= 2) };
  });
  const candidates = accounts
    .filter((account) => !linked.has(account.who))
    .map((account) => {
      const { first, all } = accountWords(account);
      const same = people.filter((person) => person.first.length >= 3 && person.first === first && person.rest.every((word) => all.includes(word)));
      // De quoi douter : toute personne dont le prénom apparaît quelque part dans le compte (« Mehdi Karim » : Mehdi ou Karim ?).
      const maybe = people.filter((person) => person.first.length >= 3 && all.includes(person.first));
      return { who: account.who, ids: [...new Set(same.map((person) => person.id))], possible: [...new Set([...same, ...maybe].map((person) => person.id))] };
    });
  const result = new Map<string, number>();
  for (const { who, ids, possible } of candidates) {
    if (ids.length !== 1 || possible.length !== 1 || taken.has(ids[0])) continue;
    // Un seul compte possible pour cette personne, en comptant aussi les comptes qui hésitent entre deux personnes.
    if (candidates.filter((other) => other.possible.includes(ids[0])).length === 1) result.set(who, ids[0]);
  }
  return result;
}

/**
 * À quelle fiche du planning appartient un compte, pour lui montrer SON planning (page « Mon planning ») :
 *   - "direction" : la Direction a relié ce compte à cette personne ;
 *   - "prenom"    : rien de choisi, mais le prénom du compte désigne une seule personne du planning, sans le moindre
 *                   doute (les règles des propositions de lien, ci-dessus) ;
 *   - "exclu"     : la Direction a noté que ce compte ne fait pas partie du planning ;
 *   - "aucun"     : rien ne permet de le dire, la Direction doit choisir.
 * `accounts` : tous les comptes de l'équipe, pour vérifier qu'un seul compte porte ce prénom ; null si la liste n'a
 * pas pu être lue : seul un lien choisi par la Direction compte alors.
 */
export interface SheetOwner {
  id: number;
  by: "direction" | "prenom" | "exclu" | "aucun";
}
export function personOfAccount(account: Account, accounts: Account[] | null, employees: Pick<Employee, "id" | "name" | "active">[], links: Record<string, number>): SheetOwner {
  const all = !accounts ? [account] : accounts.some((other) => other.who === account.who) ? accounts : [...accounts, account];
  const linked = linkedAccounts(all, employees, links);
  const chosen = linked.get(account.who);
  if (chosen !== undefined) return chosen ? { id: chosen, by: "direction" } : { id: 0, by: "exclu" };
  const guess = accounts ? suggestLinks(all, employees.filter((employee) => employee.active), linked).get(account.who) : undefined;
  return guess ? { id: guess, by: "prenom" } : { id: 0, by: "aucun" };
}

/* ───────────────────────── Affichage ───────────────────────── */

/** « 7h30 », « 0h05 », « −0h12 » ; `zero` pour zéro. */
export function hoursText(minutes: number, zero = "—"): string {
  const value = Math.round(minutes);
  if (!value) return zero;
  return `${value < 0 ? "−" : ""}${Math.floor(Math.abs(value) / 60)}h${String(Math.abs(value) % 60).padStart(2, "0")}`;
}
/** Heures en décimal pour un tableur, calculées sur le total en minutes : 450 → « 7,50 ». */
export const hoursDecimal = (minutes: number) => (Math.round(minutes) / 60).toFixed(2).replace(".", ",");
