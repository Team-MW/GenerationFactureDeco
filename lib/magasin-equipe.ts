import { readDoc, writeDoc } from "./magasin";
import { expandEvents, isISODate, makeResolver, occurrencesOn, rangeDays, startOfWeek, addDays, statusLabel, type Kind } from "./planning/logic";
import { planningState } from "./planning/store";
import { isPickup } from "./orders/logic";
import { loadDb } from "./orders/store";
import { getSav } from "./sav/store";
import { inTour } from "./sav/types";
import { StoreError } from "./supabase";

/**
 * « En direct » de la maquette 3D : qui est au magasin, où, et jusqu'à quand.
 *   - Les horaires viennent du planning du personnel, en lecture seule : rien n'y est modifié ici.
 *   - La place de chacun est posée à la main sur la maquette. Elle est gardée dans deco_settings, clé « magasin_equipe ».
 *   - Les places et les pauses sont celles du jour : elles s'effacent le lendemain, aucun historique n'est conservé.
 */

/** Salle : 1 à 4, ou 0 = dehors. */
interface Place {
  x: number | null;
  z: number | null;
  r: number | null;
  /** Heure d'arrivée à cette place, « HH:MM ». */
  at: string;
  /** Début de la pause en cours. */
  p?: string;
}
/** Un moment terminé de la journée : du temps dans une salle, ou une pause (`p`). */
interface Segment {
  id: number;
  r: number | null;
  a: string;
  b: string;
  p?: 1;
}
interface TeamDoc {
  version: number;
  day: string;
  now: Record<string, Place>;
  log: Segment[];
  /** Place habituelle, gardée d'un jour à l'autre. */
  fixed: Record<string, { x: number; z: number; r: number }>;
}

const NAME = "magasin_equipe";

/** Date et heure de Paris : le serveur, lui, tourne en temps universel. */
function parisNow() {
  const [day, time] = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "medium" }).format(new Date()).split(" ");
  return { day, time: time.slice(0, 5), seconds: time };
}

async function load(day: string): Promise<TeamDoc> {
  const stored = await readDoc<TeamDoc>(NAME);
  const doc: TeamDoc = { version: stored?.version ?? 0, day, now: {}, log: [], fixed: stored?.fixed ?? {} };
  if (stored?.day === day) Object.assign(doc, { now: stored.now ?? {}, log: stored.log ?? [] });
  return doc;
}

/** Tournée du jour, comme dans l'espace Livreur : seulement des nombres, aucune donnée client. Null si elle est illisible. */
async function tourOf(date: string) {
  try {
    const [{ orders }, sav] = await Promise.all([loadDb(), getSav()]);
    const stops = orders.filter((order) => order.scheduledDate === date && !isPickup(order) && order.status !== "cancelled");
    const visits = sav.tickets.filter((ticket) => inTour(ticket, date));
    return {
      total: stops.length + visits.length,
      done: stops.filter((order) => order.status === "done").length + visits.filter((ticket) => ticket.status === "terminee").length,
    };
  } catch (error) {
    console.error("[magasin]", error);
    return null;
  }
}

/** Ce que la maquette affiche pour une date (aujourd'hui par défaut). */
export async function teamState(wanted?: string | null) {
  const { day: today, seconds } = parisNow();
  const date = isISODate(wanted) ? wanted : today;
  const monday = startOfWeek(date);
  const sunday = addDays(monday, 6);
  const [planning, doc, tour] = await Promise.all([planningState(monday, sunday), load(today), tourOf(date)]);
  const resolve = makeResolver(planning);
  const poles = new Map(planning.poles.map((pole) => [pole.id, pole]));
  // Une maladie n'a pas à s'afficher sur le plan du magasin : seulement « absent ».
  const shown = (kind: Kind) => (kind === "maladie" ? "absent" : kind);

  const people = planning.employees
    .filter((person) => person.active && !resolve(person.id, date).outside)
    .map((person) => {
      const plan = resolve(person.id, date);
      const pole = poles.get(person.pole_id);
      return {
        id: person.id,
        name: person.name,
        color: person.color,
        status: statusLabel(person),
        pole: pole?.name ?? "",
        kind: shown(plan.kind),
        start: plan.start,
        end: plan.end,
        pause: plan.pause,
        sup: plan.sup ?? 0,
        week: rangeDays(monday, sunday).map((day) => {
          const p = resolve(person.id, day);
          return { kind: p.outside ? "absent" : shown(p.kind), start: p.start, end: p.end, pause: p.pause, sup: p.sup ?? 0 };
        }),
      };
    });
  const names = new Map(planning.employees.map((person) => [person.id, person.name]));
  const events = occurrencesOn(expandEvents(planning.events, planning.exceptions, date, date), date)
    .filter(({ event }) => event.details?.statut !== "annule")
    .map(({ event, origDate }) => ({
      title: event.title,
      category: event.category,
      start: event.start_time,
      end: event.end_time,
      carrier: event.category === "arrivage" ? (event.details?.transporteur ?? "") : "",
      place: event.location || event.details?.depot || "",
      status: event.category === "arrivage" ? (event.details?.statut ?? "prevu") : "",
      team: planning.staff.filter((line) => line.event_id === event.id && line.date === origDate).map((line) => names.get(line.employee_id)).filter(Boolean),
    }));
  return { today, date, now: seconds, people, events, tour, places: date === today ? doc.now : {}, log: date === today ? doc.log : [], fixed: doc.fixed };
}

/** Change la place ou la pause d'une personne, puis renvoie l'état du jour. */
export async function teamAction(input: unknown) {
  const body = (input ?? {}) as { type?: unknown; id?: unknown; x?: unknown; z?: unknown; r?: unknown; on?: unknown };
  const id = Number(body.id);
  if (!Number.isInteger(id) || id < 1) throw new StoreError("Personne inconnue.");
  const { day, time } = parisNow();
  const planning = await planningState(day, day);
  const person = planning.employees.find((e) => e.id === id && e.active);
  if (!person) throw new StoreError("Cette personne n'est plus au planning.");

  for (let attempt = 0; attempt < 5; attempt++) {
    const doc = await load(day);
    const usual = doc.fixed[id];
    let current: Place | undefined = doc.now[id];
    const close = () => {
      if (current && current.at < time) doc.log.push({ id, r: current.r, a: current.at, b: time });
    };
    if (body.type === "place") {
      const [x, z, r] = [body.x, body.z, body.r].map(Number);
      if (![x, z].every((n) => Number.isFinite(n) && Math.abs(n) <= 60) || !Number.isInteger(r) || r < 0 || r > 4) throw new StoreError("Place invalide.");
      const spot = { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 };
      if (current && current.r === r) Object.assign(current, spot);
      else {
        close();
        // Le début de journée se passait à sa place habituelle, si elle en a une.
        const start = makeResolver(planning)(id, day).start;
        if (!current && usual && start && start < time && !doc.log.some((line) => line.id === id)) doc.log.push({ id, r: usual.r, a: start, b: time });
        doc.now[id] = { ...spot, r, at: time, ...(current?.p ? { p: current.p } : {}) };
      }
    } else if (body.type === "pause") {
      if (!current) {
        const plan = makeResolver(planning)(id, day);
        current = doc.now[id] = { x: usual?.x ?? null, z: usual?.z ?? null, r: usual?.r ?? null, at: plan.start && plan.start < time ? plan.start : time };
      }
      if (body.on) current.p ??= time;
      else if (current.p) {
        if (current.p < time) doc.log.push({ id, r: null, a: current.p, b: time, p: 1 });
        delete current.p;
      }
    } else if (body.type === "habitude") {
      if (!body.on) delete doc.fixed[id];
      else if (current?.x != null && current.z != null && current.r != null) doc.fixed[id] = { x: current.x, z: current.z, r: current.r };
      else throw new StoreError(`Placez d'abord ${person.name} sur le plan.`);
    } else throw new StoreError("Action inconnue.");
    const expected = doc.version;
    if (await writeDoc(NAME, expected, { ...doc, version: expected + 1 })) return teamState();
    // Un autre poste vient d'enregistrer : on repart de ses données.
  }
  throw new StoreError("Plusieurs postes modifient l'équipe en même temps. Réessayez.");
}
