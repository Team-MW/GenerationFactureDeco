/**
 * Planning du personnel : toutes les écritures. Une action reçoit le document complet, le modifie et note une ligne
 * au journal. Les erreurs de saisie lèvent `BadRequest`, avec un message lisible par l'utilisateur.
 * Ce fichier ne touche pas à la base : `store.ts` enregistre le document une fois l'action terminée.
 */
import { CATEGORIES, INTERIM_POLE, KINDS, TAGS, KIND_LABEL, LIST_KEYS, STATUSES, TIMED_KINDS, addDays, daysBetween, formatDuration, formatShort, formatTime, isISODate, isInterim, isTime, startOfWeek, DAY_NAMES, type Category, type EventDetails, type Kind, type Plan, type PlannedDay, type PlanningEvent, type Rhythm } from "./logic";
import type { PlanningDoc } from "./seed";

export class BadRequest extends Error {}

type Payload = Record<string, unknown>;

/* ───────────────────────── Contrôles communs ───────────────────────── */

const text = (value: unknown, max = 200) => (typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "");
function required(value: unknown, label: string, max = 120): string {
  const result = text(value, max);
  if (!result) throw new BadRequest(`${label} : ce champ est obligatoire.`);
  return result;
}
function date(value: unknown, label = "La date"): string {
  if (!isISODate(value)) throw new BadRequest(`${label} n'est pas valide.`);
  return value;
}
function integer(value: unknown, label: string): number {
  const result = Number(value);
  if (!Number.isInteger(result)) throw new BadRequest(`${label} : nombre entier attendu.`);
  return result;
}
const optionalTime = (value: unknown, label: string): string | null => {
  if (value === null || value === undefined || value === "") return null;
  if (!isTime(value)) throw new BadRequest(`${label} : heure invalide.`);
  return value;
};

/** Vérifie une journée. Les types sans heures (repos, école, congé, maladie) perdent leurs heures. */
function plan(value: unknown): Plan {
  const input = (value ?? {}) as Payload;
  if (!KINDS.includes(input.kind as Kind)) throw new BadRequest("Type de journée inconnu.");
  const kind = input.kind as Kind;
  const note = text(input.note, 200);
  if (!TIMED_KINDS.includes(kind)) return { kind, start: null, end: null, pause: 0, note };
  const start = optionalTime(input.start, "Heure de début");
  const end = optionalTime(input.end, "Heure de fin");
  if (kind === "travail" && (!start || !end)) throw new BadRequest("Indiquez l'heure de début et l'heure de fin.");
  if (start && end && end <= start) throw new BadRequest("L'heure de fin doit être après l'heure de début.");
  const pause = Math.max(0, Math.min(600, Math.round(Number(input.pause) || 0)));
  if (kind !== "travail" && kind !== "extra") return { kind, start, end, pause, note };
  // Étiquette comptable (D ou B) et heures supplémentaires : seulement sur un jour travaillé.
  const label = (value: unknown) => (TAGS as readonly unknown[]).includes(value) ? (value as (typeof TAGS)[number]) : "";
  const tag = label(input.tag);
  const sup = Math.round(Number(input.sup) || 0);
  if (sup < 0 || sup > 720) throw new BadRequest("Heures supplémentaires : entre 0 et 12 heures.");
  const supTag = label(input.sup_tag);
  return { kind, start, end, pause, note, ...(tag ? { tag } : {}), ...(sup ? { sup, ...(supTag ? { sup_tag: supTag } : {}) } : {}) };
}

const describe = (p: Plan) => `${p.start && p.end ? `${formatTime(p.start)}–${formatTime(p.end)}${p.kind === "travail" ? "" : ` (${KIND_LABEL[p.kind]})`}` : KIND_LABEL[p.kind]}${p.tag ? ` · ${p.tag}` : ""}${p.sup ? ` · + ${formatDuration(p.sup)} sup ${p.sup_tag || p.tag || ""}`.trimEnd() : ""}`;

function employee(doc: PlanningDoc, value: unknown) {
  const id = integer(value, "Personne");
  const found = doc.employees.find((e) => e.id === id);
  if (!found) throw new BadRequest("Cette personne n'existe plus.");
  return found;
}
function eventOf(doc: PlanningDoc, value: unknown) {
  const id = integer(value, "Événement");
  const found = doc.events.find((e) => e.id === id);
  if (!found) throw new BadRequest("Cet événement n'existe plus.");
  return found;
}

function log(doc: PlanningDoc, action: string, summary: string) {
  const now = new Date();
  // Heure de Paris : le serveur, lui, tourne en temps universel.
  const at = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "medium" }).format(now);
  doc.journal.push({ id: doc.nextId++, at, action, summary });
  if (doc.journal.length > 400) doc.journal = doc.journal.slice(-400);
}

const setShift = (doc: PlanningDoc, employeeId: number, day: string, p: Plan) => {
  // Intérimaire à la journée : le jour est ajouté, changé ou (repos) retiré directement dans sa liste.
  const person = doc.employees.find((e) => e.id === employeeId);
  if (person?.days) {
    person.days = [...person.days.filter((d) => d.date !== day), ...(p.kind === "repos" ? [] : [{ date: day, ...p }])].sort((a, b) => a.date.localeCompare(b.date));
    return;
  }
  doc.shifts = doc.shifts.filter((s) => !(s.employee_id === employeeId && s.date === day));
  doc.shifts.push({ employee_id: employeeId, date: day, ...p });
};
const renumber = <T extends { position: number }>(list: T[]) => list.forEach((item, index) => (item.position = index + 1));

/** Déplace un élément d'un cran dans sa liste (déjà triée), puis renumérote. */
function move<T extends { id: number; position: number }>(list: T[], id: number, dir: number) {
  const index = list.findIndex((item) => item.id === id);
  const target = index + (dir < 0 ? -1 : 1);
  if (index < 0 || target < 0 || target >= list.length) return;
  [list[index], list[target]] = [list[target], list[index]];
  renumber(list);
}

function details(category: Category, value: unknown): EventDetails {
  const input = (value ?? {}) as Payload;
  if (category === "arrivage") {
    const fournisseurs = (Array.isArray(input.fournisseurs) ? input.fournisseurs : [])
      .map((line) => ({ nom: text((line as Payload)?.nom, 80), produits: text((line as Payload)?.produits, 200) }))
      .filter((line) => line.nom || line.produits)
      .slice(0, 30);
    return {
      transporteur: text(input.transporteur, 80),
      vehicules: (Array.isArray(input.vehicules) ? input.vehicules : []).map((v) => text(v, 80)).filter(Boolean).slice(0, 10),
      fournisseurs,
      depot: text(input.depot, 80),
      statut: STATUSES.includes(input.statut as never) ? (input.statut as EventDetails["statut"]) : "prevu",
    };
  }
  if (category === "travaux") return { intervenant: text(input.intervenant, 80) };
  return {};
}

/* ───────────────────────── Actions ───────────────────────── */

const ACTIONS: Record<string, (doc: PlanningDoc, payload: Payload) => void> = {
  /* Planning */
  set_shift(doc, payload) {
    const person = employee(doc, payload.employee_id);
    const dates = (Array.isArray(payload.dates) ? payload.dates : []).map((d) => date(d));
    if (dates.length === 0) throw new BadRequest("Choisissez au moins un jour.");
    const p = plan(payload.plan);
    for (const day of dates.slice(0, 62)) setShift(doc, person.id, day, p);
    log(doc, "Journée modifiée", `${person.name} · ${dates.map(formatShort).join(", ")} : ${describe(p)}`);
  },
  set_template(doc, payload) {
    const person = employee(doc, payload.employee_id);
    const day = integer(payload.weekday, "Jour");
    if (day < 0 || day > 6) throw new BadRequest("Jour de la semaine invalide.");
    if (person.days) throw new BadRequest(`${person.name} est programmé(e) à la journée : pas de semaine type.`);
    const p = plan(payload.plan);
    doc.templates = doc.templates.filter((t) => !(t.employee_id === person.id && t.weekday === day));
    doc.templates.push({ employee_id: person.id, weekday: day, ...p });
    // La modification ponctuelle de cette date ne doit pas masquer la nouvelle semaine type.
    if (payload.date) {
      const on = date(payload.date);
      doc.shifts = doc.shifts.filter((s) => !(s.employee_id === person.id && s.date === on));
    }
    log(doc, "Semaine type modifiée", `${person.name} · tous les ${DAY_NAMES[day].toLowerCase()}s : ${describe(p)}`);
  },
  reset_shift(doc, payload) {
    const person = employee(doc, payload.employee_id);
    const on = date(payload.date);
    doc.shifts = doc.shifts.filter((s) => !(s.employee_id === person.id && s.date === on));
    log(doc, "Retour à la semaine type", `${person.name} · ${formatShort(on)}`);
  },
  reset_range(doc, payload) {
    const from = date(payload.from, "Le début de la période");
    const to = date(payload.to, "La fin de la période");
    const person = payload.employee_id == null ? null : employee(doc, payload.employee_id);
    const before = doc.shifts.length;
    doc.shifts = doc.shifts.filter((s) => !(s.date >= from && s.date <= to && (!person || s.employee_id === person.id)));
    log(doc, "Retour à la semaine type", `${person ? person.name : "Toute l'équipe"} · du ${formatShort(from)} au ${formatShort(to)} (${before - doc.shifts.length} modification${before - doc.shifts.length > 1 ? "s" : ""} retirée${before - doc.shifts.length > 1 ? "s" : ""})`);
  },
  swap_shifts(doc, payload) {
    const a = employee(doc, payload.a_employee);
    const b = employee(doc, payload.b_employee);
    const aDate = date(payload.a_date);
    const bDate = date(payload.b_date);
    const aPlan = plan(payload.a_plan);
    const bPlan = plan(payload.b_plan);
    setShift(doc, a.id, aDate, bPlan);
    setShift(doc, b.id, bDate, aPlan);
    log(doc, "Journées échangées", `${a.name} (${formatShort(aDate)}) ⇄ ${b.name} (${formatShort(bDate)})`);
  },
  copy_week(doc, payload) {
    const from = date(payload.from, "La semaine à copier");
    const to = date(payload.to, "La semaine à remplir");
    const shift = daysBetween(from, to);
    const copied = doc.shifts.filter((s) => s.date >= from && s.date <= addDays(from, 6)).map((s) => ({ ...s, date: addDays(s.date, shift) }));
    doc.shifts = [...doc.shifts.filter((s) => !(s.date >= to && s.date <= addDays(to, 6))), ...copied];
    log(doc, "Semaine copiée", `Semaine du ${formatShort(from)} → semaine du ${formatShort(to)} (${copied.length} modification${copied.length > 1 ? "s" : ""})`);
  },

  /* Équipe */
  save_employee(doc, payload) {
    const input = (payload.employee ?? {}) as Payload;
    const name = required(input.name, "Nom", 60);
    const interim = isInterim(text(input.role, 40));
    const job = interim ? required(input.job, "Rôle de l'intérimaire", 40) : "";
    let poleId = interim ? 0 : integer(input.pole_id, "Pôle");
    if (!interim && !doc.poles.some((p) => p.id === poleId)) throw new BadRequest("Choisissez un pôle.");
    const hours = input.contract_hours === null || input.contract_hours === undefined || input.contract_hours === "" ? null : Number(input.contract_hours);
    if (hours !== null && (!Number.isFinite(hours) || hours < 0 || hours > 80)) throw new BadRequest("Heures de contrat : nombre entre 0 et 80.");
    const optionalDate = (value: unknown, label: string) => {
      if (value === null || value === undefined || value === "") return null;
      if (!isISODate(value)) throw new BadRequest(`${label} : date incorrecte.`);
      return value;
    };
    // Périodes de présence : la liste « periods », ou à défaut les deux anciennes dates.
    const rawPeriods: Payload[] = Array.isArray(input.periods) ? (input.periods as Payload[]) : [{ start: input.start_date, end: input.end_date }];
    if (rawPeriods.length > 30) throw new BadRequest("Trop de périodes : 30 au maximum.");
    const periods = rawPeriods
      .map((raw) => ({ start: optionalDate(raw?.start, "Date de début"), end: optionalDate(raw?.end, "Date de fin") }))
      .filter((period) => period.start || period.end);
    for (const period of periods) if (period.start && period.end && period.end < period.start) throw new BadRequest("La date de fin doit être après la date de début.");
    periods.sort((a, b) => (a.start ?? "").localeCompare(b.start ?? ""));
    const start_date = null;
    const end_date = null;
    let rhythm: Rhythm | null = null;
    if (input.rhythm) {
      const raw = input.rhythm as Payload;
      if (!isISODate(raw.anchor)) throw new BadRequest("Alternance : indiquez le lundi d'une semaine d'école.");
      const school_weeks = Number(raw.school_weeks);
      const work_weeks = Number(raw.work_weeks);
      if (![school_weeks, work_weeks].every((n) => Number.isInteger(n) && n >= 1 && n <= 26)) throw new BadRequest("Alternance : nombre de semaines entre 1 et 26.");
      rhythm = { anchor: startOfWeek(raw.anchor), school_weeks, work_weeks };
    }
    // Intérimaire à la journée : des dates précises, à la place de la semaine type, des périodes et de l'alternance.
    let days: PlannedDay[] | null = null;
    if (Array.isArray(input.days)) {
      if (input.days.length > 400) throw new BadRequest("Trop de jours : 400 au maximum.");
      days = (input.days as Payload[]).map((raw) => ({ date: date(raw?.date, "La date d'un jour de travail"), ...plan(raw) })).sort((a, b) => a.date.localeCompare(b.date));
      const twice = days.find((day, index) => index > 0 && days?.[index - 1].date === day.date);
      if (twice) throw new BadRequest(`Le ${formatShort(twice.date)} est noté deux fois.`);
    }
    // Les intérimaires ont leur propre section du planning, créée au premier enregistrement.
    if (interim) {
      let section = doc.poles.find((p) => isInterim(p.name));
      if (!section) {
        section = { id: doc.nextId++, name: INTERIM_POLE, color: "#7c3aed", position: Math.max(0, ...doc.poles.map((p) => p.position)) + 1 };
        doc.poles.push(section);
      }
      poleId = section.id;
    }
    const fields = { start_date, end_date, periods: days ? [] : periods, rhythm: days ? null : rhythm, days, name, pole_id: poleId, role: text(input.role, 40), job, contract_hours: hours, color: /^#[0-9a-fA-F]{6}$/.test(String(input.color)) ? String(input.color) : "#475569", duo: text(input.duo, 60) || null, phone: text(input.phone, 30), notes: text(input.notes, 500) };
    let person = input.id == null ? undefined : doc.employees.find((e) => e.id === Number(input.id));
    // Retour à une semaine type : les jours déjà programmés restent au planning, comme modifications ponctuelles.
    const before = person?.days && !days ? person.days : [];
    if (person) Object.assign(person, fields);
    else {
      person = { id: doc.nextId++, ...fields, active: true, position: Math.max(0, ...doc.employees.map((e) => e.position)) + 1 };
      doc.employees.push(person);
    }
    for (const { date: day, ...p } of before) setShift(doc, person.id, day, p);
    if (!days && Array.isArray(payload.week)) {
      if (payload.week.length !== 7) throw new BadRequest("La semaine type doit compter 7 jours.");
      const week = payload.week.map(plan);
      const id = person.id;
      doc.templates = [...doc.templates.filter((t) => t.employee_id !== id), ...week.map((p, weekday) => ({ employee_id: id, weekday, ...p }))];
    }
    log(doc, input.id == null ? "Personne ajoutée" : "Fiche modifiée", name);
  },
  set_employee_active(doc, payload) {
    const person = employee(doc, payload.employee_id);
    person.active = Boolean(payload.active);
    log(doc, person.active ? "Personne réactivée" : "Personne archivée", person.name);
  },
  delete_employee(doc, payload) {
    const person = employee(doc, payload.employee_id);
    doc.employees = doc.employees.filter((e) => e.id !== person.id);
    doc.templates = doc.templates.filter((t) => t.employee_id !== person.id);
    doc.shifts = doc.shifts.filter((s) => s.employee_id !== person.id);
    doc.staff = doc.staff.filter((s) => s.employee_id !== person.id);
    log(doc, "Personne supprimée", person.name);
  },
  move_employee(doc, payload) {
    const person = employee(doc, payload.employee_id);
    const all = [...doc.employees].sort((a, b) => a.position - b.position);
    const samePole = all.filter((e) => e.pole_id === person.pole_id && e.active === person.active);
    move(samePole, person.id, Number(payload.dir));
    // Les autres pôles gardent leur ordre ; on renumérote l'ensemble, pôle par pôle.
    const poles = [...doc.poles].sort((a, b) => a.position - b.position);
    const ordered = poles.flatMap((pole) => (pole.id === person.pole_id ? [...samePole, ...all.filter((e) => e.pole_id === pole.id && e.active !== person.active)] : all.filter((e) => e.pole_id === pole.id)));
    renumber(ordered);
    doc.employees = ordered;
  },
  save_pole(doc, payload) {
    const input = (payload.pole ?? {}) as Payload;
    const name = required(input.name, "Nom du pôle", 40);
    const color = /^#[0-9a-fA-F]{6}$/.test(String(input.color)) ? String(input.color) : "#475569";
    const pole = input.id == null ? undefined : doc.poles.find((p) => p.id === Number(input.id));
    if (pole) Object.assign(pole, { name, color });
    else doc.poles.push({ id: doc.nextId++, name, color, position: Math.max(0, ...doc.poles.map((p) => p.position)) + 1 });
    log(doc, pole ? "Pôle modifié" : "Pôle ajouté", name);
  },
  move_pole(doc, payload) {
    doc.poles.sort((a, b) => a.position - b.position);
    move(doc.poles, integer(payload.pole_id, "Pôle"), Number(payload.dir));
  },
  delete_pole(doc, payload) {
    const id = integer(payload.pole_id, "Pôle");
    const pole = doc.poles.find((p) => p.id === id);
    if (!pole) throw new BadRequest("Ce pôle n'existe plus.");
    if (doc.employees.some((e) => e.pole_id === id)) throw new BadRequest(`Le pôle « ${pole.name} » contient encore des personnes : déplacez-les ou supprimez-les d'abord.`);
    doc.poles = doc.poles.filter((p) => p.id !== id);
    renumber(doc.poles);
    log(doc, "Pôle supprimé", pole.name);
  },

  /* Agenda */
  save_event(doc, payload) {
    const input = (payload.event ?? {}) as Payload;
    if (!CATEGORIES.includes(input.category as Category)) throw new BadRequest("Catégorie inconnue.");
    const category = input.category as Category;
    const start_date = date(input.start_date, "La date de début");
    const end_date = input.end_date ? date(input.end_date, "La date de fin") : start_date;
    if (end_date < start_date) throw new BadRequest("La date de fin doit être après la date de début.");
    const recurrence = input.recurrence === "weekly" || input.recurrence === "monthly" ? input.recurrence : "none";
    const weekdays = [...new Set((Array.isArray(input.weekdays) ? input.weekdays : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
    if (recurrence !== "none" && weekdays.length === 0) throw new BadRequest("Choisissez au moins un jour pour la répétition.");
    const nth = recurrence === "monthly" ? Number(input.nth) : null;
    if (nth !== null && ![1, 2, 3, 4, 5, -1].includes(nth)) throw new BadRequest("Répétition mensuelle : choisissez le 1er, 2e, 3e, 4e, 5e ou dernier.");
    const start_time = optionalTime(input.start_time, "Heure de début");
    const end_time = optionalTime(input.end_time, "Heure de fin");
    if (start_time && end_time && end_time <= start_time) throw new BadRequest("L'heure de fin doit être après l'heure de début.");
    const fields: Omit<PlanningEvent, "id"> = {
      category,
      title: required(input.title, "Titre", 120),
      start_date,
      end_date,
      recurrence,
      weekdays: recurrence === "none" ? [] : recurrence === "monthly" ? weekdays.slice(0, 1) : weekdays,
      nth,
      until: recurrence !== "none" && input.until ? date(input.until, "La fin de la répétition") : null,
      start_time,
      end_time,
      location: text(input.location, 120),
      details: details(category, input.details),
      notes: text(input.notes, 1000),
    };
    const existing = input.id == null ? undefined : doc.events.find((e) => e.id === Number(input.id));
    if (existing) {
      // La règle change : les exceptions et affectations des anciennes dates n'ont plus de sens.
      if (existing.recurrence !== fields.recurrence || existing.weekdays.join() !== fields.weekdays.join() || existing.nth !== fields.nth) {
        doc.exceptions = doc.exceptions.filter((x) => x.event_id !== existing.id);
      }
      // Un événement ponctuel qui change de date emporte ses personnes affectées.
      if (existing.recurrence === "none" && fields.recurrence === "none" && existing.start_date !== fields.start_date) {
        for (const line of doc.staff) if (line.event_id === existing.id && line.date === existing.start_date) line.date = fields.start_date;
      }
      Object.assign(existing, fields);
    } else doc.events.push({ id: doc.nextId++, ...fields });
    log(doc, existing ? "Agenda modifié" : "Agenda : ajout", `${fields.title} · ${formatShort(start_date)}`);
  },
  delete_event(doc, payload) {
    const event = eventOf(doc, payload.event_id);
    doc.events = doc.events.filter((e) => e.id !== event.id);
    doc.exceptions = doc.exceptions.filter((x) => x.event_id !== event.id);
    doc.staff = doc.staff.filter((s) => s.event_id !== event.id);
    log(doc, "Agenda : suppression", event.title);
  },
  move_occurrence(doc, payload) {
    const event = eventOf(doc, payload.event_id);
    const orig = date(payload.orig_date);
    const to = date(payload.to_date, "La nouvelle date");
    if (event.recurrence === "none") {
      const length = daysBetween(event.start_date, event.end_date);
      // Les affectations suivent l'événement.
      for (const line of doc.staff) if (line.event_id === event.id && line.date === event.start_date) line.date = to;
      event.start_date = to;
      event.end_date = addDays(to, length);
    } else {
      doc.exceptions = doc.exceptions.filter((x) => !(x.event_id === event.id && x.orig_date === orig));
      if (to !== orig) doc.exceptions.push({ event_id: event.id, orig_date: orig, action: "move", new_date: to });
    }
    log(doc, "Agenda : déplacement", `${event.title} · ${formatShort(orig)} → ${formatShort(to)}`);
  },
  skip_occurrence(doc, payload) {
    const event = eventOf(doc, payload.event_id);
    const orig = date(payload.orig_date);
    doc.exceptions = doc.exceptions.filter((x) => !(x.event_id === event.id && x.orig_date === orig));
    doc.exceptions.push({ event_id: event.id, orig_date: orig, action: "skip", new_date: null });
    log(doc, "Agenda : date annulée", `${event.title} · ${formatShort(orig)}`);
  },
  restore_occurrence(doc, payload) {
    const event = eventOf(doc, payload.event_id);
    const orig = date(payload.orig_date);
    doc.exceptions = doc.exceptions.filter((x) => !(x.event_id === event.id && x.orig_date === orig));
    log(doc, "Agenda : date rétablie", `${event.title} · ${formatShort(orig)}`);
  },
  set_event_staff(doc, payload) {
    const event = eventOf(doc, payload.event_id);
    const orig = date(payload.orig_date);
    const ids = [...new Set((Array.isArray(payload.employee_ids) ? payload.employee_ids : []).map(Number))].filter((id) => doc.employees.some((e) => e.id === id));
    doc.staff = [...doc.staff.filter((s) => !(s.event_id === event.id && s.date === orig)), ...ids.map((employee_id) => ({ event_id: event.id, date: orig, employee_id }))];
    const names = ids.map((id) => doc.employees.find((e) => e.id === id)?.name).join(", ");
    log(doc, "Agenda : équipe affectée", `${event.title} · ${formatShort(orig)} : ${names || "personne"}`);
  },

  /* Réglages */
  save_settings(doc, payload) {
    const input = (payload.settings ?? {}) as Payload;
    for (const key of LIST_KEYS) {
      if (!Array.isArray(input[key])) continue;
      doc.settings[key] = [...new Set((input[key] as unknown[]).map((v) => text(v, 80)).filter(Boolean))].slice(0, 100);
    }
    log(doc, "Réglages modifiés", "Listes de choix");
  },
};

export const isAction = (type: unknown): type is string => typeof type === "string" && Object.hasOwn(ACTIONS, type);

/** Applique une action au document. Lève `BadRequest` si la saisie est refusée. */
export function applyAction(doc: PlanningDoc, type: string, payload: unknown): void {
  if (!isAction(type)) throw new BadRequest("Action inconnue.");
  ACTIONS[type](doc, (payload && typeof payload === "object" ? payload : {}) as Payload);
}
