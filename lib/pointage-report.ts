/**
 * Page Planning › « Pointages et absences » : réunit le planning, les pointages et les réglages d'un mois, et applique
 * les règles de lib/pointage-absences.ts. Aucun calcul n'est fait ailleurs : l'écran ne fait qu'afficher ce bilan.
 */
import { baseMinutes, makeResolver, overlapsPeriod, statusLabel } from "./planning/logic";
import { planningState } from "./planning/store";
import { parisClock, parisDay, type Punch } from "./pointage";
import { POINTAGE_START, dayReport, emptyTotals, hoursText, linkedAccounts, manualId, monthDays, pairDay, suggestLinks, sumTotals, totalsOf, trackingStart, validPunch, type DayReport, type MonthTotals } from "./pointage-absences";
import { getClosure, getPunches, syncPointageLinks } from "./pointage-store";

export interface PersonRow {
  id: number;
  name: string;
  /** Pôle et statut, en clair. */
  status: string;
  color: string;
  active: boolean;
  /** Les comptes reliés à cette personne. */
  accounts: { who: string; name: string }[];
  /** Jour à partir duquel on compte ses absences (vide : non suivie), et celui choisi par la Direction (vide : automatique). */
  start: string;
  chosen: string;
  /** Jour de son premier pointage (vide : jamais pointé). */
  first: string;
  /** Elle a des jours comptés ce mois-ci. Sinon ses heures s'affichent « — », jamais « 0 ». */
  tracked: boolean;
  /** Pourquoi elle n'est pas suivie ce mois-ci. */
  reason: "" | "sans-compte" | "jamais" | "plus-tard" | "inactive";
  /** Ses jours du mois, du plus récent au plus ancien (aujourd'hui compris, jamais les jours à venir). */
  days: DayReport[];
  totals: MonthTotals;
  /** Derniers jours prévus de suite sans aucun pointage (3 et plus : à signaler), et le premier de ces jours. */
  streak: number;
  streakFrom: string;
}

export interface AccountRow {
  who: string;
  name: string;
  /** Personne reliée ; 0 = « ne fait pas partie du planning » ; null = pas encore relié. */
  employeeId: number | null;
  /** Personne proposée (0 = aucune). Une proposition n'est jamais un lien. */
  suggestion: number;
  /** Créé par la Direction pour une personne sans compte : le lien ne se change pas. */
  manual: boolean;
  /** Jour du premier pointage, nombre de pointages et temps pointé (paires fermées) ce mois-ci. */
  first: string;
  punches: number;
  minutes: number;
}

export interface HistoryLine {
  id: string;
  day: string;
  time: string;
  kind: "in" | "out";
  who: string;
  /** Nom du compte, et personne du planning reliée (vide : non relié ou hors planning). */
  account: string;
  person: string;
  employeeId: number | null;
  /** Ajouté à la main par… (vide : scanné). */
  by: string;
}

export interface AbsenceReport {
  month: string;
  currentMonth: string;
  today: string;
  /** Dernier jour compté : hier, ou le dernier jour du mois. Vide si rien n'est encore compté. */
  until: string;
  people: PersonRow[];
  accounts: AccountRow[];
  /** Les personnes du planning, pour les listes de choix. */
  employees: { id: number; name: string; active: boolean }[];
  history: HistoryLine[];
  /** Jours notés « magasin fermé » ce mois-ci, jours sans scan confirmés « ouvert », et jours prévus où personne n'a scanné. */
  closed: string[];
  opened: string[];
  nobody: string[];
  /** Le mois est terminé : il peut être clôturé. */
  finished: boolean;
  /** Mois clôturé : quand, par qui, et ce qui a changé depuis (les chiffres affichés restent ceux de la clôture). */
  closure: { at: string; by: string; changes: string[] } | null;
  /** Total de l'équipe (personnes suivies). */
  totals: MonthTotals;
  trackedCount: number;
}

const previousDay = (date: string) => new Date(Date.parse(`${date}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Ce qui est figé à la clôture d'un mois : les lignes des personnes et les totaux, tels qu'ils étaient ce jour-là. */
export interface FrozenMonth {
  people: PersonRow[];
  totals: MonthTotals;
  trackedCount: number;
  nobody: string[];
  closed: string[];
  until: string;
}

export const frozenPart = (report: AbsenceReport): FrozenMonth => ({ people: report.people, totals: report.totals, trackedCount: report.trackedCount, nobody: report.nobody, closed: report.closed, until: report.until });

/** Les chiffres surveillés après une clôture : s'ils bougent, la Direction est prévenue. */
const WATCHED: [keyof MonthTotals, string][] = [
  ["planned", "prévu"],
  ["worked", "fait"],
  ["absence", "absence"],
  ["extra", "en plus"],
  ["missedExtra", "extra non fait"],
  ["offPlan", "hors planning"],
  ["toCheckPlanned", "à vérifier"],
  ["conge", "congés"],
  ["maladie", "maladie"],
];

/** Ce qui a changé depuis la clôture, personne par personne : « Mehdi : prévu 125h00 → 85h00 ». */
export function closureChanges(frozen: PersonRow[], live: PersonRow[]): string[] {
  const changes: string[] = [];
  const now = new Map(live.map((person) => [person.id, person]));
  for (const before of frozen) {
    const after = now.get(before.id);
    if (!after) {
      if (before.tracked) changes.push(`${before.name} : n'est plus au planning`);
      continue;
    }
    if (before.tracked !== after.tracked) {
      changes.push(`${before.name} : ${after.tracked ? "sans chiffres à la clôture, avec des chiffres maintenant" : "avait des chiffres à la clôture, n'en a plus"}`);
      continue;
    }
    const parts = WATCHED.filter(([key]) => (before.totals[key] ?? 0) !== after.totals[key]).map(([key, label]) => `${label} ${hoursText(before.totals[key] ?? 0, "0h00")} → ${hoursText(after.totals[key], "0h00")}`);
    if (parts.length) changes.push(`${before.name} : ${parts.join(", ")}`);
  }
  for (const after of live) if (after.tracked && !frozen.some((person) => person.id === after.id)) changes.push(`${after.name} : n'était pas au planning à la clôture`);
  return changes;
}

/**
 * Le bilan d'un mois « AAAA-MM », tel qu'il doit être affiché. `now` : l'instant présent (ms).
 * Mois clôturé : les chiffres figés à la clôture, avec la liste de ce qui a changé depuis.
 */
export async function absenceReport(month: string, now: number): Promise<AbsenceReport> {
  const [live, closure] = await Promise.all([liveReport(month, now), getClosure<FrozenMonth>(month)]);
  if (!closure || !Array.isArray(closure.data.people)) return live;
  const frozen = closure.data;
  // Un chiffre ajouté au logiciel après la clôture vaut 0 dans les anciennes clôtures.
  const people = frozen.people.map((person) => ({ ...person, totals: { ...emptyTotals(), ...person.totals } }));
  return {
    ...live,
    people,
    totals: { ...emptyTotals(), ...frozen.totals },
    trackedCount: Number(frozen.trackedCount) || 0,
    nobody: Array.isArray(frozen.nobody) ? frozen.nobody : [],
    closed: Array.isArray(frozen.closed) ? frozen.closed : [],
    until: typeof frozen.until === "string" ? frozen.until : live.until,
    closure: { at: closure.at, by: closure.by, changes: closureChanges(people, live.people) },
  };
}

/** Le bilan d'un mois recalculé à l'instant, sans tenir compte d'une clôture. */
export async function liveReport(month: string, now: number): Promise<AbsenceReport> {
  const today = parisDay(now);
  const currentMonth = today.slice(0, 7);
  const allDays = monthDays(month);
  const days = allDays.filter((date) => date <= today);
  const yesterday = previousDay(today);
  const lastCounted = allDays.at(-1)! <= yesterday ? allDays.at(-1)! : yesterday;
  // Rien n'est compté avant la mise en service du pointage.
  const until = lastCounted >= allDays[0] && lastCounted >= POINTAGE_START ? lastCounted : "";

  const [state, rawPunches, settings] = await Promise.all([planningState(allDays[0], allDays.at(-1)!), getPunches([month]), syncPointageLinks(currentMonth)]);
  const punches = rawPunches.filter(validPunch).filter((punch) => parisDay(punch.at).startsWith(month));
  const resolve = makeResolver(state);
  const usual = makeResolver({ ...state, shifts: [] });
  const poleName = new Map(state.poles.map((pole) => [pole.id, pole.name]));

  // Les comptes connus : ceux qui ont déjà pointé un jour, et ceux du mois.
  const names = new Map<string, string>(Object.entries(settings.names));
  for (const punch of [...punches].sort((a, b) => a.at.localeCompare(b.at))) if (punch.name) names.set(punch.who, punch.name);
  for (const who of [...Object.keys(settings.links), ...Object.keys(settings.since)]) if (!names.has(who)) names.set(who, who);
  const accountList = [...names].map(([who, name]) => ({ who, name }));
  const linked = linkedAccounts(accountList, state.employees, settings.links);
  const suggested = suggestLinks(accountList, state.employees.filter((employee) => employee.active), linked);

  const byAccount = new Map<string, Punch[]>();
  for (const punch of punches) byAccount.set(punch.who, [...(byAccount.get(punch.who) ?? []), punch]);
  const accountsOf = (employeeId: number) => accountList.filter((account) => linked.get(account.who) === employeeId);

  // Qui est suivi, et à partir de quand.
  const people = state.employees
    .map((employee) => {
      const accounts = accountsOf(employee.id);
      const own = accounts.flatMap((account) => byAccount.get(account.who) ?? []);
      const first = accounts.map((account) => settings.since[account.who]).filter(Boolean).sort()[0] ?? "";
      const chosen = settings.from[String(employee.id)] ?? "";
      const start = employee.active && (accounts.length > 0 || chosen) ? trackingStart(chosen, first) : "";
      return { employee, accounts, own, first, chosen, start };
    })
    // Les personnes du planning ce mois-ci ; une personne retirée de l'équipe n'apparaît que si elle a pointé.
    .filter(({ employee, own }) => (employee.active ? overlapsPeriod(employee, allDays[0], allDays.at(-1)!) || own.length > 0 : own.length > 0));

  // Jours prévus où personne n'a scanné alors que plusieurs personnes suivies étaient attendues (magasin fermé ? panne ?).
  // Seul un pointage SCANNÉ par un compte relié à une personne prouve que le magasin était ouvert et qu'on pouvait
  // pointer : ni un essai de scan de la Direction un jour férié, ni une journée saisie à la main pour une personne
  // (sinon corriger une seule personne ferait compter toutes les autres absentes). C'est la Direction qui tranche :
  // « magasin fermé » (personne n'est attendu) ou « il était ouvert » (ceux qui n'ont pas pointé sont absents).
  const scannedDays = new Set(punches.filter((punch) => !punch.by && (linked.get(punch.who) ?? 0) > 0).map((punch) => parisDay(punch.at)));
  const nobody = days.filter((date) => {
    if (date >= today || scannedDays.has(date) || settings.closed.includes(date) || settings.opened.includes(date)) return false;
    const expected = people.filter(({ employee, start }) => {
      const plan = resolve(employee.id, date);
      return Boolean(start) && date >= start && !plan.outside && baseMinutes(plan) > 0;
    });
    // Le jour reste à régler tant qu'une personne attendue n'y a aucun pointage.
    return expected.length >= 2 && expected.some(({ own }) => !own.some((punch) => parisDay(punch.at) === date));
  });

  const rows: PersonRow[] = people.map(({ employee, accounts, own, first, chosen, start }) => {
    const list: DayReport[] = [];
    for (const date of days) {
      const plan = resolve(employee.id, date);
      const pairing = pairDay(own, date);
      // Hors de ses dates de présence : le jour n'existe pas pour elle, sauf si elle a quand même pointé.
      if (plan.outside && pairing.punches.length === 0) continue;
      list.push(dayReport({ date, plan, usual: usual(employee.id, date), pairing, today, tracked: Boolean(start) && date >= start, closed: settings.closed.includes(date), nobody: nobody.includes(date) }));
    }
    const tracked = Boolean(start) && Boolean(until) && start <= until;
    // Derniers jours prévus de suite sans pointage.
    let streak = 0;
    let streakFrom = "";
    for (const day of [...list].reverse()) {
      if (day.state === "encours" || day.planned === 0 || day.state === "ferme" || day.state === "nonsuivi") continue;
      if (day.state === "absent" || (day.state === "averifier" && day.check === "personne")) {
        streak += 1;
        streakFrom = day.date;
      } else break;
    }
    return {
      id: employee.id,
      name: employee.name,
      status: [poleName.get(employee.pole_id), statusLabel(employee)].filter(Boolean).join(" · "),
      color: employee.color,
      active: employee.active,
      accounts,
      start,
      chosen,
      first,
      tracked,
      reason: tracked ? "" : !employee.active ? "inactive" : start ? "plus-tard" : accounts.length === 0 ? "sans-compte" : "jamais",
      days: list.reverse(),
      totals: totalsOf(list),
      streak,
      streakFrom,
    };
  });

  const accounts: AccountRow[] = accountList
    .map(({ who, name }) => {
      const own = byAccount.get(who) ?? [];
      const ownDays = [...new Set(own.map((punch) => parisDay(punch.at)))];
      return { who, name, employeeId: linked.has(who) ? linked.get(who)! : null, suggestion: suggested.get(who) ?? 0, manual: manualId(who) > 0, first: settings.since[who] ?? "", punches: own.length, minutes: ownDays.reduce((sum, date) => sum + pairDay(own, date).gross, 0) };
    })
    .sort((a, b) => Number(a.employeeId !== null) - Number(b.employeeId !== null) || a.name.localeCompare(b.name, "fr"));

  const personOf = new Map(state.employees.map((employee) => [employee.id, employee.name]));
  const history: HistoryLine[] = [...punches]
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((punch) => {
      const employeeId = linked.has(punch.who) ? linked.get(punch.who)! : null;
      return { id: punch.id, day: parisDay(punch.at), time: parisClock(punch.at), kind: punch.kind, who: punch.who, account: names.get(punch.who) ?? punch.name, person: employeeId ? (personOf.get(employeeId) ?? "") : "", employeeId, by: punch.by ?? "" };
    });

  const trackedRows = rows.filter((row) => row.tracked);
  return {
    month,
    currentMonth,
    today,
    until,
    people: rows,
    accounts,
    employees: state.employees.map((employee) => ({ id: employee.id, name: employee.name, active: employee.active })),
    history,
    closed: settings.closed.filter((date) => date.startsWith(month)),
    opened: settings.opened.filter((date) => date.startsWith(month)),
    nobody,
    totals: trackedRows.length ? sumTotals(trackedRows.map((row) => row.totals)) : emptyTotals(),
    trackedCount: trackedRows.length,
    finished: month < currentMonth,
    closure: null,
  };
}

/** Pour un compte qui n'est pas de la Direction : les adresses e-mail des comptes ne sortent pas du serveur. */
export function withoutEmails(report: AbsenceReport): AbsenceReport {
  const alias = new Map<string, string>();
  const hide = (who: string) => alias.get(who) ?? alias.set(who, `compte-${alias.size + 1}`).get(who)!;
  return {
    ...report,
    people: report.people.map((person) => ({ ...person, accounts: person.accounts.map((account) => ({ ...account, who: hide(account.who) })), days: person.days.map((day) => ({ ...day, punches: day.punches.map((punch) => ({ ...punch, who: hide(punch.who) })) })) })),
    accounts: report.accounts.map((account) => ({ ...account, who: hide(account.who), name: account.name.includes("@") ? "Compte" : account.name })),
    history: report.history.map((line) => ({ ...line, who: hide(line.who), account: line.account.includes("@") ? "Compte" : line.account })),
  };
}
