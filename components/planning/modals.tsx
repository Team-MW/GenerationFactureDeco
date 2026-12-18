"use client";

import { Check, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { confirmDialog } from "../ConfirmDialog";
import { buttonPrimary, buttonSecondary } from "../ui";
import { inputClass } from "../orders/bits";
import {
  CATEGORIES,
  CATEGORY_LABEL,
  DAY_NAMES,
  DAY_SHORT,
  KINDS,
  KIND_LABEL,
  REST,
  STATUSES,
  STATUS_LABEL,
  TIMED_KINDS,
  addDays,
  arrivalTitle,
  formatDuration,
  formatLong,
  formatShort,
  isISODate,
  isInterim,
  isPresent,
  isSchoolWeek,
  periodsOf,
  planOf,
  supMinutes,
  TAGS,
  rangeDays,
  startOfWeek,
  timeToMinutes,
  weekday,
  workedMinutes,
  type Category,
  type EventDetails,
  type Kind,
  type Plan,
  type PlannedDay,
  type PlanningEvent,
  type Tag,
} from "@/lib/planning/logic";
import { Field, Modal, buttonDanger, chip, type Ctx, type EventTarget } from "./shared";

/** Durée affichée en direct : heures travaillées, ou durée de présence pour une formation. */
function liveDuration(plan: Plan): string {
  if (!plan.start || !plan.end) return "—";
  const span = timeToMinutes(plan.end) - timeToMinutes(plan.start);
  if (span <= 0) return "fin avant le début";
  return formatDuration(workedMinutes(plan) || Math.max(0, span - plan.pause));
}

const timed = (kind: Kind) => TIMED_KINDS.includes(kind);
/** Seuls les jours travaillés portent une étiquette comptable et des heures supplémentaires. */
const worked = (kind: Kind) => kind === "travail" || kind === "extra";
const TAG_CHOICES: [Tag | "", string][] = [["", "Aucune"], ...TAGS.map((tag): [Tag, string] => [tag, tag])];

/** Choix de l'étiquette comptable : D, B, ou aucune. */
function TagPicker({ label, value, onChange, choices = TAG_CHOICES }: { label: string; value: Tag | "" | null; onChange: (tag: Tag | "") => void; choices?: [Tag | "", string][] }) {
  return (
    <span className="inline-flex overflow-hidden rounded-lg border border-slate-200 text-sm font-semibold" role="group" aria-label={label}>
      {choices.map(([tag, text]) => (
        <button key={text} type="button" data-etiquette-choix={tag || "aucune"} aria-pressed={value === tag} onClick={() => onChange(tag)} className={`min-w-10 px-3 py-1.5 transition ${value === tag ? "bg-black text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}>
          {text}
        </button>
      ))}
    </span>
  );
}

/** Étiquette commune à tous les jours travaillés de la semaine type ; null s'ils diffèrent. */
function weekTag(week: Plan[]): Tag | "" | null {
  const days = week.filter((p) => worked(p.kind));
  const first = days[0]?.tag ?? "";
  return days.every((p) => (p.tag ?? "") === first) ? first : null;
}

/** « 1,5 » ou « 1h30 » → minutes. */
function parseHours(text: string): number {
  const clock = text.trim().match(/^(\d{1,2})\s*h\s*(\d{1,2})?$/i);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2] ?? 0);
  return Math.round((Number(text.replace(",", ".")) || 0) * 60);
}
const FULL_DAY: Plan = { kind: "travail", start: "10:00", end: "19:00", pause: 60, note: "" };
const SHORTCUTS: [string, Plan][] = [
  ["10h–19h", { kind: "travail", start: "10:00", end: "19:00", pause: 60, note: "" }],
  ["10h–18h", { kind: "travail", start: "10:00", end: "18:00", pause: 60, note: "" }],
  ["14h–19h", { kind: "travail", start: "14:00", end: "19:00", pause: 0, note: "" }],
  ["9h–13h", { kind: "travail", start: "09:00", end: "13:00", pause: 0, note: "" }],
  ["Repos", { ...REST }],
  ["École", { ...REST, kind: "ecole" }],
  ["Congé", { ...REST, kind: "conge" }],
  ["Maladie", { ...REST, kind: "maladie" }],
];

const ADJUST: [string, number][] = [
  ["− 1 h", -60],
  ["− 30 min", -30],
  ["+ 30 min", 30],
  ["+ 1 h", 60],
];
const clock = (total: number) => `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;

/** Avance ou recule l'heure de fin. Elle reste après le début (au moins 30 minutes) et avant minuit. */
function adjustEnd(plan: Plan, delta: number): Plan {
  if (!plan.start || !plan.end) return plan;
  const end = Math.min(23 * 60 + 30, Math.max(timeToMinutes(plan.start) + 30, timeToMinutes(plan.end) + delta));
  return { ...plan, end: clock(end) };
}

/** Petit menu de l'étiquette comptable, pour les lignes de la semaine type. */
function TagSelect({ label, value, onChange, disabled }: { label: string; value: Tag | ""; onChange: (tag: Tag | "") => void; disabled?: boolean }) {
  return (
    <select className={inputClass} aria-label={label} disabled={disabled} value={disabled ? "" : value} onChange={(e) => onChange(e.target.value as Tag | "")}>
      <option value="">—</option>
      {TAGS.map((tag) => (
        <option key={tag} value={tag}>
          {tag}
        </option>
      ))}
    </select>
  );
}

/** Champs d'une journée : type, début, fin, pause. Sert à la fenêtre de journée et à la semaine type. */
function PlanFields({ plan, onChange, label }: { plan: Plan; onChange: (plan: Plan) => void; label: string }) {
  const set = (patch: Partial<Plan>) => onChange({ ...plan, ...patch });
  const off = !timed(plan.kind);
  return (
    <>
      <select
        className={inputClass}
        aria-label={`${label} : type`}
        value={plan.kind}
        onChange={(e) => {
          const kind = e.target.value as Kind;
          onChange(timed(kind) ? { ...plan, kind, start: plan.start ?? "10:00", end: plan.end ?? "19:00", pause: plan.start ? plan.pause : 60 } : { ...plan, kind, start: null, end: null, pause: 0 });
        }}
      >
        {KINDS.map((kind) => (
          <option key={kind} value={kind}>
            {KIND_LABEL[kind]}
          </option>
        ))}
      </select>
      <input type="time" className={inputClass} aria-label={`${label} : début`} disabled={off} value={plan.start ?? ""} onChange={(e) => set({ start: e.target.value || null })} />
      <input type="time" className={inputClass} aria-label={`${label} : fin`} disabled={off} value={plan.end ?? ""} onChange={(e) => set({ end: e.target.value || null })} />
      <input className={inputClass} inputMode="numeric" aria-label={`${label} : pause en minutes`} disabled={off} value={off ? "" : String(plan.pause)} onChange={(e) => set({ pause: Math.min(600, Number(e.target.value.replace(/\D/g, "")) || 0) })} />
    </>
  );
}

/* ───────────────────────── Journée d'une personne ───────────────────────── */

export function ShiftModal({ ctx, employeeId, date, onClose }: { ctx: Ctx; employeeId: number; date: string; onClose: () => void }) {
  const person = ctx.state.employees.find((employee) => employee.id === employeeId);
  const current = ctx.resolve(employeeId, date);
  const [plan, setPlan] = useState<Plan>(current.outside ? { ...FULL_DAY } : planOf(current));
  const [supText, setSupText] = useState(current.sup ? String(current.sup / 60).replace(".", ",") : "");
  // Intérimaire à la journée : pas de semaine type, donc ni « Tous les lundis » ni retour à la semaine type.
  const byDay = Boolean(person?.days);
  const [also, setAlso] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  if (!person) return null;
  const monday = startOfWeek(date);
  const others = rangeDays(monday, addDays(monday, 6)).filter((day) => day !== date);
  const dayName = DAY_NAMES[weekday(date)].toLowerCase();
  const send = async (type: string, payload: unknown, success: string) => {
    setBusy(true);
    if (await ctx.run(type, payload, success)) onClose();
    else setBusy(false);
  };
  return (
    <Modal
      title={`${person.name}${person.job ? ` (${person.job})` : ""} · ${formatLong(date)}`}
      onClose={onClose}
      footer={
        <>
          {current.overridden ? (
            <button type="button" disabled={busy} className={`${buttonSecondary} mr-auto`} onClick={() => send("reset_shift", { employee_id: employeeId, date }, "Retour à la semaine type")}>
              <RotateCcw size={15} /> Revenir à la semaine type
            </button>
          ) : null}
          {byDay && !current.outside ? (
            <button type="button" disabled={busy} className={`${buttonSecondary} mr-auto`} onClick={() => send("set_shift", { employee_id: employeeId, dates: [date], plan: REST }, "Jour retiré du planning")}>
              <X size={15} /> Retirer ce jour
            </button>
          ) : null}
          {byDay ? null : <button type="button" disabled={busy} className={buttonSecondary} onClick={() => send("set_template", { employee_id: employeeId, weekday: weekday(date), plan, date }, `Tous les ${dayName}s de ${person.name} modifiés`)}>
            Tous les {dayName}s
          </button>}
          <button type="button" data-ce-jour disabled={busy} className={buttonPrimary} onClick={() => send("set_shift", { employee_id: employeeId, dates: [date, ...also], plan }, also.length ? `${also.length + 1} jours modifiés` : "Journée modifiée")}>
            <Check size={16} /> {also.length ? `Ces ${also.length + 1} jours` : "Ce jour"}
          </button>
        </>
      }
    >
      <div className="mb-4 flex flex-wrap gap-1.5">
        {SHORTCUTS.map(([label, shortcut]) => (
          <button key={label} type="button" onClick={() => setPlan(worked(shortcut.kind) ? { ...plan, ...shortcut, note: plan.note } : { ...shortcut, note: plan.note })} className={`${chip} border-slate-200 bg-white text-slate-800 hover:border-slate-500`}>
            {label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="col-span-2 grid grid-cols-2 gap-3 sm:col-span-4 sm:grid-cols-4">
          <PlanFields plan={plan} onChange={setPlan} label="Journée" />
        </div>
        {plan.start && plan.end ? (
          <div data-ajuster className="col-span-2 flex flex-wrap items-center gap-1.5 sm:col-span-4">
            <span className="mr-1 text-xs font-medium text-slate-700">Retirer ou ajouter des heures</span>
            {ADJUST.map(([label, delta]) => (
              <button key={label} type="button" onClick={() => setPlan(adjustEnd(plan, delta))} className={`${chip} border-slate-200 bg-white text-slate-800 hover:border-slate-500`}>
                {label}
              </button>
            ))}
            <button type="button" data-retirer-journee onClick={() => setPlan({ ...REST, note: plan.note })} className={`${chip} border-rose-200 bg-white text-rose-700 hover:border-rose-500`}>
              <X size={12} /> Retirer la journée
            </button>
          </div>
        ) : null}
        <p className="col-span-2 -mt-1 text-xs text-slate-500 sm:col-span-4">
          Type, début, fin, pause (minutes) · durée travaillée : <span data-duree className="font-semibold text-slate-900">{timed(plan.kind) ? liveDuration(plan) : "—"}</span>
          {supMinutes(plan) ? ` (dont ${formatDuration(supMinutes(plan))} sup)` : ""}
        </p>
        {worked(plan.kind) ? (
          <div data-comptabilite className="col-span-2 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:col-span-4 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-700">Étiquette de la journée</p>
              <TagPicker label="Étiquette de la journée" value={plan.tag ?? ""} onChange={(tag) => setPlan({ ...plan, tag })} />
            </div>
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-700">Heures supplémentaires</p>
              <div className="flex flex-wrap items-center gap-2">
                <div className="w-24">
                  <input
                    className={`${inputClass} text-center`}
                    inputMode="decimal"
                    aria-label="Heures supplémentaires"
                    placeholder="0 h"
                    value={supText}
                    onChange={(e) => {
                      setSupText(e.target.value);
                      setPlan({ ...plan, sup: Math.min(720, Math.max(0, parseHours(e.target.value))) });
                    }}
                  />
                </div>
                {plan.sup ? <TagPicker label="Étiquette des heures supplémentaires" value={plan.sup_tag || plan.tag || ""} onChange={(tag) => setPlan({ ...plan, sup_tag: tag })} choices={TAG_CHOICES.slice(1)} /> : <span className="text-xs text-slate-500">en heures : 2 ou 1,5</span>}
              </div>
            </div>
          </div>
        ) : null}
        <Field label="Note" className="col-span-2 sm:col-span-4">
          <input className={inputClass} aria-label="Note de la journée" maxLength={200} value={plan.note} onChange={(e) => setPlan({ ...plan, note: e.target.value })} />
        </Field>
      </div>
      <fieldset className="mt-4">
        <legend className="mb-1.5 text-xs font-medium text-slate-700">Appliquer aussi à</legend>
        <div className="flex flex-wrap gap-1.5">
          {others.map((day) => {
            const on = also.includes(day);
            return (
              <label key={day} className={`${chip} cursor-pointer ${on ? "border-black bg-black text-white" : "border-slate-200 bg-white text-slate-700"}`}>
                <input type="checkbox" className="sr-only" checked={on} onChange={() => setAlso(on ? also.filter((d) => d !== day) : [...also, day])} />
                {DAY_SHORT[weekday(day)]} {formatShort(day)}
              </label>
            );
          })}
        </div>
      </fieldset>
      {current.overridden ? <p className="mt-3 text-xs text-amber-800">Cette journée est une modification ponctuelle : elle diffère de la semaine type.</p> : null}
    </Modal>
  );
}

/* ───────────────────────── Événement ou camion ───────────────────────── */

interface EventForm {
  category: Category;
  title: string;
  start_date: string;
  end_date: string;
  start_time: string;
  end_time: string;
  location: string;
  notes: string;
  recurrence: PlanningEvent["recurrence"];
  weekdays: number[];
  nth: number;
  until: string;
  details: EventDetails;
}

const NTH: [number, string][] = [
  [1, "1er"],
  [2, "2e"],
  [3, "3e"],
  [4, "4e"],
  [5, "5e"],
  [-1, "dernier"],
];

export function EventModal({ ctx, target, onClose }: { ctx: Ctx; target: EventTarget; onClose: () => void }) {
  const occurrence = "occurrence" in target ? target.occurrence : null;
  const existing = occurrence?.event ?? ("event" in target ? target.event : null);
  const startDate = existing?.start_date ?? ("date" in target ? target.date : ctx.date);
  const [form, setForm] = useState<EventForm>(() => ({
    category: existing?.category ?? ("category" in target ? target.category : "evenement"),
    title: existing?.title ?? "",
    start_date: startDate,
    end_date: existing?.end_date ?? startDate,
    start_time: existing?.start_time ?? "",
    end_time: existing?.end_time ?? "",
    location: existing?.location ?? "",
    notes: existing?.notes ?? "",
    recurrence: existing?.recurrence ?? "none",
    weekdays: existing?.weekdays.length ? existing.weekdays : [weekday(startDate)],
    nth: existing?.nth ?? 1,
    until: existing?.until ?? "",
    details: { statut: "prevu", vehicules: [], fournisseurs: [], ...structuredClone(existing?.details ?? {}) },
  }));
  // Le titre d'un camion se fabrique tout seul tant que personne ne l'a écrit à la main.
  const [autoTitle, setAutoTitle] = useState(() => !existing || (existing.category === "arrivage" && existing.title === arrivalTitle(existing.details)));
  const assigned = useMemo(() => (occurrence ? ctx.state.staff.filter((line) => line.event_id === occurrence.event.id && line.date === occurrence.origDate).map((line) => line.employee_id) : []), [ctx.state.staff, occurrence]);
  const [staff, setStaff] = useState<number[]>(assigned);
  const [busy, setBusy] = useState(false);

  const set = (patch: Partial<EventForm>) => setForm((current) => ({ ...current, ...patch }));
  const setDetails = (patch: Partial<EventDetails>) => setForm((current) => ({ ...current, details: { ...current.details, ...patch } }));
  const lists = ctx.state.settings;
  const isArrival = form.category === "arrivage";
  const title = isArrival && autoTitle ? arrivalTitle(form.details) : form.title;
  const suppliers = form.details.fournisseurs ?? [];
  const vehicles = form.details.vehicules ?? [];
  const skipped = existing ? ctx.state.exceptions.filter((exception) => exception.event_id === existing.id && exception.action === "skip") : [];

  // Personnes à affecter : celles qui sont présentes ce jour-là d'abord.
  const candidates = useMemo(() => {
    if (!occurrence) return [];
    const active = ctx.state.employees.filter((employee) => employee.active || assigned.includes(employee.id));
    const here = (id: number) => isPresent(ctx.resolve(id, occurrence.date));
    return [...active].sort((a, b) => Number(here(b.id)) - Number(here(a.id)) || a.position - b.position).map((employee) => ({ employee, present: here(employee.id) }));
  }, [ctx, occurrence, assigned]);

  const save = async () => {
    setBusy(true);
    const event = { id: existing?.id, category: form.category, title, start_date: form.start_date, end_date: form.end_date || form.start_date, start_time: form.start_time || null, end_time: form.end_time || null, location: form.location, notes: form.notes, recurrence: form.recurrence, weekdays: form.weekdays, nth: form.nth, until: form.until || null, details: form.details };
    const staffChanged = occurrence && (staff.length !== assigned.length || staff.some((id) => !assigned.includes(id)));
    let ok = await ctx.run("save_event", { event }, staffChanged ? undefined : existing ? "Agenda modifié" : `${CATEGORY_LABEL[form.category]} ajouté`);
    // Un événement ponctuel emporte ses affectations avec lui s'il change de date.
    if (ok && staffChanged && occurrence) ok = await ctx.run("set_event_staff", { event_id: occurrence.event.id, orig_date: form.recurrence === "none" ? form.start_date : occurrence.origDate, employee_ids: staff }, "Agenda et équipe enregistrés");
    if (ok) onClose();
    else setBusy(false);
  };
  const act = async (type: string, payload: unknown, success: string) => {
    setBusy(true);
    if (await ctx.run(type, payload, success)) onClose();
    else setBusy(false);
  };
  const options = (values: string[], current?: string) => [...new Set([...(current && !values.includes(current) ? [current] : []), ...values])];

  return (
    <Modal
      wide
      title={existing ? `${CATEGORY_LABEL[form.category]} · ${title || "sans titre"}` : `Nouveau : ${CATEGORY_LABEL[form.category].toLowerCase()}`}
      onClose={onClose}
      footer={
        <>
          {existing ? (
            <button
              type="button"
              disabled={busy}
              className={`${buttonDanger} mr-auto`}
              onClick={async () => {
                if (await confirmDialog({ title: `Supprimer « ${existing.title} » ?`, message: existing.recurrence === "none" ? undefined : "Toutes ses dates seront supprimées, pas seulement celle-ci.", confirmLabel: "Supprimer", tone: "danger" })) act("delete_event", { event_id: existing.id }, "Supprimé");
              }}
            >
              <Trash2 size={15} /> Supprimer
            </button>
          ) : null}
          <button type="button" className={buttonSecondary} onClick={onClose}>
            Annuler
          </button>
          <button type="button" data-enregistrer-evenement disabled={busy} className={buttonPrimary} onClick={save}>
            <Check size={16} /> Enregistrer
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Catégorie" className="col-span-2 sm:col-span-1">
          <select className={inputClass} aria-label="Catégorie" value={form.category} onChange={(e) => set({ category: e.target.value as Category })}>
            {CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {CATEGORY_LABEL[category]}
              </option>
            ))}
          </select>
        </Field>
        <Field label={isArrival && autoTitle ? "Titre (fabriqué tout seul, modifiable)" : "Titre"} className="col-span-2 sm:col-span-3">
          <input className={inputClass} aria-label="Titre" maxLength={120} value={title} onChange={(e) => (setAutoTitle(false), set({ title: e.target.value }))} />
        </Field>

        {isArrival ? (
          <>
            <Field label="Transporteur" className="col-span-2">
              <select className={inputClass} aria-label="Transporteur" value={form.details.transporteur ?? ""} onChange={(e) => setDetails({ transporteur: e.target.value })}>
                <option value="">À préciser</option>
                {options(lists.transporteurs, form.details.transporteur).map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </Field>
            <Field label="Dépôt">
              <select className={inputClass} aria-label="Dépôt" value={form.details.depot ?? ""} onChange={(e) => setDetails({ depot: e.target.value })}>
                <option value="">À préciser</option>
                {options(lists.depots, form.details.depot).map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </Field>
            <Field label="Statut">
              <select className={inputClass} aria-label="Statut" value={form.details.statut ?? "prevu"} onChange={(e) => setDetails({ statut: e.target.value as EventDetails["statut"] })}>
                {STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {STATUS_LABEL[status]}
                  </option>
                ))}
              </select>
            </Field>
            <fieldset className="col-span-2 sm:col-span-4">
              <legend className="mb-1.5 text-xs font-medium text-slate-700">Véhicules</legend>
              <div className="flex flex-wrap gap-1.5">
                {[...new Set([...lists.vehicules, ...vehicles])].map((value) => {
                  const on = vehicles.includes(value);
                  return (
                    <label key={value} className={`${chip} cursor-pointer ${on ? "border-black bg-black text-white" : "border-slate-200 bg-white text-slate-700"}`}>
                      <input type="checkbox" className="sr-only" checked={on} onChange={() => setDetails({ vehicules: on ? vehicles.filter((v) => v !== value) : [...vehicles, value] })} />
                      {value}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div className="col-span-2 sm:col-span-4">
              <p className="mb-1.5 text-xs font-medium text-slate-700">Fournisseurs et produits</p>
              <div className="space-y-2">
                {suppliers.map((line, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <div className="w-44 shrink-0">
                      <input className={inputClass} aria-label={`Fournisseur ${index + 1}`} placeholder="Fournisseur" value={line.nom} onChange={(e) => setDetails({ fournisseurs: suppliers.map((l, i) => (i === index ? { ...l, nom: e.target.value } : l)) })} />
                    </div>
                    <input className={inputClass} aria-label={`Produits du fournisseur ${index + 1}`} placeholder="Produits : canapés, lits…" value={line.produits} onChange={(e) => setDetails({ fournisseurs: suppliers.map((l, i) => (i === index ? { ...l, produits: e.target.value } : l)) })} />
                    <button type="button" aria-label={`Retirer le fournisseur ${index + 1}`} onClick={() => setDetails({ fournisseurs: suppliers.filter((_, i) => i !== index) })} className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-rose-700">
                      <X size={16} />
                    </button>
                  </div>
                ))}
                <button type="button" data-plus-fournisseur className={buttonSecondary} onClick={() => setDetails({ fournisseurs: [...suppliers, { nom: "", produits: "" }] })}>
                  <Plus size={15} /> Ajouter un fournisseur
                </button>
              </div>
            </div>
          </>
        ) : null}
        {form.category === "travaux" ? (
          <Field label="Intervenant" className="col-span-2 sm:col-span-4">
            <select className={inputClass} aria-label="Intervenant" value={form.details.intervenant ?? ""} onChange={(e) => setDetails({ intervenant: e.target.value })}>
              <option value="">À préciser</option>
              {options(lists.intervenants, form.details.intervenant).map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </Field>
        ) : null}

        <Field label={form.recurrence === "none" ? "Du" : "À partir du"}>
          <input type="date" className={inputClass} aria-label="Date de début" value={form.start_date} onChange={(e) => set({ start_date: e.target.value, end_date: form.end_date < e.target.value || form.end_date === form.start_date ? e.target.value : form.end_date })} />
        </Field>
        <Field label={form.recurrence === "none" ? "Au" : "Fin du premier"}>
          <input type="date" className={inputClass} aria-label="Date de fin" min={form.start_date} value={form.end_date} onChange={(e) => set({ end_date: e.target.value })} />
        </Field>
        <Field label="Heure de début">
          <input type="time" className={inputClass} aria-label="Heure de début" value={form.start_time} onChange={(e) => set({ start_time: e.target.value })} />
        </Field>
        <Field label="Heure de fin">
          <input type="time" className={inputClass} aria-label="Heure de fin" value={form.end_time} onChange={(e) => set({ end_time: e.target.value })} />
        </Field>
        <Field label="Lieu" className="col-span-2">
          <input className={inputClass} aria-label="Lieu" list="planning-lieux" maxLength={120} value={form.location} onChange={(e) => set({ location: e.target.value })} />
          <datalist id="planning-lieux">
            {lists.lieux.map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
        </Field>
        <Field label="Notes" className="col-span-2">
          <input className={inputClass} aria-label="Notes" maxLength={1000} value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
        </Field>

        <Field label="Répétition" className="col-span-2">
          <select className={inputClass} aria-label="Répétition" value={form.recurrence} onChange={(e) => set({ recurrence: e.target.value as EventForm["recurrence"], weekdays: e.target.value === "monthly" ? form.weekdays.slice(0, 1) : form.weekdays })}>
            <option value="none">Aucune</option>
            <option value="weekly">Chaque semaine</option>
            <option value="monthly">Chaque mois</option>
          </select>
        </Field>
        {form.recurrence !== "none" ? (
          <Field label="Jusqu'au (facultatif)" className="col-span-2">
            <input type="date" className={inputClass} aria-label="Fin de la répétition" value={form.until} onChange={(e) => set({ until: e.target.value })} />
          </Field>
        ) : null}
        {form.recurrence === "weekly" ? (
          <fieldset className="col-span-2 sm:col-span-4">
            <legend className="mb-1.5 text-xs font-medium text-slate-700">Jours</legend>
            <div className="flex flex-wrap gap-1.5">
              {DAY_NAMES.map((name, day) => {
                const on = form.weekdays.includes(day);
                return (
                  <label key={name} className={`${chip} cursor-pointer ${on ? "border-black bg-black text-white" : "border-slate-200 bg-white text-slate-700"}`}>
                    <input type="checkbox" className="sr-only" aria-label={name} checked={on} onChange={() => set({ weekdays: on ? form.weekdays.filter((d) => d !== day) : [...form.weekdays, day] })} />
                    {name}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ) : null}
        {form.recurrence === "monthly" ? (
          <>
            <Field label="Le" className="col-span-1">
              <select className={inputClass} aria-label="Rang dans le mois" value={form.nth} onChange={(e) => set({ nth: Number(e.target.value) })}>
                {NTH.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Jour" className="col-span-1">
              <select className={inputClass} aria-label="Jour du mois" value={form.weekdays[0] ?? 0} onChange={(e) => set({ weekdays: [Number(e.target.value)] })}>
                {DAY_NAMES.map((name, day) => (
                  <option key={name} value={day}>
                    {name.toLowerCase()}
                  </option>
                ))}
              </select>
            </Field>
            <p className="col-span-2 self-end pb-2.5 text-sm text-slate-500">de chaque mois</p>
          </>
        ) : null}
      </div>

      {occurrence ? (
        <section data-occurrence className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-sm font-semibold text-slate-900">
            Pour le {formatLong(occurrence.date).toLowerCase()}
            {occurrence.moved ? <span className="font-normal text-slate-500"> (prévu le {formatShort(occurrence.origDate)})</span> : null}
          </p>
          <p className="mb-2 mt-2 text-xs font-medium text-slate-700">Personnes affectées ce jour-là</p>
          <div className="flex flex-wrap gap-1.5">
            {candidates.map(({ employee, present }) => {
              const on = staff.includes(employee.id);
              return (
                <label key={employee.id} className={`${chip} cursor-pointer ${on ? "border-emerald-700 bg-emerald-600 text-white" : present ? "border-slate-300 bg-white text-slate-800" : "border-slate-200 bg-white text-slate-400"}`} title={present ? "Présent(e) ce jour-là" : "Pas prévu(e) ce jour-là"}>
                  <input type="checkbox" className="sr-only" aria-label={`Affecter ${employee.name}`} checked={on} onChange={() => setStaff(on ? staff.filter((id) => id !== employee.id) : [...staff, employee.id])} />
                  {employee.name}
                </label>
              );
            })}
          </div>
          {occurrence.recurring ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" data-annuler-date disabled={busy} className={buttonSecondary} onClick={() => act("skip_occurrence", { event_id: occurrence.event.id, orig_date: occurrence.origDate }, `Annulé pour le ${formatShort(occurrence.date)} seulement`)}>
                Annuler uniquement cette date
              </button>
              {occurrence.moved ? (
                <button type="button" disabled={busy} className={buttonSecondary} onClick={() => act("move_occurrence", { event_id: occurrence.event.id, orig_date: occurrence.origDate, to_date: occurrence.origDate }, `Remis au ${formatShort(occurrence.origDate)}`)}>
                  <RotateCcw size={15} /> Remettre au {formatShort(occurrence.origDate)}
                </button>
              ) : null}
            </div>
          ) : null}
        </section>
      ) : null}
      {skipped.length ? (
        <section data-dates-annulees className="mt-4">
          <p className="mb-1.5 text-xs font-medium text-slate-700">Dates annulées</p>
          <div className="flex flex-wrap gap-1.5">
            {skipped.map((exception) => (
              <button key={exception.orig_date} type="button" disabled={busy} className={`${chip} border-slate-200 bg-white text-slate-700 hover:border-slate-500`} onClick={() => act("restore_occurrence", { event_id: exception.event_id, orig_date: exception.orig_date }, `Date du ${formatShort(exception.orig_date)} rétablie`)}>
                <RotateCcw size={12} /> Rétablir le {formatShort(exception.orig_date)}
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </Modal>
  );
}

/* ───────────────────────── Personne ───────────────────────── */

const ROLES = ["Salarié(e)", "Alternant(e)", "Stagiaire", "Intérimaire", "Extra", "Responsable"];
// Ce que vient faire un intérimaire : proposé à la place du pôle.
const JOBS = ["Travaux", "Livraison", "Montage", "Manutention", "Vente", "Ménage"];
const OTHER = "__autre__";

/** Menu déroulant avec « Autre… », qui laisse écrire une valeur libre. */
function ChoiceField({ label, placeholder, choices, value, fallback, onChange }: { label: string; placeholder: string; choices: string[]; value: string; fallback: string; onChange: (value: string) => void }) {
  const [typing, setTyping] = useState(false);
  if (typing)
    return (
      <span className="flex gap-2">
        <input className={inputClass} aria-label={label} placeholder={placeholder} maxLength={40} autoFocus value={value} onChange={(e) => onChange(e.target.value)} />
        <button
          type="button"
          className={`${buttonSecondary} shrink-0 px-3`}
          onClick={() => {
            setTyping(false);
            if (!choices.includes(value)) onChange(fallback);
          }}
        >
          Liste
        </button>
      </span>
    );
  return (
    <select
      className={inputClass}
      aria-label={label}
      value={value}
      onChange={(e) => {
        const other = e.target.value === OTHER;
        setTyping(other);
        onChange(other ? "" : e.target.value);
      }}
    >
      {value ? null : <option value="">Choisir…</option>}
      {choices.map((choice) => (
        <option key={choice} value={choice}>
          {choice}
        </option>
      ))}
      <option value={OTHER}>Autre…</option>
    </select>
  );
}

export function EmployeeModal({ ctx, employeeId, onClose }: { ctx: Ctx; employeeId: number | null; onClose: () => void }) {
  const { state } = ctx;
  const person = employeeId == null ? null : (state.employees.find((employee) => employee.id === employeeId) ?? null);
  const [form, setForm] = useState(() => ({
    name: person?.name ?? "",
    pole_id: person?.pole_id ?? [...ctx.poles, ...state.poles].find((pole) => !isInterim(pole.name))?.id ?? 0,
    role: person?.role ?? "Salarié(e)",
    job: person?.job ?? "",
    contract_hours: person?.contract_hours == null ? "" : String(person.contract_hours).replace(".", ","),
    duo: person?.duo ?? "",
    phone: person?.phone ?? "",
    color: person?.color ?? "#2563eb",
    notes: person?.notes ?? "",
  }));
  const [periods, setPeriods] = useState<{ start: string; end: string }[]>(() => {
    const list = person ? periodsOf(person).map((period) => ({ start: period.start ?? "", end: period.end ?? "" })) : [];
    return list.length ? list : [{ start: "", end: "" }];
  });
  const setPeriod = (index: number, patch: Partial<{ start: string; end: string }>) => setPeriods((current) => current.map((period, i) => (i === index ? { ...period, ...patch } : period)));
  const [rhythm, setRhythm] = useState(() => ({ on: Boolean(person?.rhythm), anchor: person?.rhythm?.anchor ?? startOfWeek(ctx.today), school_weeks: person?.rhythm?.school_weeks ?? 1, work_weeks: person?.rhythm?.work_weeks ?? 3 }));
  // Statuts proposés : la liste habituelle, plus ceux déjà écrits à la main pour quelqu'un de l'équipe.
  const roles = [...new Set([...ROLES, ...state.employees.map((employee) => employee.role.trim()).filter(Boolean), ...(person?.role ? [person.role] : [])])];
  const jobs = [...new Set([...JOBS, ...state.employees.map((employee) => employee.job?.trim() ?? "").filter(Boolean)])];
  // Les intérimaires ont leur section à part : elle ne se choisit pas comme pôle pour les autres.
  const poles = state.poles.filter((pole) => !isInterim(pole.name));
  const changeRole = (role: string) => setForm((current) => ({ ...current, role, pole_id: isInterim(role) || poles.some((pole) => pole.id === current.pole_id) ? current.pole_id : (poles[0]?.id ?? 0) }));
  const trainee = /stag/i.test(form.role);
  const alternating = /altern|apprenti/i.test(form.role) || rhythm.on;
  // Les prochaines semaines d'école, pour vérifier le rythme d'un coup d'œil.
  const schoolWeeks = rhythm.on && isISODate(rhythm.anchor) ? Array.from({ length: 26 }, (_, i) => addDays(startOfWeek(ctx.today), 7 * i)).filter((monday) => isSchoolWeek(rhythm, monday)).slice(0, 5) : [];
  const [week, setWeek] = useState<Plan[]>(() =>
    DAY_NAMES.map((_, day) => {
      const template = person ? state.templates.find((t) => t.employee_id === person.id && t.weekday === day) : null;
      return template ? planOf(template) : day < 5 && !person ? { kind: "travail", start: "10:00", end: "19:00", pause: 60, note: "" } : { ...REST };
    }),
  );
  // Intérimaire : programmé par défaut à la journée. Celui qui a déjà une semaine type la garde tant qu'on ne change pas.
  const interim = isInterim(form.role);
  const [onlyDays, setOnlyDays] = useState(person ? Boolean(person.days) || !isInterim(person.role) : true);
  const byDay = interim && onlyDays;
  const [days, setDays] = useState<PlannedDay[]>(() => person?.days ?? []);
  const setDay = (index: number, patch: Partial<PlannedDay>) => setDays((current) => current.map((day, i) => (i === index ? { ...day, ...patch } : day)));
  // Jour suivant, avec les mêmes heures que le dernier : trois clics suffisent pour trois jours de suite.
  const addDay = () =>
    setDays((current) => {
      const last = current.reduce<PlannedDay | null>((max, day) => (!max || day.date > max.date ? day : max), null);
      return [...current, last && isISODate(last.date) ? { ...last, date: last.date < ctx.today ? ctx.today : addDays(last.date, 1), note: "" } : { ...FULL_DAY, date: ctx.today }];
    });
  const pastDays = days.filter((day) => day.date && day.date < ctx.today && person?.days?.some((known) => known.date === day.date)).length;
  const [showPast, setShowPast] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: e.target.value }));
  const duos = [...new Set(state.employees.map((employee) => employee.duo).filter((duo): duo is string => Boolean(duo)))];
  const total = week.reduce((sum, plan) => sum + workedMinutes(plan), 0);
  const contract = Number(form.contract_hours.replace(",", ".")) || 0;
  const act = async (type: string, payload: unknown, success: string) => {
    setBusy(true);
    if (await ctx.run(type, payload, success)) onClose();
    else setBusy(false);
  };
  return (
    <Modal
      wide
      title={person ? `Fiche de ${person.name}` : "Nouvelle personne"}
      onClose={onClose}
      footer={
        <>
          {person ? (
            <span className="mr-auto flex flex-wrap gap-2">
              <button type="button" disabled={busy} className={buttonSecondary} onClick={() => act("set_employee_active", { employee_id: person.id, active: !person.active }, person.active ? `${person.name} archivé(e)` : `${person.name} réactivé(e)`)}>
                {person.active ? "Archiver" : "Réactiver"}
              </button>
              <button
                type="button"
                disabled={busy}
                className={buttonDanger}
                onClick={async () => {
                  if (await confirmDialog({ title: `Supprimer ${person.name} pour de bon ?`, message: "Tout son historique de planning sera effacé. Pour quelqu'un qui est parti, il vaut mieux « Archiver » : la personne disparaît du planning mais son historique est gardé.", confirmLabel: "Supprimer définitivement", tone: "danger" })) act("delete_employee", { employee_id: person.id }, `${person.name} supprimé(e)`);
                }}
              >
                <Trash2 size={15} /> Supprimer
              </button>
            </span>
          ) : null}
          <button type="button" className={buttonSecondary} onClick={onClose}>
            Annuler
          </button>
          <button type="button" data-enregistrer-personne disabled={busy} className={buttonPrimary} onClick={() => act("save_employee", { employee: { id: person?.id, ...form, periods: periods.filter((period) => period.start || period.end).map((period) => ({ start: period.start || null, end: period.end || null })), rhythm: rhythm.on ? { anchor: rhythm.anchor, school_weeks: rhythm.school_weeks, work_weeks: rhythm.work_weeks } : null, days: byDay ? days : null, contract_hours: form.contract_hours.trim() ? Number(form.contract_hours.replace(",", ".")) : null }, week }, person ? "Fiche enregistrée" : `${form.name.trim() || "Personne"} ajouté(e)`)}>
            <Check size={16} /> Enregistrer
          </button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Field label="Nom" className="col-span-2">
          <input className={inputClass} aria-label="Nom" maxLength={60} autoFocus={!person} value={form.name} onChange={set("name")} />
        </Field>
        {interim ? (
          <Field label="Rôle">
            <ChoiceField key="job" label="Rôle" placeholder="Écrire le rôle" choices={jobs} value={form.job} fallback={person?.job ?? ""} onChange={(job) => setForm((current) => ({ ...current, job }))} />
          </Field>
        ) : (
        <Field label="Pôle">
          <select className={inputClass} aria-label="Pôle" value={form.pole_id} onChange={(e) => setForm({ ...form, pole_id: Number(e.target.value) })}>
            {poles.map((pole) => (
              <option key={pole.id} value={pole.id}>
                {pole.name}
              </option>
            ))}
          </select>
        </Field>
        )}
        <Field label="Statut">
          <ChoiceField label="Statut" placeholder="Écrire le statut" choices={roles} value={form.role} fallback={person?.role || ROLES[0]} onChange={changeRole} />
        </Field>
        <Field label="Contrat (heures / semaine)">
          <input className={inputClass} inputMode="decimal" aria-label="Heures de contrat par semaine" placeholder="Facultatif" value={form.contract_hours} onChange={set("contract_hours")} />
        </Field>
        <Field label="Binôme">
          <input className={inputClass} aria-label="Binôme" list="planning-binomes" placeholder="Même nom = même binôme" value={form.duo} onChange={set("duo")} />
          <datalist id="planning-binomes">
            {duos.map((duo) => (
              <option key={duo} value={duo} />
            ))}
          </datalist>
        </Field>
        <Field label="Téléphone">
          <input className={inputClass} type="tel" aria-label="Téléphone" value={form.phone} onChange={set("phone")} />
        </Field>
        <Field label="Couleur">
          <input type="color" aria-label="Couleur" value={form.color} onChange={set("color")} className="h-10 w-full rounded-lg border border-slate-200" />
        </Field>
        <Field label="Notes" className="col-span-2 sm:col-span-4">
          <input className={inputClass} aria-label="Notes" maxLength={500} value={form.notes} onChange={set("notes")} />
        </Field>
      </div>

      {interim ? (
        <div data-interim className="mt-4 rounded-xl border border-violet-200 bg-violet-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-900">Jours de l&apos;intérimaire</p>
            <span className="inline-flex overflow-hidden rounded-lg border border-slate-200 text-xs font-medium" role="group" aria-label="Programmation de l'intérimaire">
              {(
                [
                  [true, "Quelques jours"],
                  [false, "Toutes les semaines"],
                ] as const
              ).map(([value, label]) => (
                <button key={label} type="button" aria-pressed={onlyDays === value} onClick={() => setOnlyDays(value)} className={`px-3 py-1.5 transition ${onlyDays === value ? "bg-black text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}>
                  {label}
                </button>
              ))}
            </span>
          </div>
          {byDay ? (
            <>
              <p className="mt-1 text-xs text-slate-600">Cette personne n&apos;est au planning que les jours ci-dessous. Rien ne se répète.</p>
              {person && !person.days ? <p className="mt-1 text-xs font-medium text-amber-800">Sa semaine type sera remplacée par ces jours, y compris pour les semaines passées.</p> : null}
              {pastDays ? (
                <button type="button" className="mt-2 text-xs font-medium text-slate-700 underline underline-offset-2" onClick={() => setShowPast(!showPast)}>
                  {showPast ? "Cacher" : "Voir"} {pastDays > 1 ? `les ${pastDays} jours passés` : "le jour passé"}
                </button>
              ) : null}
              <div className="mt-2 space-y-2">
                {days.map((day, index) =>
                  !showPast && day.date && day.date < ctx.today && person?.days?.some((known) => known.date === day.date) ? null : (
                    <div key={index} data-jour-interim className="flex flex-wrap items-end gap-2">
                      <Field label={isISODate(day.date) ? DAY_NAMES[weekday(day.date)] : "Jour"} className="w-40">
                        <input type="date" className={inputClass} aria-label={`Date du jour ${index + 1}`} value={day.date} onChange={(e) => setDay(index, { date: e.target.value })} />
                      </Field>
                      <Field label="Début" className="w-28">
                        <input type="time" className={inputClass} aria-label={`Début du jour ${index + 1}`} disabled={!timed(day.kind)} value={day.start ?? ""} onChange={(e) => setDay(index, { start: e.target.value || null })} />
                      </Field>
                      <Field label="Fin" className="w-28">
                        <input type="time" className={inputClass} aria-label={`Fin du jour ${index + 1}`} disabled={!timed(day.kind)} value={day.end ?? ""} onChange={(e) => setDay(index, { end: e.target.value || null })} />
                      </Field>
                      <Field label="Pause (min)" className="w-24">
                        <input className={inputClass} inputMode="numeric" aria-label={`Pause du jour ${index + 1}`} disabled={!timed(day.kind)} value={String(day.pause)} onChange={(e) => setDay(index, { pause: Math.min(600, Number(e.target.value.replace(/\D/g, "")) || 0) })} />
                      </Field>
                      <Field label="Étiquette" className="w-20">
                        <TagSelect label={`Étiquette du jour ${index + 1}`} disabled={!worked(day.kind)} value={day.tag ?? ""} onChange={(tag) => setDay(index, { tag })} />
                      </Field>
                      <span className="w-16 pb-2.5 text-sm text-slate-800">{timed(day.kind) ? liveDuration(day) : KIND_LABEL[day.kind]}</span>
                      <button type="button" className={`${buttonSecondary} px-3`} aria-label={`Retirer le jour ${index + 1}`} onClick={() => setDays((current) => current.filter((_, i) => i !== index))}>
                        <X size={15} />
                      </button>
                    </div>
                  ),
                )}
              </div>
              <button type="button" data-ajouter-jour-interim className={`${buttonSecondary} mt-3`} onClick={addDay}>
                <Plus size={15} /> Ajouter un jour
              </button>
            </>
          ) : null}
        </div>
      ) : null}

      {byDay ? null : <div data-presence-dates className={`mt-4 rounded-xl border p-3 ${trainee ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-slate-50"}`}>
        <p className="text-sm font-semibold text-slate-900">{trainee ? "Dates du stage" : "Dates de présence (facultatif)"}</p>
        <p className="mb-2 text-xs text-slate-600">En dehors de ces dates, la personne n&apos;apparaît pas dans le planning ni dans les statistiques. Laissez vide pour quelqu&apos;un qui reste. Plusieurs périodes possibles (deux stages, une saison puis une autre…).</p>
        <div className="space-y-2">
          {periods.map((period, index) => (
            <div key={index} data-periode className="flex flex-wrap items-end gap-3">
              <Field label={trainee ? "Début du stage" : "Arrive le"} className="w-44">
                <input type="date" className={inputClass} aria-label={`Date de début, période ${index + 1}`} value={period.start} max={period.end || undefined} onChange={(e) => setPeriod(index, { start: e.target.value })} />
              </Field>
              <Field label={trainee ? "Fin du stage" : "Part le"} className="w-44">
                <input type="date" className={inputClass} aria-label={`Date de fin, période ${index + 1}`} value={period.end} min={period.start || undefined} onChange={(e) => setPeriod(index, { end: e.target.value })} />
              </Field>
              {periods.length > 1 || period.start || period.end ? (
                <button type="button" className={buttonSecondary} aria-label={`Retirer la période ${index + 1}`} onClick={() => setPeriods((current) => (current.length > 1 ? current.filter((_, i) => i !== index) : [{ start: "", end: "" }]))}>
                  <X size={15} /> Retirer
                </button>
              ) : null}
            </div>
          ))}
        </div>
        <button type="button" data-ajouter-periode className={`${buttonSecondary} mt-3`} onClick={() => setPeriods((current) => [...current, { start: "", end: "" }])}>
          <Plus size={15} /> Ajouter une période
        </button>
      </div>}

      {alternating && !byDay ? (
        <div data-alternance className="mt-3 rounded-xl border border-sky-200 bg-sky-50 p-3">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-900">
            <input type="checkbox" className="h-4 w-4" checked={rhythm.on} onChange={(e) => setRhythm({ ...rhythm, on: e.target.checked })} />
            Alternance : des semaines entières à l&apos;école
          </label>
          <p className="mt-1 text-xs text-slate-600">
            Les semaines d&apos;école, les jours du lundi au vendredi passent tout seuls en « École » (le week-end garde la semaine type). Si l&apos;école tombe les mêmes jours chaque semaine, pas besoin de cocher : mettez « École » sur ces jours dans la semaine type ci-dessous.
          </p>
          {rhythm.on ? (
            <>
              <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Field label="Semaines d'école à la suite">
                  <input type="number" min={1} max={26} className={inputClass} aria-label="Semaines d'école à la suite" value={rhythm.school_weeks} onChange={(e) => setRhythm({ ...rhythm, school_weeks: Math.max(1, Math.min(26, Math.round(Number(e.target.value)) || 1)) })} />
                </Field>
                <Field label="Puis semaines au magasin">
                  <input type="number" min={1} max={26} className={inputClass} aria-label="Semaines au magasin à la suite" value={rhythm.work_weeks} onChange={(e) => setRhythm({ ...rhythm, work_weeks: Math.max(1, Math.min(26, Math.round(Number(e.target.value)) || 1)) })} />
                </Field>
                <Field label="Une semaine d'école commence le" className="col-span-2">
                  <input type="date" className={inputClass} aria-label="Lundi d'une semaine d'école" value={rhythm.anchor} onChange={(e) => setRhythm({ ...rhythm, anchor: isISODate(e.target.value) ? startOfWeek(e.target.value) : e.target.value })} />
                </Field>
              </div>
              {schoolWeeks.length ? (
                <p data-prochaines-ecole className="mt-2 text-xs text-slate-700">
                  Prochaines semaines d&apos;école : {schoolWeeks.map((monday) => `du ${formatShort(monday)} au ${formatShort(addDays(monday, 4))}`).join(" · ")}
                </p>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}

      {byDay ? null : <div data-semaine-type className="mt-5">
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <p className="text-sm font-semibold text-slate-900">Semaine type</p>
          <p className="text-sm text-slate-600">
            Total : <span className="font-semibold text-slate-900">{formatDuration(total)}</span>
            {contract ? ` / contrat ${formatDuration(contract * 60)}` : ""}
          </p>
        </div>
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
          Étiquette de tous les jours travaillés :
          <TagPicker label="Étiquette de toute la semaine type" value={weekTag(week)} onChange={(tag) => setWeek(week.map((p) => (worked(p.kind) ? { ...p, tag } : p)))} />
        </div>
        <div className="grid grid-cols-[84px_repeat(4,minmax(0,1fr))_64px_56px] items-center gap-x-2 gap-y-1.5 text-xs text-slate-500">
          <span />
          <span>Type</span>
          <span>Début</span>
          <span>Fin</span>
          <span>Pause (min)</span>
          <span>Étiquette</span>
          <span className="text-right">Durée</span>
          {week.map((plan, day) => (
            <div key={day} className="contents">
              <span className="text-sm font-medium text-slate-800">{DAY_NAMES[day]}</span>
              <PlanFields plan={plan} label={DAY_NAMES[day]} onChange={(next) => setWeek(week.map((p, i) => (i === day ? next : p)))} />
              <TagSelect label={`${DAY_NAMES[day]} : étiquette`} disabled={!worked(plan.kind)} value={plan.tag ?? ""} onChange={(tag) => setWeek(week.map((p, i) => (i === day ? { ...p, tag } : p)))} />
              <span className="text-right text-sm text-slate-800">{timed(plan.kind) ? liveDuration(plan) : "—"}</span>
            </div>
          ))}
        </div>
      </div>}
    </Modal>
  );
}
