"use client";

import { AlertTriangle, Archive, ArrowDown, ArrowUp, Pencil, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState, type DragEvent } from "react";
import { confirmDialog } from "../ConfirmDialog";
import { Card, CardHeader, buttonSecondary } from "../ui";
import { inputClass } from "../orders/bits";
import {
  CATEGORIES,
  CATEGORY_LABEL,
  DAY_NAMES,
  DAY_SHORT,
  KINDS,
  KIND_LABEL,
  LIST_KEYS,
  LIST_LABEL,
  STATUS_LABEL,
  addDays,
  daysBetween,
  describeRecurrence,
  describeRhythm,
  duoAlerts,
  endOfMonth,
  expandEvents,
  formatDuration,
  formatLong,
  formatShort,
  formatTime,
  isPresent,
  occurrencesOn,
  periodsOf,
  rangeDays,
  startOfMonth,
  startOfWeek,
  planOf,
  statusLabel,
  supMinutes,
  taggedMinutes,
  timeToMinutes,
  weekAlerts,
  weekday,
  workedMinutes,
  type Category,
  type Employee,
  type JournalLine,
  type ListKey,
  type Occurrence,
  type Plan,
} from "@/lib/planning/logic";
import { CATEGORY_STYLE, KIND_STYLE, MIME_OCC, MIME_SHIFT, type Ctx } from "./shared";

const barePlan = planOf;

/** Pastille de l'étiquette comptable : D en noir, B en clair. */
export const tagBadge = (tag: string) => `inline-block rounded px-1 text-[10px] font-bold leading-4 align-[1px] ${tag === "D" ? "bg-slate-900 text-white" : "border border-slate-900 bg-white text-slate-900"}`;
const occLabel = (occ: Occurrence) => `${occ.event.start_time ? `${formatTime(occ.event.start_time)} ` : ""}${occ.event.title}`;

/* ───────────────────────── Agenda : étiquette d'une occurrence, déplaçable ───────────────────────── */

function OccChip({ ctx, occ, day }: { ctx: Ctx; occ: Occurrence; day: string }) {
  const cancelled = occ.event.details.statut === "annule";
  return (
    <button
      type="button"
      draggable
      data-occ={occ.key}
      onDragStart={(e) => {
        e.dataTransfer.setData(MIME_OCC, JSON.stringify({ event_id: occ.event.id, orig_date: occ.origDate, date: occ.date, day }));
        e.dataTransfer.effectAllowed = "move";
      }}
      onClick={() => ctx.openEvent({ occurrence: occ })}
      title={`${CATEGORY_LABEL[occ.event.category]} · ${occ.event.title}${occ.moved ? ` · déplacé (prévu le ${formatShort(occ.origDate)})` : ""}`}
      className={`block w-full cursor-grab truncate rounded-md px-1.5 py-1 text-left text-[11px] font-medium leading-tight active:cursor-grabbing ${CATEGORY_STYLE[occ.event.category]} ${cancelled ? "line-through opacity-60" : ""}`}
    >
      {occLabel(occ)}
      {occ.moved ? " ↷" : ""}
    </button>
  );
}

const acceptOcc = (e: DragEvent) => {
  if (e.dataTransfer.types.includes(MIME_OCC)) e.preventDefault();
};

/** Dépôt d'une occurrence sur un jour. On peut l'avoir saisie par n'importe lequel de ses jours : la durée est gardée. */
function dropOcc(ctx: Ctx, e: DragEvent, target: string) {
  const raw = e.dataTransfer.getData(MIME_OCC);
  if (!raw) return;
  e.preventDefault();
  const data = JSON.parse(raw) as { event_id: number; orig_date: string; date: string; day: string };
  const to = addDays(target, -daysBetween(data.date, data.day));
  if (to !== data.date) ctx.run("move_occurrence", { event_id: data.event_id, orig_date: data.orig_date, to_date: to }, `Déplacé au ${formatShort(to)}`);
}

/** Personnes affectées, jour par jour : « personne:date » → occurrences. */
function useAssignments(ctx: Ctx) {
  return useMemo(() => {
    const map = new Map<string, Occurrence[]>();
    const byKey = new Map(ctx.occurrences.map((occ) => [occ.key, occ]));
    for (const line of ctx.state.staff) {
      const occ = byKey.get(`${line.event_id}:${line.date}`);
      if (!occ) continue;
      for (const day of rangeDays(occ.date, occ.endDate)) {
        const key = `${line.employee_id}:${day}`;
        map.set(key, [...(map.get(key) ?? []), occ]);
      }
    }
    return map;
  }, [ctx.occurrences, ctx.state.staff]);
}

/* ───────────────────────── Semaine ───────────────────────── */

const ADD_MENU: [Category, string][] = [
  ["arrivage", "Camion"],
  ["evenement", "Événement"],
  ["collecte", "Collecte"],
  ["travaux", "Travaux"],
];

export function WeekView({ ctx }: { ctx: Ctx }) {
  const { state, resolve, occurrences, today, poles, people, run } = ctx;
  const monday = startOfWeek(ctx.date);
  const days = rangeDays(monday, addDays(monday, 6));
  const assignments = useAssignments(ctx);
  const [menuDay, setMenuDay] = useState("");
  const [over, setOver] = useState("");

  const swap = (e: DragEvent, employeeId: number, date: string) => {
    const raw = e.dataTransfer.getData(MIME_SHIFT);
    setOver("");
    if (!raw) return;
    e.preventDefault();
    const from = JSON.parse(raw) as { employee_id: number; date: string };
    if (from.employee_id === employeeId && from.date === date) return;
    run(
      "swap_shifts",
      { a_employee: from.employee_id, a_date: from.date, a_plan: barePlan(resolve(from.employee_id, from.date)), b_employee: employeeId, b_date: date, b_plan: barePlan(resolve(employeeId, date)) },
      "Journées échangées",
    );
  };

  const dayHead = (day: string) => `${DAY_SHORT[weekday(day)]} ${formatShort(day)}`;
  const todayClass = (day: string) => (day === today ? "bg-amber-50/70" : "");

  return (
    <div>
      <Card className="overflow-x-auto">
        <table data-semaine className="w-full min-w-[1120px] table-fixed border-collapse text-sm">
          <colgroup>
            <col className="w-[190px]" />
            {days.map((day) => (
              <col key={day} />
            ))}
            <col className="w-[104px]" />
          </colgroup>
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
              <th scope="col" className="px-3 py-2 text-left font-medium">
                Équipe
              </th>
              {days.map((day) => (
                <th key={day} scope="col" className={`px-2 py-2 text-left font-semibold ${day === today ? "bg-amber-100 text-slate-900" : ""}`}>
                  <button type="button" onClick={() => (ctx.setDate(day), ctx.setView("jour"))} className="hover:underline" title="Voir cette journée">
                    {dayHead(day)}
                  </button>
                </th>
              ))}
              <th scope="col" className="px-2 py-2 text-right font-medium">
                Total
              </th>
            </tr>
            <tr data-bandeau-agenda className="border-b border-slate-200 align-top">
              <th scope="row" className="px-3 py-2 text-left text-xs font-medium text-slate-500">
                Agenda
              </th>
              {days.map((day) => (
                <td key={day} data-agenda-jour={day} onDragOver={acceptOcc} onDrop={(e) => dropOcc(ctx, e, day)} className={`relative px-1.5 py-1.5 ${todayClass(day)}`}>
                  <div className="flex min-h-9 flex-col gap-1">
                    {occurrencesOn(occurrences, day).map((occ) => (
                      <OccChip key={occ.key} ctx={ctx} occ={occ} day={day} />
                    ))}
                    <button type="button" aria-label={`Ajouter à l'agenda du ${formatShort(day)}`} onClick={() => setMenuDay(menuDay === day ? "" : day)} className="no-print grid h-5 w-full place-items-center rounded text-slate-300 hover:bg-slate-100 hover:text-slate-700">
                      <Plus size={13} />
                    </button>
                  </div>
                  {menuDay === day ? (
                    <div className="no-print absolute left-1 top-full z-20 w-36 overflow-hidden rounded-lg border border-slate-200 bg-white text-left shadow-lg">
                      {ADD_MENU.map(([category, label]) => (
                        <button key={category} type="button" onClick={() => (setMenuDay(""), ctx.openEvent({ category, date: day }))} className="block w-full px-3 py-2 text-left text-sm text-slate-800 hover:bg-slate-50">
                          {label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </td>
              ))}
              <td />
            </tr>
          </thead>
          {poles.map((pole) => {
            const members = people.filter((person) => person.pole_id === pole.id);
            return (
              <tbody key={pole.id} data-pole={pole.name}>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th scope="rowgroup" className="px-3 py-1.5 text-left text-xs font-semibold uppercase tracking-wide text-slate-700">
                    <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: pole.color }} />
                    {pole.name}
                  </th>
                  {days.map((day) => (
                    <td key={day} className="px-2 py-1.5 text-xs text-slate-500">
                      {members.filter((person) => isPresent(resolve(person.id, day))).length} présent{members.filter((person) => isPresent(resolve(person.id, day))).length > 1 ? "s" : ""}
                    </td>
                  ))}
                  <td />
                </tr>
                {members.map((person) => {
                  const plans = days.map((day) => resolve(person.id, day));
                  const total = plans.reduce((sum, plan) => sum + workedMinutes(plan), 0);
                  const byTag = plans.reduce((sum, plan) => ((sum.D += taggedMinutes(plan).D), (sum.B += taggedMinutes(plan).B), sum), { D: 0, B: 0 });
                  const alerts = weekAlerts(person, plans);
                  const danger = alerts.some((alert) => alert.level === "danger");
                  return (
                    <tr key={person.id} data-personne={person.name} className="border-b border-slate-100 align-top">
                      <th scope="row" className="px-3 py-2 text-left font-normal">
                        <button type="button" onClick={() => ctx.openEmployee(person.id)} className="block text-left hover:underline">
                          <span className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ background: person.color }} />
                          <span className="font-semibold text-slate-900">{person.name}</span>
                        </button>
                        <span className="block text-[11px] text-slate-500">
                          {[statusLabel(person), person.contract_hours ? `${formatDuration(person.contract_hours * 60)} / sem.` : ""].filter(Boolean).join(" · ")}
                        </span>
                        {presenceLabel(person) ? <span className="block text-[11px] text-slate-500">{presenceLabel(person)}</span> : null}
                      </th>
                      {days.map((day, index) => {
                        const plan = plans[index];
                        const id = `${person.id}:${day}`;
                        const timed = Boolean(plan.start && plan.end);
                        if (plan.outside && person.days)
                          return (
                            <td key={day} className={`p-1 ${todayClass(day)}`}>
                              <button type="button" data-ajouter-jour={id} onClick={() => ctx.openShift(person.id, day)} aria-label={`Programmer ${person.name} le ${formatShort(day)}`} className="grid min-h-[58px] w-full place-items-center rounded-lg border border-dashed border-slate-200 text-slate-300 hover:border-slate-400 hover:text-slate-700">
                                <Plus size={15} />
                              </button>
                            </td>
                          );
                        if (plan.outside)
                          return (
                            <td key={day} className={`p-1 ${todayClass(day)}`}>
                              <span data-hors-dates className="grid min-h-[58px] place-items-center rounded-lg border border-dashed border-slate-200 text-[11px] text-slate-400" title={`${person.name} n'est pas dans l'équipe à cette date`}>
                                —
                              </span>
                            </td>
                          );
                        return (
                          <td key={day} className={`p-1 ${todayClass(day)}`}>
                            <button
                              type="button"
                              draggable
                              data-case={id}
                              data-ponctuel={plan.overridden || undefined}
                              onClick={() => ctx.openShift(person.id, day)}
                              onDragStart={(e) => {
                                e.dataTransfer.setData(MIME_SHIFT, JSON.stringify({ employee_id: person.id, date: day }));
                                e.dataTransfer.effectAllowed = "move";
                              }}
                              onDragOver={(e) => {
                                if (!e.dataTransfer.types.includes(MIME_SHIFT)) return;
                                e.preventDefault();
                                setOver(id);
                              }}
                              onDragLeave={() => setOver((current) => (current === id ? "" : current))}
                              onDrop={(e) => swap(e, person.id, day)}
                              className={`relative block min-h-[58px] w-full rounded-lg border px-2 py-1.5 text-left transition hover:border-slate-400 ${KIND_STYLE[plan.kind]} ${over === id ? "ring-2 ring-black" : ""}`}
                            >
                              {plan.overridden ? <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-amber-500" title="Modification ponctuelle (différente de la semaine type)" /> : null}
                              {timed ? (
                                <>
                                  <span className="block text-[13px] font-semibold leading-tight">
                                    {formatTime(plan.start)}–{formatTime(plan.end)}
                                    {plan.tag && isPresent(plan) ? <span data-etiquette={plan.tag} className={`ml-1 ${tagBadge(plan.tag)}`} style={{ printColorAdjust: "exact" }}>{plan.tag}</span> : null}
                                  </span>
                                  {supMinutes(plan) ? (
                                    <span data-sup className="block text-[11px] font-semibold leading-tight">
                                      + {formatDuration(supMinutes(plan))} sup {plan.sup_tag || plan.tag || ""}
                                    </span>
                                  ) : null}
                                  <span className="block text-[11px] leading-tight opacity-70">
                                    {plan.kind === "travail" ? "" : `${KIND_LABEL[plan.kind]} · `}
                                    {workedMinutes(plan) ? formatDuration(workedMinutes(plan)) : formatDuration(Math.max(0, timeToMinutes(plan.end as string) - timeToMinutes(plan.start as string) - plan.pause))}
                                    {plan.pause ? ` · pause ${plan.pause} min` : ""}
                                  </span>
                                </>
                              ) : (
                                <span className="block text-[13px] font-medium leading-tight">{KIND_LABEL[plan.kind]}</span>
                              )}
                              {plan.note ? <span className="mt-0.5 block truncate text-[11px] italic leading-tight opacity-80">{plan.note}</span> : null}
                              {(assignments.get(id) ?? []).map((occ) => (
                                <span key={occ.key} data-badge className="mt-1 block truncate rounded bg-emerald-600 px-1 py-0.5 text-[10px] font-semibold leading-tight text-white">
                                  ★ {occ.event.title}
                                </span>
                              ))}
                            </button>
                          </td>
                        );
                      })}
                      <td data-total className="px-2 py-2 text-right">
                        <span className="block text-sm font-semibold text-slate-900">{formatDuration(total)}</span>
                        {person.contract_hours ? <span className="block text-[11px] text-slate-500">/ {formatDuration(person.contract_hours * 60)}</span> : null}
                        {byTag.D || byTag.B ? (
                          <span data-total-etiquettes className="block whitespace-nowrap text-[11px] text-slate-600">
                            {[byTag.D ? `D ${formatDuration(byTag.D)}` : "", byTag.B ? `B ${formatDuration(byTag.B)}` : ""].filter(Boolean).join(" · ")}
                          </span>
                        ) : null}
                        {alerts.length ? (
                          <span data-alerte={danger ? "danger" : "warning"} title={alerts.map((alert) => alert.text).join("\n")} className={`mt-1 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${danger ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"}`}>
                            <AlertTriangle size={11} /> {alerts.length}
                          </span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            );
          })}
          <tfoot>
            <tr data-presents className="border-t border-slate-200 bg-slate-50 align-top">
              <th scope="row" className="px-3 py-2 text-left text-xs font-semibold text-slate-700">
                Présents
              </th>
              {days.map((day) => (
                <td key={day} className="px-2 py-2 text-xs">
                  <span className="text-sm font-semibold text-slate-900">{people.filter((person) => isPresent(resolve(person.id, day))).length}</span>
                  {duoAlerts(people, resolve, day).map((alert) => (
                    <span key={alert.duo} data-binome className="mt-1 block rounded bg-rose-50 px-1.5 py-1 text-[11px] leading-tight text-rose-800" title={alert.duo}>
                      Binôme séparé : {alert.present.join(", ")} sans {alert.absent.join(", ")}
                    </span>
                  ))}
                </td>
              ))}
              <td />
            </tr>
          </tfoot>
        </table>
      </Card>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-600">
        {KINDS.map((kind) => (
          <span key={kind} className={`rounded-md border px-2 py-1 ${KIND_STYLE[kind]}`}>
            {KIND_LABEL[kind]}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> modification ponctuelle
        </span>
        <span className="no-print ml-auto flex flex-wrap gap-2">
          <button type="button" className={buttonSecondary} onClick={() => run("copy_week", { from: addDays(monday, -7), to: monday }, "Semaine précédente copiée")} title="Reprend les modifications ponctuelles de la semaine précédente">
            Copier la semaine précédente
          </button>
          <button
            type="button"
            className={buttonSecondary}
            onClick={async () => {
              if (await confirmDialog({ title: "Revenir à la semaine type ?", message: "Toutes les modifications ponctuelles de cette semaine seront retirées.", confirmLabel: "Revenir à la semaine type", tone: "danger" })) run("reset_range", { from: monday, to: addDays(monday, 6) }, "Semaine remise à la semaine type");
            }}
          >
            <RotateCcw size={15} /> Semaine type
          </button>
        </span>
      </div>
      <p className="no-print mt-2 text-xs text-slate-500">Cliquez sur une case pour la modifier. Glissez une case sur une autre pour échanger deux journées, ou une étiquette de l&apos;agenda vers un autre jour pour la déplacer.</p>
    </div>
  );
}

/* ───────────────────────── Jour ───────────────────────── */

const DAY_START = 7 * 60;
const DAY_END = 23 * 60;

function ArrivalLine({ occ }: { occ: Occurrence }) {
  const d = occ.event.details;
  return (
    <div className="text-xs text-slate-600">
      {[d.transporteur, (d.vehicules ?? []).join(" + "), d.depot ? `dépôt ${d.depot}` : ""].filter(Boolean).join(" · ")}
      {(d.fournisseurs ?? []).length ? (
        <ul className="mt-1 space-y-0.5">
          {(d.fournisseurs ?? []).map((line, index) => (
            <li key={index}>
              <span className="font-medium text-slate-800">{line.nom}</span>
              {line.produits ? ` : ${line.produits}` : ""}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const STATUS_STYLE = { prevu: "bg-slate-100 text-slate-700", recu: "bg-emerald-100 text-emerald-800", retard: "bg-amber-100 text-amber-800", annule: "bg-rose-100 text-rose-800" };

export function DayView({ ctx }: { ctx: Ctx }) {
  const { state, resolve, occurrences, date, people } = ctx;
  const present = people.filter((person) => isPresent(resolve(person.id, date))).sort((a, b) => (resolve(a.id, date).start ?? "").localeCompare(resolve(b.id, date).start ?? ""));
  const absent = people.filter((person) => !isPresent(resolve(person.id, date)));
  const todays = occurrencesOn(occurrences, date);
  const hours = Array.from({ length: (DAY_END - DAY_START) / 60 + 1 }, (_, index) => 7 + index);
  const staffOf = (occ: Occurrence) => state.staff.filter((line) => line.event_id === occ.event.id && line.date === occ.origDate).map((line) => state.employees.find((e) => e.id === line.employee_id)?.name).filter(Boolean);
  const trucks = todays.filter((occ) => occ.event.category === "arrivage");
  const others = todays.filter((occ) => occ.event.category !== "arrivage");

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <Card className="overflow-x-auto">
        <CardHeader title="Présences" hint={`${present.length} personne${present.length > 1 ? "s" : ""} présente${present.length > 1 ? "s" : ""}`} />
        <div data-frise className="min-w-[760px] px-4 pb-4">
          <div className="relative ml-36 h-6 border-b border-slate-200 text-[11px] text-slate-500">
            {hours.map((hour) => (
              <span key={hour} className="absolute -translate-x-1/2" style={{ left: `${((hour * 60 - DAY_START) / (DAY_END - DAY_START)) * 100}%` }}>
                {hour}h
              </span>
            ))}
          </div>
          {present.length === 0 ? <p className="py-8 text-center text-sm text-slate-500">Personne n&apos;est prévu ce jour-là.</p> : null}
          {present.map((person) => {
            const plan = resolve(person.id, date);
            const start = Math.max(DAY_START, timeToMinutes(plan.start as string));
            const end = Math.min(DAY_END, timeToMinutes(plan.end as string));
            return (
              <div key={person.id} data-barre={person.name} className="flex items-center border-b border-slate-100 py-1.5" style={{ breakInside: "avoid" }}>
                <button type="button" onClick={() => ctx.openShift(person.id, date)} className="w-36 shrink-0 truncate pr-2 text-left text-sm font-medium text-slate-900 hover:underline">
                  {person.name}
                  {person.job ? <span className="font-normal text-slate-500"> · {person.job}</span> : null}
                </button>
                <div className="relative h-8 flex-1 rounded bg-slate-50">
                  <div className="absolute inset-y-0 flex items-center overflow-hidden rounded px-2 text-xs font-semibold text-white" style={{ left: `${((start - DAY_START) / (DAY_END - DAY_START)) * 100}%`, width: `${(Math.max(0, end - start) / (DAY_END - DAY_START)) * 100}%`, background: person.color, printColorAdjust: "exact" }}>
                    <span className="truncate">
                      {formatTime(plan.start)}–{formatTime(plan.end)} · {formatDuration(workedMinutes(plan))}
                      {plan.tag ? ` · ${plan.tag}` : ""}
                      {supMinutes(plan) ? ` · + ${formatDuration(supMinutes(plan))} sup ${plan.sup_tag || plan.tag || ""}` : ""}
                      {plan.note ? ` · ${plan.note}` : ""}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      <div data-fiche-jour>
      <Card>
        <CardHeader title="Fiche du jour" hint={formatLong(date)} />
        <div className="space-y-4 px-4 pb-4 text-sm">
          <section>
            <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Camions</h3>
            {trucks.length === 0 ? <p className="text-slate-500">Aucun camion prévu.</p> : null}
            {trucks.map((occ) => (
              <button key={occ.key} type="button" onClick={() => ctx.openEvent({ occurrence: occ })} className="mb-2 block w-full rounded-lg border border-slate-200 p-2.5 text-left hover:border-slate-400">
                <span className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-slate-900">{occLabel(occ)}</span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[occ.event.details.statut ?? "prevu"]}`}>{STATUS_LABEL[occ.event.details.statut ?? "prevu"]}</span>
                </span>
                <ArrivalLine occ={occ} />
              </button>
            ))}
          </section>
          <section>
            <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Événements, collectes et travaux</h3>
            {others.length === 0 ? <p className="text-slate-500">Rien de prévu.</p> : null}
            {others.map((occ) => (
              <button key={occ.key} type="button" onClick={() => ctx.openEvent({ occurrence: occ })} className="mb-2 block w-full rounded-lg border border-slate-200 p-2.5 text-left hover:border-slate-400">
                <span className="font-semibold text-slate-900">{occLabel(occ)}</span>
                <span className="block text-xs text-slate-600">
                  {[CATEGORY_LABEL[occ.event.category], occ.event.end_time ? `jusqu'à ${formatTime(occ.event.end_time)}` : "", occ.event.location, occ.event.details.intervenant].filter(Boolean).join(" · ")}
                </span>
                {staffOf(occ).length ? <span className="mt-1 block text-xs font-medium text-emerald-800">Équipe : {staffOf(occ).join(", ")}</span> : null}
              </button>
            ))}
          </section>
          <section>
            <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Absents</h3>
            {absent.length === 0 ? <p className="text-slate-500">Tout le monde est là.</p> : null}
            <ul className="space-y-1">
              {absent.map((person) => (
                <li key={person.id} className="flex justify-between gap-2">
                  <span className="text-slate-900">{person.name}</span>
                  <span className="text-slate-500">{KIND_LABEL[resolve(person.id, date).kind]}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </Card>
      </div>
    </div>
  );
}

/* ───────────────────────── Mois ───────────────────────── */

export function MonthView({ ctx }: { ctx: Ctx }) {
  const { resolve, occurrences, date, today, people } = ctx;
  const first = startOfWeek(startOfMonth(date));
  const days = rangeDays(first, addDays(startOfWeek(endOfMonth(date)), 6));
  const month = date.slice(0, 7);
  return (
    <Card className="overflow-x-auto">
      <div data-mois className="grid min-w-[900px] grid-cols-7">
        {DAY_NAMES.map((name) => (
          <div key={name} className="border-b border-slate-200 bg-slate-50 px-2 py-2 text-xs font-semibold text-slate-600">
            {name}
          </div>
        ))}
        {days.map((day) => {
          const present = people.filter((person) => isPresent(resolve(person.id, day))).length;
          return (
            <div key={day} data-jour={day} onDragOver={acceptOcc} onDrop={(e) => dropOcc(ctx, e, day)} className={`min-h-[112px] border-b border-r border-slate-100 p-1.5 ${day.startsWith(month) ? "" : "bg-slate-50/70 text-slate-400"} ${day === today ? "bg-amber-50" : ""}`} style={{ breakInside: "avoid" }}>
              <div className="mb-1 flex items-center justify-between">
                <button type="button" onClick={() => (ctx.setDate(day), ctx.setView("jour"))} className={`grid h-6 min-w-6 place-items-center rounded-full px-1 text-xs font-semibold hover:bg-slate-200 ${day === today ? "bg-black text-white hover:bg-black" : ""}`}>
                  {Number(day.slice(8))}
                </button>
                <span className="text-[11px] text-slate-500" title="Personnes présentes">
                  {present} présent{present > 1 ? "s" : ""}
                </span>
              </div>
              <div className="flex flex-col gap-1">
                {occurrencesOn(occurrences, day).map((occ) => (
                  <OccChip key={occ.key} ctx={ctx} occ={occ} day={day} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/* ───────────────────────── Agenda & camions ───────────────────────── */

export function AgendaView({ ctx }: { ctx: Ctx }) {
  const { state, today } = ctx;
  const arrivals = useMemo(() => expandEvents(state.events.filter((event) => event.category === "arrivage"), state.exceptions, addDays(today, -7), addDays(today, 60)), [state.events, state.exceptions, today]);
  return (
    <div className="space-y-4">
      <Card className="overflow-x-auto">
        <CardHeader title="Camions" hint="Des 7 derniers jours aux 60 prochains" />
        {arrivals.length === 0 ? <p className="px-4 pb-5 text-sm text-slate-500">Aucun camion prévu. Utilisez le bouton « Camion » en haut pour en ajouter un.</p> : null}
        {arrivals.length ? (
          <table data-camions className="w-full min-w-[900px] border-collapse text-sm">
            <thead>
              <tr className="border-y border-slate-200 bg-slate-50 text-left text-xs text-slate-600">
                {["Date", "Transporteur", "Véhicules", "Dépôt", "Fournisseurs et produits", "Statut"].map((label) => (
                  <th key={label} scope="col" className="px-3 py-2 font-medium">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {arrivals.map((occ) => {
                const d = occ.event.details;
                return (
                  <tr key={occ.key} onClick={() => ctx.openEvent({ occurrence: occ })} className={`cursor-pointer border-b border-slate-100 align-top hover:bg-slate-50 ${occ.date < today ? "text-slate-500" : ""}`}>
                    <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-slate-900">
                      {DAY_SHORT[weekday(occ.date)]} {formatShort(occ.date)}
                      {occ.event.start_time ? <span className="block text-xs font-normal text-slate-500">{formatTime(occ.event.start_time)}</span> : null}
                    </td>
                    <td className="px-3 py-2.5">{d.transporteur || "—"}</td>
                    <td className="px-3 py-2.5">{(d.vehicules ?? []).join(" + ") || "—"}</td>
                    <td className="px-3 py-2.5">{d.depot || "—"}</td>
                    <td className="px-3 py-2.5">
                      {(d.fournisseurs ?? []).length === 0 ? "—" : null}
                      {(d.fournisseurs ?? []).map((line, index) => (
                        <span key={index} className="block">
                          <span className="font-medium text-slate-900">{line.nom}</span>
                          {line.produits ? ` : ${line.produits}` : ""}
                        </span>
                      ))}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLE[d.statut ?? "prevu"]}`}>{STATUS_LABEL[d.statut ?? "prevu"]}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : null}
      </Card>
      {CATEGORIES.filter((category) => category !== "arrivage").map((category) => {
        const events = state.events.filter((event) => event.category === category).sort((a, b) => a.title.localeCompare(b.title, "fr"));
        if (events.length === 0 && category === "autre") return null;
        return (
          <Card key={category}>
            <CardHeader title={`${CATEGORY_LABEL[category]}${category === "travaux" ? "" : "s"}`}>
              <button type="button" className={`${buttonSecondary} no-print`} onClick={() => ctx.openEvent({ category, date: ctx.date })}>
                <Plus size={15} /> Ajouter
              </button>
            </CardHeader>
            {events.length === 0 ? <p className="px-4 pb-5 text-sm text-slate-500">Rien pour l&apos;instant.</p> : null}
            <ul className="divide-y divide-slate-100">
              {events.map((event) => (
                <li key={event.id}>
                  <button type="button" onClick={() => ctx.openEvent({ event })} className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2.5 text-left hover:bg-slate-50">
                    <span className="font-semibold text-slate-900">{event.title}</span>
                    <span className="text-sm text-slate-600">
                      {[describeRecurrence(event), event.start_time ? `${formatTime(event.start_time)}${event.end_time ? `–${formatTime(event.end_time)}` : ""}` : "", event.location, event.details.intervenant].filter(Boolean).join(" · ")}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}

/* ───────────────────────── Équipe ───────────────────────── */

const miniPlan = (plan: Plan | undefined) => (!plan ? "Repos" : plan.start && plan.end ? `${formatTime(plan.start)}–${formatTime(plan.end)}${plan.tag ? ` ${plan.tag}` : ""}` : KIND_LABEL[plan.kind]);

/** « du 5 janv. au 27 févr. », « à partir du… », « jusqu'au… », ou rien sans dates de présence. */
export function presenceLabel(person: Pick<Employee, "start_date" | "end_date" | "periods" | "days">): string {
  if (person.days) return "à la journée";
  return periodsOf(person)
    .map(({ start: from, end: to }) => (from && to ? `du ${formatShort(from)} au ${formatShort(to)}` : from ? `à partir du ${formatShort(from)}` : to ? `jusqu'au ${formatShort(to)}` : ""))
    .filter(Boolean)
    .join(", ");
}

export function TeamView({ ctx }: { ctx: Ctx }) {
  const { state, run } = ctx;
  const templates = useMemo(() => new Map(state.templates.map((template) => [`${template.employee_id}:${template.weekday}`, template])), [state.templates]);
  const [poleDraft, setPoleDraft] = useState<{ id: number | null; name: string; color: string } | null>(null);
  const archived = state.employees.filter((employee) => !employee.active);

  const row = (person: Employee) => {
    const week = DAY_SHORT.map((_, day) => templates.get(`${person.id}:${day}`));
    const upcoming = (person.days ?? []).filter((day) => day.date >= ctx.today);
    const total = (person.days ? upcoming : week).reduce((sum, plan) => sum + (plan ? workedMinutes(plan) : 0), 0);
    return (
      <tr key={person.id} data-fiche={person.name} className="border-b border-slate-100">
        <th scope="row" className="px-3 py-2 text-left font-normal">
          <span className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ background: person.color }} />
          <span className="font-semibold text-slate-900">{person.name}</span>
          <span className="block text-[11px] text-slate-500">{[statusLabel(person), person.duo ? `binôme : ${person.duo}` : "", person.phone].filter(Boolean).join(" · ")}</span>
          {presenceLabel(person) || person.rhythm ? <span data-presence className="block text-[11px] text-slate-500">{[presenceLabel(person), person.rhythm ? describeRhythm(person.rhythm) : ""].filter(Boolean).join(" · ")}</span> : null}
        </th>
        {person.days ? (
          <td colSpan={7} data-jours-programmes className="px-2 py-2 text-xs text-slate-700">
            {upcoming.length ? `Jours programmés : ${upcoming.slice(0, 6).map((day) => `${DAY_SHORT[weekday(day.date)].toLowerCase()} ${formatShort(day.date)} ${miniPlan(day)}`).join(" · ")}${upcoming.length > 6 ? ` · et ${upcoming.length - 6} de plus` : ""}` : "Aucun jour programmé à venir"}
          </td>
        ) : (
          week.map((plan, day) => (
            <td key={day} className="px-1 py-2">
              <span className={`block rounded border px-1.5 py-1 text-center text-[11px] ${KIND_STYLE[plan?.kind ?? "repos"]}`}>{miniPlan(plan)}</span>
            </td>
          ))
        )}
        <td className="whitespace-nowrap px-3 py-2 text-right text-sm">
          <span className="font-semibold text-slate-900">{formatDuration(total)}</span>
          {person.contract_hours && !person.days ? <span className="text-slate-500"> / {formatDuration(person.contract_hours * 60)}</span> : null}
        </td>
        <td className="no-print whitespace-nowrap px-2 py-2 text-right">
          {person.active ? (
            <>
              <IconButton label={`Monter ${person.name}`} onClick={() => run("move_employee", { employee_id: person.id, dir: -1 })} icon={<ArrowUp size={15} />} />
              <IconButton label={`Descendre ${person.name}`} onClick={() => run("move_employee", { employee_id: person.id, dir: 1 })} icon={<ArrowDown size={15} />} />
              <IconButton label={`Modifier ${person.name}`} onClick={() => ctx.openEmployee(person.id)} icon={<Pencil size={15} />} />
              <IconButton label={`Archiver ${person.name}`} onClick={() => run("set_employee_active", { employee_id: person.id, active: false }, `${person.name} archivé(e)`)} icon={<Archive size={15} />} />
            </>
          ) : (
            <button type="button" className={buttonSecondary} onClick={() => run("set_employee_active", { employee_id: person.id, active: true }, `${person.name} réactivé(e)`)}>
              Réactiver
            </button>
          )}
        </td>
      </tr>
    );
  };

  const head = (
    <thead>
      <tr className="border-y border-slate-200 bg-slate-50 text-xs text-slate-600">
        <th scope="col" className="w-[210px] px-3 py-2 text-left font-medium">
          Personne
        </th>
        {DAY_SHORT.map((name) => (
          <th key={name} scope="col" className="px-1 py-2 text-center font-medium">
            {name}
          </th>
        ))}
        <th scope="col" className="px-3 py-2 text-right font-medium">
          Semaine type
        </th>
        <th className="no-print w-[170px]" />
      </tr>
    </thead>
  );

  return (
    <div className="space-y-4">
      {ctx.poles.map((pole) => {
        const members = state.employees.filter((employee) => employee.active && employee.pole_id === pole.id);
        return (
          <Card key={pole.id} className="overflow-x-auto">
            <CardHeader title={pole.name} hint={`${members.length} personne${members.length > 1 ? "s" : ""}`}>
              <span className="no-print flex items-center gap-1">
                <IconButton label={`Monter le pôle ${pole.name}`} onClick={() => run("move_pole", { pole_id: pole.id, dir: -1 })} icon={<ArrowUp size={15} />} />
                <IconButton label={`Descendre le pôle ${pole.name}`} onClick={() => run("move_pole", { pole_id: pole.id, dir: 1 })} icon={<ArrowDown size={15} />} />
                <IconButton label={`Renommer le pôle ${pole.name}`} onClick={() => setPoleDraft({ id: pole.id, name: pole.name, color: pole.color })} icon={<Pencil size={15} />} />
                <IconButton
                  label={`Supprimer le pôle ${pole.name}`}
                  onClick={async () => {
                    if (await confirmDialog({ title: `Supprimer le pôle « ${pole.name} » ?`, confirmLabel: "Supprimer", tone: "danger" })) run("delete_pole", { pole_id: pole.id }, "Pôle supprimé");
                  }}
                  icon={<Trash2 size={15} />}
                />
              </span>
            </CardHeader>
            {members.length === 0 ? <p className="px-4 pb-5 text-sm text-slate-500">Personne dans ce pôle.</p> : null}
            {members.length ? (
              <table className="w-full min-w-[980px] border-collapse text-sm">
                {head}
                <tbody>{members.map(row)}</tbody>
              </table>
            ) : null}
          </Card>
        );
      })}

      <div className="no-print flex flex-wrap items-center gap-2">
        {poleDraft ? (
          <>
            <div className="w-56">
              <input className={inputClass} aria-label="Nom du pôle" placeholder="Nom du pôle" value={poleDraft.name} autoFocus onChange={(e) => setPoleDraft({ ...poleDraft, name: e.target.value })} />
            </div>
            <input type="color" aria-label="Couleur du pôle" value={poleDraft.color} onChange={(e) => setPoleDraft({ ...poleDraft, color: e.target.value })} className="h-10 w-12 rounded border border-slate-200" />
            <button
              type="button"
              className={buttonSecondary}
              onClick={async () => {
                if (await run("save_pole", { pole: poleDraft }, poleDraft.id ? "Pôle modifié" : "Pôle ajouté")) setPoleDraft(null);
              }}
            >
              Enregistrer le pôle
            </button>
            <button type="button" className={buttonSecondary} onClick={() => setPoleDraft(null)}>
              Annuler
            </button>
          </>
        ) : (
          <>
            <button type="button" className={buttonSecondary} onClick={() => ctx.openEmployee(null)}>
              <Plus size={15} /> Ajouter une personne
            </button>
            <button type="button" className={buttonSecondary} onClick={() => setPoleDraft({ id: null, name: "", color: "#475569" })}>
              <Plus size={15} /> Ajouter un pôle
            </button>
          </>
        )}
      </div>

      {archived.length ? (
        <Card className="overflow-x-auto">
          <CardHeader title="Personnes archivées" hint="Elles n'apparaissent plus dans le planning, mais leur historique est gardé" />
          <table className="w-full min-w-[980px] border-collapse text-sm">
            {head}
            <tbody>{archived.map(row)}</tbody>
          </table>
        </Card>
      ) : null}
    </div>
  );
}

function IconButton({ label, onClick, icon }: { label: string; onClick: () => void; icon: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="inline-grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900">
      {icon}
    </button>
  );
}

/* ───────────────────────── Réglages ───────────────────────── */

function TagList({ ctx, list }: { ctx: Ctx; list: ListKey }) {
  const values = ctx.state.settings[list];
  const [draft, setDraft] = useState("");
  const save = (next: string[]) => ctx.run("save_settings", { settings: { [list]: next } }, "Liste enregistrée");
  const add = () => {
    const value = draft.trim();
    if (!value) return;
    setDraft("");
    if (!values.includes(value)) save([...values, value]);
  };
  return (
    <div data-liste={list} className="border-b border-slate-100 px-4 py-3 last:border-0">
      <p className="mb-2 text-sm font-semibold text-slate-900">{LIST_LABEL[list]}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        {values.map((value) => (
          <span key={value} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-1 pl-3 pr-1 text-sm text-slate-800">
            {value}
            <button type="button" aria-label={`Retirer ${value}`} onClick={() => save(values.filter((v) => v !== value))} className="grid h-5 w-5 place-items-center rounded-full text-slate-500 hover:bg-slate-300 hover:text-slate-900">
              <X size={12} />
            </button>
          </span>
        ))}
        <div className="w-48">
          <input className={inputClass} aria-label={`Ajouter à ${LIST_LABEL[list]}`} placeholder="Ajouter, puis Entrée" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} onBlur={add} />
        </div>
      </div>
    </div>
  );
}

export function SettingsView({ ctx }: { ctx: Ctx }) {
  const [journal, setJournal] = useState<JournalLine[] | null>(null);
  const version = ctx.state.version;
  useEffect(() => {
    let alive = true;
    fetch("/api/planning/journal", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : []))
      .then((lines) => alive && setJournal(Array.isArray(lines) ? lines : []))
      .catch(() => alive && setJournal([]));
    return () => {
      alive = false;
    };
  }, [version]);
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader title="Listes de choix" hint="Proposées dans les fenêtres des camions, des travaux et des événements" />
        {LIST_KEYS.map((list) => (
          <TagList key={list} ctx={ctx} list={list} />
        ))}
      </Card>
      <Card>
        <CardHeader title="Historique" hint="Les 200 dernières modifications" />
        {journal === null ? <p className="px-4 pb-5 text-sm text-slate-500">Chargement…</p> : null}
        {journal?.length === 0 ? <p className="px-4 pb-5 text-sm text-slate-500">Aucune modification pour l&apos;instant.</p> : null}
        <ul data-journal className="max-h-[640px] divide-y divide-slate-100 overflow-y-auto">
          {(journal ?? []).map((line) => (
            <li key={line.id} className="px-4 py-2 text-sm">
              <span className="font-medium text-slate-900">{line.action}</span>
              <span className="text-slate-600"> · {line.summary}</span>
              <span className="block text-[11px] text-slate-400">{line.at.slice(0, 16).split(" ").map((part, index) => (index === 0 ? part.split("-").reverse().join("/") : part)).join(" à ")}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
