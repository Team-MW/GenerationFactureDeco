/**
 * Planning du personnel : contenu de départ, créé au premier lancement. Tout se modifie ensuite dans l'application
 * (onglets Équipe, Agenda et Réglages).
 */
import { DEFAULT_LISTS, addDays, arrivalTitle, startOfWeek, type Employee, type EventDetails, type JournalLine, type Kind, type Plan, type PlanningEvent, type PlanningState, type Template } from "./logic";

/** Tout ce qui est enregistré : l'état, plus le journal et le compteur d'identifiants. */
export interface PlanningDoc extends PlanningState {
  journal: JournalLine[];
  nextId: number;
}

const full: Plan = { kind: "travail", start: "10:00", end: "19:00", pause: 60, note: "" };
const short: Plan = { kind: "travail", start: "10:00", end: "18:00", pause: 60, note: "" };
const afternoon: Plan = { kind: "travail", start: "14:00", end: "19:00", pause: 0, note: "" };
const off = (kind: Kind): Plan => ({ kind, start: null, end: null, pause: 0, note: "" });
const rest = off("repos");
const school = off("ecole");
const extra: Plan = { ...short, kind: "extra" };

const COLORS = ["#2563eb", "#db2777", "#059669", "#d97706", "#7c3aed", "#0891b2", "#dc2626", "#4f46e5", "#0d9488", "#ca8a04", "#9333ea", "#475569"];

/** [pôle, nom, statut, contrat, binôme, semaine du lundi au dimanche] */
const TEAM: [number, string, string, number | null, string | null, Plan[]][] = [
  [1, "Hajar", "Salarié(e)", null, null, [rest, full, full, rest, full, full, full]],
  [1, "Myriam", "Salarié(e)", null, null, [full, full, rest, full, full, full, rest]],
  [1, "Yasmine H", "Alternant(e)", null, null, [short, short, short, school, school, rest, extra]],
  [1, "Sarah", "Alternant(e)", null, null, [rest, school, short, short, short, short, rest]],
  [1, "Morjene", "Stagiaire", null, null, [rest, short, short, short, short, short, rest]],
  [1, "Yasmine 2", "Stagiaire", null, null, [short, short, short, short, short, rest, rest]],
  [1, "Nadia", "Stagiaire", null, null, [short, short, short, short, short, rest, rest]],
  [2, "Mehdi", "Salarié(e)", null, null, [rest, rest, afternoon, rest, afternoon, full, full]],
  [3, "Zia", "Salarié(e)", 39, "Livraison Zia + Amine", [rest, full, full, full, full, full, full]],
  [3, "Amine", "Salarié(e)", 25, "Livraison Zia + Amine", [rest, full, full, full, full, full, full]],
  [3, "Wassim", "Alternant(e)", null, null, [school, school, short, short, short, rest, rest]],
  [3, "Bassir", "Salarié(e)", null, null, [full, rest, full, full, full, full, full]],
];

export function seedDoc(today: string): PlanningDoc {
  let id = 1;
  const monday = startOfWeek(today);
  const year = today.slice(0, 4);
  const employees: Employee[] = [];
  const templates: Template[] = [];
  TEAM.forEach(([pole_id, name, role, contract_hours, duo, week], index) => {
    const employee: Employee = { id: id++, name, pole_id, role, contract_hours, color: COLORS[index % COLORS.length], duo, phone: "", notes: "", active: true, position: index + 1 };
    employees.push(employee);
    week.forEach((plan, weekday) => templates.push({ employee_id: employee.id, weekday, ...plan }));
  });

  const base = { end_date: "", recurrence: "none" as const, weekdays: [] as number[], nth: null, until: null, start_time: null, end_time: null, location: "", details: {} as EventDetails, notes: "" };
  const event = (input: Partial<PlanningEvent> & Pick<PlanningEvent, "category" | "title" | "start_date">): PlanningEvent => ({ ...base, ...input, id: id++, end_date: input.end_date || input.start_date });
  const arrival = (start_date: string, details: EventDetails): PlanningEvent => event({ category: "arrivage", title: arrivalTitle(details), start_date, details: { statut: "prevu", ...details } });
  // Les récurrences commencent une semaine avant aujourd'hui : la semaine en cours s'affiche remplie.
  const since = addDays(monday, -7);
  const events: PlanningEvent[] = [
    event({ category: "evenement", title: "Marché du Palais de Justice", start_date: since, recurrence: "weekly", weekdays: [6] }),
    event({ category: "evenement", title: "Foire d'Agen", start_date: since, recurrence: "monthly", weekdays: [0], nth: 2 }),
    event({ category: "evenement", title: "Festi Expo Lyon", start_date: `${year}-12-26`, end_date: `${year}-12-28`, location: "Lyon" }),
    event({ category: "collecte", title: "Poubelles + cartons", start_date: since, recurrence: "weekly", weekdays: [1] }),
    event({ category: "collecte", title: "Cartons", start_date: since, recurrence: "weekly", weekdays: [3] }),
    event({ category: "travaux", title: "Électricité", start_date: since, recurrence: "weekly", weekdays: [0, 1], start_time: "19:00", end_time: "22:00", details: { intervenant: "Robin (électricité)" } }),
    arrival(addDays(monday, 2), { transporteur: "Navrouz", vehicules: ["Semi-remorque"], fournisseurs: [{ nom: "Saltanat", produits: "canapés" }], depot: "Mirail 2" }),
    arrival(addDays(monday, 4), { transporteur: "Navrouz", vehicules: ["Semi-remorque"], fournisseurs: [{ nom: "Sibuz", produits: "" }], depot: "Portet" }),
    arrival(addDays(monday, 9), {
      transporteur: "Decoshop (nous-mêmes)",
      vehicules: ["Poids lourd", "Fiat (utilitaire)"],
      fournisseurs: [
        { nom: "GDM", produits: "tables, chaises" },
        { nom: "NOVA", produits: "lits, matelas, canapés" },
        { nom: "SAN MARTINO", produits: "canapés" },
        { nom: "Elif", produits: "canapés, matelas" },
        { nom: "Luxury", produits: "parfums" },
      ],
      depot: "Mirail 1",
    }),
  ];

  return {
    version: 1,
    poles: [
      { id: 1, name: "Bazar", color: "#db2777", position: 1 },
      { id: 2, name: "Showroom", color: "#2563eb", position: 2 },
      { id: 3, name: "Livraison / Manutention", color: "#059669", position: 3 },
    ],
    employees,
    templates,
    shifts: [],
    events,
    exceptions: [],
    staff: [],
    settings: structuredClone(DEFAULT_LISTS),
    journal: [],
    nextId: Math.max(id, 100),
  };
}
