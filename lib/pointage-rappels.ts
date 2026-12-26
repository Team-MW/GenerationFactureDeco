/**
 * Rappels de pointage : à l'heure de fin prévue au planning, une notification « pensez à pointer votre départ »
 * part sur le téléphone de la personne. Fonctions pures (aucune lecture de base ici) : la tâche de fond
 * (app/api/rappels/route.ts) lit les données et envoie ; la décision est prise ici, et testée à part.
 *
 * Un rappel part seulement si :
 *   - le compte qui a abonné le téléphone est relié à une fiche active du planning (le même lien que « Mon planning ») ;
 *   - la journée prévue a une heure de fin (travail, extra ou formation) ;
 *   - l'heure de fin est passée depuis moins de REMIND_WINDOW minutes ;
 *   - la personne a pointé son arrivée aujourd'hui et pas encore son départ ;
 *   - aucun rappel ne lui a déjà été envoyé aujourd'hui.
 */
import { TIMED_KINDS, formatTime, timeToMinutes, type Employee, type ResolvedPlan } from "./planning/logic";
import { personOfAccount, type Account } from "./pointage-absences";
import { parisDay, type Punch } from "./pointage";

/** Minutes après l'heure de fin pendant lesquelles le rappel peut encore partir (la tâche passe chaque minute). */
export const REMIND_WINDOW = 30;
/** Rappels envoyés gardés en mémoire ce nombre de jours, puis oubliés. */
export const SENT_DAYS = 3;

export interface Due {
  who: string;
  /** Nom de la fiche du planning. */
  person: string;
  /** Heure de fin prévue, « 19:00 ». */
  end: string;
  /** Clé du rappel envoyé : « compte|jour ». */
  key: string;
}

export interface DueInput {
  /** Jour à Paris, « AAAA-MM-JJ ». */
  today: string;
  /** Heure à Paris, en minutes depuis minuit. */
  nowMinutes: number;
  /** Comptes qui ont au moins un téléphone abonné. */
  subscribed: Account[];
  /** Tous les comptes de l'équipe (null : liste illisible, seul un lien choisi par la Direction compte). */
  accounts: Account[] | null;
  employees: Pick<Employee, "id" | "name" | "active">[];
  links: Record<string, number>;
  planOf: (employeeId: number) => ResolvedPlan;
  punches: Punch[];
  sent: Record<string, string>;
}

export function dueReminders({ today, nowMinutes, subscribed, accounts, employees, links, planOf, punches, sent }: DueInput): Due[] {
  const due: Due[] = [];
  const seen = new Set<string>();
  for (const account of subscribed) {
    if (!account.who || seen.has(account.who)) continue;
    seen.add(account.who);
    const key = `${account.who}|${today}`;
    if (sent[key]) continue;
    const owner = personOfAccount(account, accounts, employees, links);
    const person = owner.id ? employees.find((employee) => employee.id === owner.id && employee.active) : undefined;
    if (!person) continue;
    const plan = planOf(person.id);
    if (plan.outside || !TIMED_KINDS.includes(plan.kind) || !plan.end) continue;
    const end = timeToMinutes(plan.end);
    if (nowMinutes < end || nowMinutes >= end + REMIND_WINDOW) continue;
    const mine = punches.filter((p) => p.who === account.who && parisDay(p.at) === today).sort((a, b) => a.at.localeCompare(b.at));
    if (mine.at(-1)?.kind !== "in") continue;
    due.push({ who: account.who, person: person.name, end: plan.end, key });
  }
  return due;
}

/** Le texte de la notification. */
export const reminderText = (due: Due) => ({
  title: "Pointage DECOSHOP",
  body: `Votre journée se termine à ${formatTime(due.end)}. N'oubliez pas de pointer votre départ : scannez le QR code du magasin.`,
  url: "/pointage",
});

/** La notification d'essai, envoyée une minute après l'activation (ou tout de suite avec « Envoyer un essai »). */
export const TEST_TEXT = {
  title: "Pointage DECOSHOP",
  body: "C'est bon : vous recevrez ici un rappel pour pointer votre départ, à l'heure de fin prévue sur votre planning.",
  url: "/pointage",
};

/** Notifications d'essai à envoyer maintenant, et celles trop vieilles (plus de 10 minutes de retard) à oublier sans envoi. */
export function testsDue(tests: Record<string, string>, now: number): { send: string[]; drop: string[] } {
  const send: string[] = [];
  const drop: string[] = [];
  for (const [endpoint, at] of Object.entries(tests)) {
    const time = Date.parse(at);
    if (!Number.isFinite(time) || now - time > 10 * 60_000) drop.push(endpoint);
    else if (time <= now) send.push(endpoint);
  }
  return { send, drop };
}

/** Rappels envoyés trop anciens : à oublier. */
export function oldSent(sent: Record<string, string>, today: string): string[] {
  const limit = new Date(`${today}T12:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() - SENT_DAYS);
  const first = limit.toISOString().slice(0, 10);
  return Object.keys(sent).filter((key) => (key.split("|").at(-1) ?? "") < first);
}
