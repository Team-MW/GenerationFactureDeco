import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import AutoRefresh from "@/components/AutoRefresh";
import PushReminder from "@/components/PushReminder";
import { Card, PageHeader, buttonSecondary } from "@/components/ui";
import { parisToday } from "@/lib/orders/logic";
import { DAY_NAMES, DAY_SHORT, addDays, addMonths, endOfMonth, formatDuration, formatMonth, formatShort, formatTime, isISODate, makeResolver, rangeDays, startOfMonth, startOfWeek, weekday, type ResolvedPlan } from "@/lib/planning/logic";
import { mySheet } from "@/lib/planning/mine";
import { dayView, totalText, workedTotal } from "@/lib/planning/my-day";
import { planningState } from "@/lib/planning/store";
import { PUSH_ON, PUSH_PUBLIC_KEY } from "@/lib/push";
import { currentAccess } from "@/lib/roles-server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mon planning" };

/**
 * « Mon planning » : les horaires de la personne connectée, et seulement les siens, en consultation seule.
 * Ouvert à tout compte (voir lib/roles.ts) : le planning de toute l'équipe, lui, reste à la Direction et aux comptes
 * qui ont l'espace « Planning ». Tout est calculé ici, sur le serveur : rien des autres personnes n'est envoyé à l'écran.
 * Ce qu'on montre d'une journée est décidé dans lib/planning/my-day.ts : ni étiquette comptable (D / B), ni note de la Direction.
 */

export default async function MyPlanningPage({ searchParams }: { searchParams: Promise<{ semaine?: string; vue?: string; mois?: string }> }) {
  const params = await searchParams;
  const today = parisToday();
  const month = params.vue === "mois";
  const monday = startOfWeek(isISODate(params.semaine) && /^20\d{2}-/.test(params.semaine) ? params.semaine : today);
  // Un mois impossible (« 2027-13 ») ou une date illisible ramènent à aujourd'hui.
  const monthStart = month && /^20\d{2}-(0[1-9]|1[0-2])$/.test(params.mois ?? "") ? `${params.mois}-01` : startOfMonth(today);
  const monthEnd = endOfMonth(monthStart);
  // Semaine : du lundi au dimanche. Mois : des semaines entières, du lundi qui précède le 1er au dimanche qui suit le dernier jour.
  const days = month ? rangeDays(startOfWeek(monthStart), addDays(startOfWeek(monthEnd), 6)) : rangeDays(monday, addDays(monday, 6));

  // Aujourd'hui et demain sont toujours affichés en haut, quelle que soit la semaine ou le mois regardé.
  const tomorrow = addDays(today, 1);
  const from = days[0] < today ? days[0] : today;
  const to = days[days.length - 1] > tomorrow ? days[days.length - 1] : tomorrow;
  const [state, access] = await Promise.all([planningState(from, to), currentAccess()]);
  const { person, by } = await mySheet(state.employees);

  if (!person) {
    return (
      <>
        <PageHeader title="Mon planning" subtitle="Vos horaires de travail" />
        <Card className="px-5 py-6 sm:px-6">
          <span className="mb-3 grid h-11 w-11 place-items-center rounded-xl bg-slate-100 text-slate-500">
            <CalendarDays size={22} strokeWidth={1.8} />
          </span>
          <p data-mon-planning="aucun" className="text-base font-semibold text-slate-900">
            {by === "exclu" ? "Ce compte ne fait pas partie du planning." : "Votre compte n'est pas encore relié à votre fiche du planning."}
          </p>
          <p className="mt-1 text-sm text-slate-600">
            {access.all
              ? "Choisissez la fiche du planning de chaque compte dans « Accès de l'équipe », colonne « Fiche du planning » : chacun verra alors ses propres horaires ici."
              : "Demandez à la Direction de relier votre compte à votre fiche du planning. Vos horaires s'afficheront ensuite ici."}
          </p>
          {access.all ? (
            <Link href="/planning/acces" className={`${buttonSecondary} mt-4`}>
              Ouvrir les accès de l&apos;équipe
            </Link>
          ) : null}
        </Card>
      </>
    );
  }

  const resolve = makeResolver(state);
  const plans = new Map(days.map((date) => [date, resolve(person.id, date)]));
  const planOf = (date: string) => plans.get(date) as ResolvedPlan;
  const inMonth = (date: string) => date >= monthStart && date <= monthEnd;
  const total = workedTotal(days.filter((date) => !month || inMonth(date)).map(planOf));

  const title = month ? formatMonth(monthStart) : `Semaine du ${formatShort(days[0])} au ${formatShort(days[6])}`;
  const previous = month ? `/planning/moi?vue=mois&mois=${addMonths(monthStart, -1).slice(0, 7)}` : `/planning/moi?semaine=${addDays(monday, -7)}`;
  const next = month ? `/planning/moi?vue=mois&mois=${addMonths(monthStart, 1).slice(0, 7)}` : `/planning/moi?semaine=${addDays(monday, 7)}`;
  const current = month ? monthStart === startOfMonth(today) : monday === startOfWeek(today);
  const tab = (active: boolean) => `whitespace-nowrap px-3.5 py-2 text-sm font-medium transition ${active ? "bg-black text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`;
  const arrow = "grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50";

  return (
    <>
      <AutoRefresh seconds={60} />
      <PageHeader title="Mon planning" subtitle={`Horaires de ${person.name}`} />

      {/* Ce qu'on vient chercher en premier : à quelle heure je travaille aujourd'hui, et demain. */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2">
        {[
          { label: "Aujourd'hui", date: today },
          { label: "Demain", date: tomorrow },
        ].map(({ label, date }, index) => {
          const view = dayView(resolve(person.id, date));
          const more = [view.detail, view.minutes ? `${formatDuration(view.minutes)} de travail` : ""].filter(Boolean).join(" · ");
          return (
            <div key={date} data-prochain={index === 0 ? "aujourdhui" : "demain"} className={`rounded-2xl border px-5 py-4 ${index === 0 ? "palette-keep border-black bg-black text-white" : "border-slate-200 bg-white text-slate-900"}`}>
              <div className={`text-xs font-medium uppercase tracking-wide ${index === 0 ? "text-neutral-400" : "text-slate-500"}`}>
                {label} · {DAY_NAMES[weekday(date)].toLowerCase()} {formatShort(date)}
              </div>
              <div className="mt-1.5 text-3xl font-semibold tracking-tight">{view.main}</div>
              <div className={`mt-1 min-h-5 text-sm ${index === 0 ? "text-neutral-300" : "text-slate-500"}`}>{more}</div>
            </div>
          );
        })}
      </div>

      <div data-mon-planning={month ? "mois" : "semaine"} data-personne={person.name} className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={previous} aria-label={month ? "Mois précédent" : "Semaine précédente"} className={arrow}>
          <ChevronLeft size={18} />
        </Link>
        <Link href={next} aria-label={month ? "Mois suivant" : "Semaine suivante"} className={arrow}>
          <ChevronRight size={18} />
        </Link>
        {current ? null : (
          <Link href={month ? "/planning/moi?vue=mois" : "/planning/moi"} className={`${buttonSecondary} min-h-10`}>
            Aujourd&apos;hui
          </Link>
        )}
        <h2 className="min-w-0 flex-1 basis-40 text-base font-semibold text-slate-900">{title}</h2>
        <div className="flex overflow-hidden rounded-lg border border-slate-200 shadow-sm">
          <Link href={`/planning/moi?semaine=${month ? (current ? today : monthStart) : monday}`} aria-current={!month ? "page" : undefined} className={tab(!month)}>
            Semaine
          </Link>
          <Link href={`/planning/moi?vue=mois&mois=${(month ? monthStart : monday).slice(0, 7)}`} aria-current={month ? "page" : undefined} className={`${tab(month)} border-l border-slate-200`}>
            Mois
          </Link>
        </div>
      </div>

      {month ? (
        <Card className="overflow-hidden">
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-[11px] font-medium uppercase tracking-wide text-slate-500">
            {DAY_SHORT.map((name) => (
              <div key={name} className="px-1 py-2">
                {name}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((date) => {
              const plan = planOf(date);
              const view = dayView(plan);
              return (
                <div key={date} data-jour={date} className={`min-h-[4.5rem] border-b border-r border-slate-100 px-1 py-1.5 text-center sm:px-2 ${inMonth(date) ? view.tone : "bg-slate-50/60 text-slate-300"}`}>
                  <div className={`mx-auto mb-1 grid h-6 w-6 place-items-center rounded-full text-xs font-semibold ${date === today ? "bg-black text-white" : ""}`}>{Number(date.slice(8, 10))}</div>
                  {inMonth(date) ? (
                    view.timed ? (
                      <div className="tabular text-[11px] font-semibold leading-tight sm:text-xs">
                        <span className="block sm:inline">{formatTime(plan.start)}</span>
                        <span className="hidden sm:inline"> – </span>
                        <span className="block sm:inline">{formatTime(plan.end)}</span>
                      </div>
                    ) : (
                      <div className="break-words text-[11px] leading-tight sm:text-xs">{plan.outside ? "" : view.main}</div>
                    )
                  ) : null}
                </div>
              );
            })}
          </div>
        </Card>
      ) : (
        <ol className="space-y-2">
          {days.map((date) => {
            const view = dayView(planOf(date));
            return (
              <li key={date} data-jour={date} className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${date === today ? "border-slate-900 shadow-[0_0_0_1px_#0f172a]" : "border-slate-200"} ${view.tone}`}>
                <div className="w-24 shrink-0">
                  <div className="text-sm font-semibold">{DAY_NAMES[weekday(date)]}</div>
                  <div className="text-xs opacity-70">
                    {formatShort(date)}
                    {date === today ? " · aujourd'hui" : ""}
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <div data-horaire className="text-base font-semibold">
                    {view.main}
                  </div>
                  {view.detail ? <div className="text-xs opacity-70">{view.detail}</div> : null}
                </div>
                {view.minutes ? <div className="tabular shrink-0 text-sm font-semibold">{formatDuration(view.minutes)}</div> : null}
              </li>
            );
          })}
        </ol>
      )}

      <p data-total className="mt-4 text-sm text-slate-700">
        <span className="font-semibold text-slate-900">{month ? "Total du mois" : "Total de la semaine"} :</span> {totalText(total)}
      </p>
      <p className="mt-1 text-xs text-slate-500">
        Ce planning est celui de {person.name}, tel que la Direction l&apos;a préparé : il se met à jour tout seul. Ce n&apos;est pas vous, ou un horaire est faux ? Prévenez la Direction.
      </p>

      {/* Rappel de départ sur le téléphone, à l'heure de fin prévue ci-dessus (app/api/rappels). */}
      {PUSH_ON ? (
        <div className="mt-6 [&>*]:max-w-none">
          <PushReminder publicKey={PUSH_PUBLIC_KEY} />
        </div>
      ) : null}
    </>
  );
}
