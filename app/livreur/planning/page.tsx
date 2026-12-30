import { CalendarDays, Check, ChevronLeft, ChevronRight, Printer, Truck, Wrench } from "lucide-react";
import Link from "next/link";
import AutoRefresh from "@/components/AutoRefresh";
import PrintButton from "@/components/orders/PrintButton";
import SectionShell from "@/components/orders/SectionShell";
import { Card, PageHeader, buttonSecondary } from "@/components/ui";
import { MONTHS } from "@/lib/format";
import { SLOT_LABEL, addDays, hourLabel, isPickup, parisToday } from "@/lib/orders/logic";
import { loadDb } from "@/lib/orders/store";
import type { Order } from "@/lib/orders/types";
import { KIND_LABEL, TIMED_KINDS, makeResolver, type Employee, type Pole, type ResolvedPlan } from "@/lib/planning/logic";
import { planningState } from "@/lib/planning/store";
import { getSav } from "@/lib/sav/store";
import { inTour, type SavTicket } from "@/lib/sav/types";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Planning des livraisons" };

/**
 * Vue d'ensemble pour les livreurs, en consultation seule : les livraisons de chaque jour (semaine ou mois) et,
 * sous la semaine, les horaires de l'équipe. Rien ne se modifie ici : un clic sur un jour ouvre sa tournée, un clic sur
 * une livraison imprime son bon.
 * Les horaires viennent du planning du personnel, sans ses étiquettes comptables ni le motif des absences.
 */

const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const DAYS_SHORT = ["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam.", "Dim."];
const isDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`));
const weekdayOf = (date: string) => (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
const mondayOf = (date: string) => addDays(date, -weekdayOf(date));
const dayNumber = (date: string) => Number(date.slice(8, 10));
const monthName = (date: string) => MONTHS[Number(date.slice(5, 7)) - 1]?.toLowerCase() ?? "";

/** Un arrêt de la tournée : une livraison ou un passage de SAV. */
interface Stop {
  id: string;
  /** Pour le tri dans la journée. */
  order: string;
  when: string;
  name: string;
  city: string;
  sav: boolean;
  done: boolean;
  /** Numéro du bon (livraisons seulement). */
  number: string;
}

function stopsOf(date: string, orders: Order[], tickets: SavTicket[]): Stop[] {
  const stops: Stop[] = [];
  for (const o of orders) {
    if (o.scheduledDate !== date) continue;
    stops.push({ id: o.id, order: o.time || (o.slot === "matin" ? "08:00" : o.slot === "apres-midi" ? "14:00" : "23:00"), when: o.time ? hourLabel(o.time) : SLOT_LABEL[o.slot], name: o.customer.name, city: o.customer.city, sav: false, done: o.status === "done", number: o.number });
  }
  for (const t of tickets) {
    if (!inTour(t, date)) continue;
    const timed = /^\d{2}:\d{2}$/.test(t.visitMoment);
    stops.push({ id: t.id, order: timed ? t.visitMoment : t.visitMoment === "matin" ? "08:00" : t.visitMoment === "apres-midi" ? "14:00" : "23:00", when: timed ? hourLabel(t.visitMoment) : t.visitMoment === "matin" ? "Matin" : t.visitMoment === "apres-midi" ? "Après-midi" : "Journée", name: t.customer.name, city: t.customer.city, sav: true, done: t.status === "terminee", number: "" });
  }
  return stops.sort((a, b) => a.order.localeCompare(b.order) || a.name.localeCompare(b.name, "fr"));
}

/** Un arrêt. Une livraison est un bouton : un clic imprime son bon (sur téléphone, le bon s'ouvre, prêt à imprimer). */
function StopLine({ stop, compact = false }: { stop: Stop; compact?: boolean }) {
  const tone = stop.done ? "border-emerald-200 bg-emerald-50" : stop.sav ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-white";
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        {stop.sav ? <Wrench size={11} className="shrink-0" /> : null}
        <span className="tabular">{stop.when}</span>
        {stop.sav ? <span>· SAV</span> : null}
        {stop.done ? <Check size={12} className="ml-auto shrink-0 text-emerald-600" aria-label="Fait" /> : null}
        {!stop.sav ? <Printer size={12} className={`${stop.done ? "" : "ml-auto"} shrink-0 text-slate-400 transition group-hover:text-slate-900`} aria-hidden /> : null}
      </span>
      <span className={`block break-words font-medium text-slate-900 ${compact ? "text-xs" : "text-sm"}`}>{stop.name}</span>
      {stop.city && !compact ? <span className="block break-words text-xs text-slate-500">{stop.city}</span> : null}
    </>
  );
  return (
    <li data-arret={stop.sav ? "sav" : "livraison"}>
      {stop.sav ? (
        <div className={`rounded-md border px-2 py-1.5 ${tone}`}>{body}</div>
      ) : (
        <PrintButton href={`/api/livreur/bon/${encodeURIComponent(stop.id)}`} title={`Imprimer le bon ${stop.number} de ${stop.name}`} className={`group block w-full rounded-md border px-2 py-1.5 text-left transition hover:border-slate-400 hover:shadow-sm disabled:cursor-wait disabled:opacity-60 ${tone}`} data-imprimer-bon={stop.id}>
          {body}
        </PrintButton>
      )}
    </li>
  );
}

/** Ce qu'on montre de la journée d'une personne : ses heures, ou « Repos », « École », « Absent ». */
function shiftText(plan: ResolvedPlan): { text: string; tone: string } {
  if (plan.outside) return { text: "", tone: "text-slate-300" };
  if (TIMED_KINDS.includes(plan.kind) && plan.start && plan.end) return { text: `${hourLabel(plan.start)} – ${hourLabel(plan.end)}`, tone: plan.kind === "formation" ? "bg-teal-50 text-teal-900" : "bg-white text-slate-900" };
  // Congé ou maladie : le motif d'une absence ne regarde pas toute l'équipe.
  if (plan.kind === "conge" || plan.kind === "maladie") return { text: "Absent", tone: "bg-amber-50 text-amber-800" };
  if (plan.kind === "ecole" || plan.school) return { text: KIND_LABEL.ecole, tone: "bg-sky-50 text-sky-800" };
  return { text: "Repos", tone: "bg-slate-50 text-slate-400" };
}

export default async function DriverPlanningPage({ searchParams }: { searchParams: Promise<{ semaine?: string; vue?: string; mois?: string }> }) {
  const params = await searchParams;
  const today = parisToday();
  const month = params.vue === "mois";
  const monday = mondayOf(isDate(params.semaine) ? params.semaine : today);
  const monthStart = month && /^\d{4}-\d{2}$/.test(params.mois ?? "") && isDate(`${params.mois}-01`) ? `${params.mois}-01` : `${today.slice(0, 7)}-01`;
  const shift = (start: string, by: number) => {
    const d = new Date(`${start}T12:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + by);
    return d.toISOString().slice(0, 7);
  };
  // Mois affiché : des semaines entières, du lundi qui précède le 1er au dimanche qui suit le dernier jour.
  const gridStart = mondayOf(monthStart);
  const monthEnd = addDays(`${shift(monthStart, 1)}-01`, -1);
  const gridDays = Array.from({ length: Math.ceil((weekdayOf(monthStart) + dayNumber(monthEnd)) / 7) * 7 }, (_, i) => addDays(gridStart, i));
  const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const from = month ? gridDays[0] : week[0];
  const to = month ? gridDays[gridDays.length - 1] : week[6];

  const [{ orders }, sav, settings, planning] = await Promise.all([
    loadDb(),
    getSav(),
    getSettings(),
    // Une panne du planning du personnel ne doit pas cacher les livraisons.
    month ? null : planningState(from, to).catch(() => null),
  ]);
  const deliveries = orders.filter((o) => o.scheduledDate && o.scheduledDate >= from && o.scheduledDate <= to && o.status !== "cancelled" && !isPickup(o));
  const stops = new Map((month ? gridDays : week).map((date) => [date, stopsOf(date, deliveries, sav.tickets)]));
  const total = [...stops.entries()].filter(([date]) => !month || date.slice(0, 7) === monthStart.slice(0, 7)).reduce((sum, [, list]) => sum + list.length, 0);

  // Horaires de l'équipe sur la semaine : seulement les personnes qui font partie de l'équipe au moins un jour.
  const resolve = planning ? makeResolver(planning) : null;
  const team: { pole: Pole | undefined; person: Employee; days: ResolvedPlan[] }[] = [];
  if (planning && resolve) {
    const poles = new Map(planning.poles.map((pole) => [pole.id, pole]));
    for (const person of planning.employees) {
      if (!person.active) continue;
      const days = week.map((date) => resolve(person.id, date));
      if (days.every((day) => day.outside)) continue;
      team.push({ pole: poles.get(person.pole_id), person, days });
    }
    team.sort((a, b) => (a.pole?.position ?? 99) - (b.pole?.position ?? 99) || a.person.position - b.person.position);
  }

  const title = month ? `${MONTHS[Number(monthStart.slice(5, 7)) - 1]} ${monthStart.slice(0, 4)}` : `Semaine du ${dayNumber(week[0])}${week[0].slice(5, 7) !== week[6].slice(5, 7) ? ` ${monthName(week[0])}` : ""} au ${dayNumber(week[6])} ${monthName(week[6])}`;
  const previous = month ? `/livreur/planning?vue=mois&mois=${shift(monthStart, -1)}` : `/livreur/planning?semaine=${addDays(monday, -7)}`;
  const next = month ? `/livreur/planning?vue=mois&mois=${shift(monthStart, 1)}` : `/livreur/planning?semaine=${addDays(monday, 7)}`;
  const tab = (active: boolean) => `whitespace-nowrap px-3.5 py-2 text-sm font-medium transition ${active ? "bg-black text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`;
  const arrow = "grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50";

  return (
    <SectionShell
      companyName={settings.companyName}
      section="Livreur"
      wide
      nav={[
        { href: "/livreur", label: "Tournée du jour", short: "Tournée", icon: "truck", exact: true },
        { href: "/livreur/planning", label: "Planning", short: "Planning", icon: "calendar" },
      ]}
    >
      <AutoRefresh />
      <PageHeader title="Planning" subtitle="Vue d'ensemble des livraisons et des horaires de l'équipe · un clic sur un jour ouvre sa tournée, un clic sur une livraison imprime son bon" />

      <div data-planning-livreur={month ? "mois" : "semaine"} className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={previous} aria-label={month ? "Mois précédent" : "Semaine précédente"} className={arrow}>
          <ChevronLeft size={18} />
        </Link>
        <h2 data-periode className="min-w-0 flex-1 text-center text-base font-semibold text-slate-900 sm:flex-none sm:px-2 sm:text-lg">
          {title}
        </h2>
        <Link href={next} aria-label={month ? "Mois suivant" : "Semaine suivante"} className={arrow}>
          <ChevronRight size={18} />
        </Link>
        <Link href={month ? "/livreur/planning?vue=mois" : "/livreur/planning"} className={`${buttonSecondary} min-h-10`}>
          Aujourd&apos;hui
        </Link>
        <span data-total className="tabular text-sm text-slate-500">
          {total} arrêt{total > 1 ? "s" : ""}
        </span>
        <span className="ml-auto inline-flex shrink-0 overflow-hidden rounded-lg border border-slate-200 shadow-sm" role="group" aria-label="Période affichée">
          <Link href={`/livreur/planning?semaine=${month ? (monthStart.slice(0, 7) === today.slice(0, 7) ? today : monthStart) : monday}`} aria-current={!month ? "page" : undefined} className={tab(!month)}>
            Semaine
          </Link>
          <Link href={`/livreur/planning?vue=mois&mois=${(month ? monthStart : week[3]).slice(0, 7)}`} aria-current={month ? "page" : undefined} className={tab(month)}>
            Mois
          </Link>
        </span>
      </div>

      {month ? (
        <>
          {/* Grand écran : le mois en grille. */}
          <Card className="hidden overflow-hidden md:block">
            <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">
              {DAYS.map((name) => (
                <div key={name} className="px-2 py-2">
                  {name}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {gridDays.map((date) => {
                const list = stops.get(date) ?? [];
                const inMonth = date.slice(0, 7) === monthStart.slice(0, 7);
                return (
                  <div key={date} data-jour={date} className={`flex min-h-32 flex-col gap-1 border-b border-r border-slate-100 p-1.5 ${inMonth ? "" : "bg-slate-50/60 opacity-60"} ${date === today ? "ring-2 ring-inset ring-black" : ""}`}>
                    {/* Le haut de la case ouvre la tournée du jour ; chaque livraison imprime son bon. */}
                    <Link href={`/livreur?date=${date}`} title="Ouvrir la tournée de ce jour" className="-m-0.5 flex items-center justify-between rounded-md p-0.5 transition hover:bg-slate-100">
                      <span className={`tabular grid h-6 min-w-6 place-items-center rounded-full px-1 text-xs font-semibold ${date === today ? "bg-black text-white" : "text-slate-700"}`}>{dayNumber(date)}</span>
                      {list.length > 0 ? <span className="tabular rounded-full bg-slate-900 px-1.5 py-0.5 text-[11px] font-semibold text-white">{list.length}</span> : null}
                    </Link>
                    <ul className="grid gap-1">
                      {list.slice(0, 3).map((stop) => (
                        <StopLine key={stop.id} stop={stop} compact />
                      ))}
                    </ul>
                    {list.length > 3 ? (
                      <Link href={`/livreur?date=${date}`} className="text-[11px] font-medium text-slate-500 hover:text-slate-900 hover:underline">
                        + {list.length - 3} autre{list.length - 3 > 1 ? "s" : ""}
                      </Link>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </Card>
          {/* Téléphone : la liste des jours qui ont des livraisons. */}
          <div className="grid gap-3 md:hidden">
            {gridDays.filter((date) => date.slice(0, 7) === monthStart.slice(0, 7) && (stops.get(date) ?? []).length > 0).length === 0 ? <p className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">Aucune livraison programmée ce mois-ci.</p> : null}
            {gridDays
              .filter((date) => date.slice(0, 7) === monthStart.slice(0, 7) && (stops.get(date) ?? []).length > 0)
              .map((date) => (
                <DayCard key={date} date={date} today={today} stops={stops.get(date) ?? []} />
              ))}
          </div>
        </>
      ) : (
        <>
          <div data-semaine className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-7">
            {week.map((date) => (
              <DayCard key={date} date={date} today={today} stops={stops.get(date) ?? []} />
            ))}
          </div>

          <Card className="mt-5 overflow-hidden">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <CalendarDays size={18} /> Horaires de l&apos;équipe
              </h2>
              <p className="text-xs text-slate-500">Consultation seule · les horaires se règlent dans le planning du personnel</p>
            </div>
            {team.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-slate-500">{planning ? "Aucun horaire enregistré pour cette semaine." : "Les horaires ne peuvent pas être affichés pour le moment."}</p>
            ) : (
              <div className="overflow-x-auto">
                <table data-horaires className="w-full min-w-[46rem] border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <th className="sticky left-0 z-10 bg-slate-50 px-3 py-2 text-left font-semibold">Personne</th>
                      {week.map((date, i) => (
                        <th key={date} className={`px-2 py-2 text-center font-semibold ${date === today ? "bg-black text-white" : ""}`}>
                          {DAYS_SHORT[i]} {dayNumber(date)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {team.map(({ pole, person, days }, index) => (
                      <tr key={person.id} data-personne={person.name} className="border-t border-slate-100">
                        <th className="sticky left-0 z-10 bg-white px-3 py-2 text-left font-medium text-slate-900">
                          <span className="block max-w-[10rem] truncate">{person.name}</span>
                          {pole && pole.id !== team[index - 1]?.pole?.id ? <span className="block max-w-[10rem] truncate text-[11px] font-normal uppercase tracking-wide text-slate-400">{pole.name}</span> : null}
                        </th>
                        {days.map((day, i) => {
                          const { text, tone } = shiftText(day);
                          return (
                            <td key={week[i]} className={`px-1.5 py-1.5 text-center ${week[i] === today ? "bg-slate-100" : ""}`}>
                              {text ? <span className={`tabular inline-block whitespace-nowrap rounded-md border border-slate-200 px-2 py-1 text-xs font-medium ${tone}`}>{text}</span> : <span className="text-slate-300">—</span>}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </SectionShell>
  );
}

/** Un jour et ses arrêts. Le titre ouvre la tournée de ce jour. */
function DayCard({ date, today, stops }: { date: string; today: string; stops: Stop[] }) {
  const isToday = date === today;
  return (
    <section data-jour={date} className={`flex flex-col rounded-xl border bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${isToday ? "border-black ring-1 ring-black" : "border-slate-200"} ${date < today ? "opacity-70" : ""}`}>
      <Link href={`/livreur?date=${date}`} className={`flex items-center justify-between gap-2 rounded-t-xl px-3 py-2.5 transition ${isToday ? "bg-black text-white hover:bg-neutral-800" : "bg-slate-50 text-slate-900 hover:bg-slate-100"}`}>
        <span className="min-w-0">
          <span className="block text-sm font-semibold">
            {DAYS[weekdayOf(date)]} {dayNumber(date)}
          </span>
          <span className={`block text-xs ${isToday ? "text-white/70" : "text-slate-500"}`}>{isToday ? "Aujourd'hui" : monthName(date)}</span>
        </span>
        <span className={`tabular inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold ${isToday ? "bg-white text-black" : stops.length ? "bg-slate-900 text-white" : "bg-slate-200 text-slate-500"}`}>
          <Truck size={12} /> {stops.length}
        </span>
      </Link>
      {stops.length > 0 ? (
        <ul className="grid gap-1.5 p-2">
          {stops.map((stop) => (
            <StopLine key={stop.id} stop={stop} />
          ))}
        </ul>
      ) : (
        <p className="px-3 py-5 text-center text-xs text-slate-400">Aucune livraison</p>
      )}
    </section>
  );
}
