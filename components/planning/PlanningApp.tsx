"use client";

import { CalendarDays, ChevronLeft, ChevronRight, Loader2, Plus, Printer, Truck, UserPlus } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/lib/client";
import { addDays, addMonths, endOfMonth, expandEvents, formatLong, formatMonth, formatShort, isISODate, isoWeekNumber, makeResolver, overlapsPeriod, startOfMonth, startOfWeek, todayISO, type PlanningState } from "@/lib/planning/logic";
import { buttonPrimary, buttonSecondary } from "../ui";
import { inputClass } from "../orders/bits";
import { EmployeeModal, EventModal, ShiftModal } from "./modals";
import { VIEWS, type Ctx, type EventTarget, type View } from "./shared";
import { AgendaView, DayView, MonthView, SettingsView, TeamView, WeekView } from "./views";

const POLL_MS = 10_000;

/** Période chargée : la grille du mois affiché, plus une semaine de chaque côté. */
const windowOf = (date: string) => ({ from: addDays(startOfWeek(startOfMonth(date)), -7), to: addDays(startOfWeek(endOfMonth(date)), 13) });

export default function PlanningApp() {
  const [today, setToday] = useState("");
  const [view, setViewState] = useState<View>("semaine");
  const [date, setDateState] = useState("");
  const [poleFilter, setPoleFilterState] = useState(0);
  const [state, setState] = useState<PlanningState | null>(null);
  const [failure, setFailure] = useState("");
  const [shiftModal, setShiftModal] = useState<{ employeeId: number; date: string } | null>(null);
  const [eventModal, setEventModal] = useState<EventTarget | null>(null);
  const [employeeModal, setEmployeeModal] = useState<{ id: number | null } | null>(null);

  // La vue, la date et le filtre sont retenus sur cet appareil.
  useEffect(() => {
    const now = todayISO();
    setToday(now);
    let saved: { view?: View; date?: string; pole?: number } = {};
    try {
      saved = JSON.parse(localStorage.getItem("planning-affichage") ?? "{}");
    } catch {
      // rien de retenu
    }
    if (saved.view && VIEWS.some(([key]) => key === saved.view)) setViewState(saved.view);
    setDateState(isISODate(saved.date) ? saved.date : now);
    if (Number.isInteger(saved.pole)) setPoleFilterState(saved.pole as number);
  }, []);
  const remember = (patch: { view?: View; date?: string; pole?: number }) => {
    try {
      localStorage.setItem("planning-affichage", JSON.stringify({ view, date, pole: poleFilter, ...patch }));
    } catch {
      // sans importance
    }
  };
  const setView = (next: View) => {
    setViewState(next);
    remember({ view: next });
  };
  const setDate = (next: string) => {
    setDateState(next);
    remember({ date: next });
  };
  const setPoleFilter = (next: number) => {
    setPoleFilterState(next);
    remember({ pole: next });
  };

  const period = useMemo(() => (date ? windowOf(date) : null), [date]);
  const versionRef = useRef(0);
  const loadedPeriod = useRef("");
  const modalOpen = Boolean(shiftModal || eventModal || employeeModal);
  const modalRef = useRef(false);
  modalRef.current = modalOpen;

  const load = useCallback(
    async (force: boolean) => {
      if (!period) return;
      const id = `${period.from}:${period.to}`;
      const since = !force && loadedPeriod.current === id && versionRef.current ? `&since=${versionRef.current}` : "";
      try {
        const response = await fetch(`/api/planning/state?from=${period.from}&to=${period.to}${since}`, { cache: "no-store" });
        const body = await response.json();
        if (!response.ok) throw new Error(body?.error ?? "Chargement impossible.");
        setFailure("");
        if (body.unchanged) return;
        versionRef.current = body.version;
        loadedPeriod.current = id;
        setState(body as PlanningState);
      } catch (error) {
        setFailure(error instanceof Error && error.message ? error.message : "Chargement impossible.");
      }
    },
    [period],
  );

  // Premier chargement, changement de période, puis vérification toutes les 10 secondes (en pause quand une fenêtre est ouverte).
  useEffect(() => {
    load(true);
    const timer = setInterval(() => {
      if (!modalRef.current && document.visibilityState === "visible") load(false);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  const run = useCallback(
    async (type: string, payload: unknown, success?: string) => {
      try {
        const response = await fetch("/api/planning/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, payload }) });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) {
          toast(body?.error ?? "Une erreur est survenue. Réessayez.", "error");
          return false;
        }
        await load(true);
        if (success) toast(success);
        return true;
      } catch {
        toast("Connexion impossible. Vérifiez internet et réessayez.", "error");
        return false;
      }
    },
    [load],
  );

  const resolve = useMemo(() => makeResolver(state ?? { templates: [], shifts: [], employees: [] }), [state]);
  const occurrences = useMemo(() => (state && period ? expandEvents(state.events, state.exceptions, period.from, period.to) : []), [state, period]);

  if (!state || !date || !period) {
    return (
      <div className="grid min-h-[40vh] place-items-center text-sm text-slate-500">
        {failure ? (
          <div className="text-center">
            <p className="font-medium text-rose-700">{failure}</p>
            <button type="button" className={`${buttonSecondary} mt-3`} onClick={() => load(true)}>
              Réessayer
            </button>
          </div>
        ) : (
          <span className="inline-flex items-center gap-2">
            <Loader2 size={16} className="animate-spin" /> Chargement du planning…
          </span>
        )}
      </div>
    );
  }

  const poles = poleFilter ? state.poles.filter((pole) => pole.id === poleFilter) : state.poles;
  // Un stagiaire n'apparaît que sur les périodes qui croisent ses dates de présence.
  const shown = view === "jour" ? { from: date, to: date } : view === "mois" ? { from: startOfMonth(date), to: endOfMonth(date) } : { from: startOfWeek(date), to: addDays(startOfWeek(date), 6) };
  const people = state.employees.filter((employee) => employee.active && (!poleFilter || employee.pole_id === poleFilter) && overlapsPeriod(employee, shown.from, shown.to));
  const ctx: Ctx = {
    state,
    resolve,
    occurrences,
    today,
    date,
    setDate,
    setView,
    poles,
    people,
    run,
    openShift: (employeeId, day) => setShiftModal({ employeeId, date: day }),
    openEvent: setEventModal,
    openEmployee: (id) => setEmployeeModal({ id }),
  };

  const step = (dir: number) => setDate(view === "jour" ? addDays(date, dir) : view === "mois" ? addMonths(date, dir) : addDays(date, 7 * dir));
  const monday = startOfWeek(date);
  const heading = view === "jour" ? formatLong(date) : view === "mois" ? formatMonth(date) : `Semaine ${isoWeekNumber(date)} · du ${formatShort(monday)} au ${formatShort(addDays(monday, 6))}`;

  return (
    <div data-planning>
      <div className="no-print mb-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => step(-1)} aria-label="Précédent" className={`${buttonSecondary} px-2.5`}>
            <ChevronLeft size={18} />
          </button>
          <button type="button" onClick={() => setDate(today)} className={buttonSecondary}>
            Aujourd&apos;hui
          </button>
          <button type="button" onClick={() => step(1)} aria-label="Suivant" className={`${buttonSecondary} px-2.5`}>
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="w-40">
          <input type="date" className={inputClass} aria-label="Aller à une date" value={date} onChange={(e) => isISODate(e.target.value) && setDate(e.target.value)} />
        </div>
        <div className="w-52">
          <select className={inputClass} aria-label="Filtrer par pôle" value={poleFilter} onChange={(e) => setPoleFilter(Number(e.target.value))}>
            <option value={0}>Tous les pôles</option>
            {state.poles.map((pole) => (
              <option key={pole.id} value={pole.id}>
                {pole.name}
              </option>
            ))}
          </select>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button type="button" data-plus-camion onClick={() => setEventModal({ category: "arrivage", date })} className={buttonPrimary}>
            <Truck size={16} /> Camion
          </button>
          <button type="button" onClick={() => setEventModal({ category: "evenement", date })} className={buttonSecondary}>
            <Plus size={16} /> Événement
          </button>
          <button type="button" onClick={() => setEmployeeModal({ id: null })} className={buttonSecondary}>
            <UserPlus size={16} /> Personne
          </button>
          <button type="button" onClick={() => window.print()} className={buttonSecondary}>
            <Printer size={16} /> Imprimer
          </button>
        </div>
      </div>

      <div className="no-print mb-4 flex flex-wrap items-center gap-1 border-b border-slate-200">
        {VIEWS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            data-vue={key}
            aria-pressed={view === key}
            onClick={() => setView(key)}
            className={`-mb-px border-b-2 px-3.5 py-2.5 text-sm font-medium transition ${view === key ? "border-black text-slate-900" : "border-transparent text-slate-500 hover:text-slate-900"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {view === "semaine" || view === "jour" || view === "mois" ? (
        <h2 data-titre-periode className="mb-3 flex items-center gap-2 text-lg font-semibold text-slate-900">
          <CalendarDays size={18} className="text-slate-400" /> {heading}
        </h2>
      ) : null}
      {failure ? <p className="no-print mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Mise à jour impossible pour l&apos;instant : {failure}</p> : null}

      {view === "semaine" ? <WeekView ctx={ctx} /> : null}
      {view === "jour" ? <DayView ctx={ctx} /> : null}
      {view === "mois" ? <MonthView ctx={ctx} /> : null}
      {view === "agenda" ? <AgendaView ctx={ctx} /> : null}
      {view === "equipe" ? <TeamView ctx={ctx} /> : null}
      {view === "reglages" ? <SettingsView ctx={ctx} /> : null}

      {shiftModal ? <ShiftModal ctx={ctx} employeeId={shiftModal.employeeId} date={shiftModal.date} onClose={() => setShiftModal(null)} /> : null}
      {eventModal ? <EventModal ctx={ctx} target={eventModal} onClose={() => setEventModal(null)} /> : null}
      {employeeModal ? <EmployeeModal ctx={ctx} employeeId={employeeModal.id} onClose={() => setEmployeeModal(null)} /> : null}
    </div>
  );
}
