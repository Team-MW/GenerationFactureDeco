"use client";

import { ArrowDown, ArrowUp, CalendarOff, Check, ChevronDown, ChevronLeft, ChevronRight, Download, Link2, Loader2, Lock, LockOpen, LogIn, LogOut, Plus, Printer, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { addDay, addPunch, closeMonth, linkAccounts, removePunch, reopenMonth, setClosedDay, setOpenDay, setTrackingStart } from "@/app/pointage/actions";
import { toast } from "@/lib/client";
import { monthLabel } from "@/lib/format";
import type { Result } from "@/lib/orders/types";
import { parisClock, parisDay, shiftMonth, type PunchKind } from "@/lib/pointage";
import { CHECK_LABEL, POINTAGE_START, STATE_LABEL, hoursDecimal, hoursText, manualWho, monthDays, type DayReport, type DayState, type MonthTotals } from "@/lib/pointage-absences";
import type { AbsenceReport, PersonRow } from "@/lib/pointage-report";
import { confirmDialog } from "../ConfirmDialog";
import { inputClass } from "../orders/bits";
import { Card, CardHeader, buttonPrimary, buttonSecondary } from "../ui";

/** Lance une action, affiche le message de réussite, puis `after` (remise à zéro d'un formulaire) et recharge les chiffres. */
type Run = (action: () => Promise<Result<unknown>>, success: string, after?: () => void) => void;

const WEEKDAYS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const WEEKDAYS_LONG = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS_LONG = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const utc = (date: string) => new Date(`${date}T12:00:00Z`);
/** « 2026-12-25 » → « ven. 25/12 ». */
const dayLabel = (date: string) => `${WEEKDAYS[utc(date).getUTCDay()]} ${date.slice(8, 10)}/${date.slice(5, 7)}`;
/** « 2027-01-01 » → « vendredi 1er janvier ». */
const dayLong = (date: string) => `${WEEKDAYS_LONG[utc(date).getUTCDay()]} ${Number(date.slice(8, 10)) === 1 ? "1er" : Number(date.slice(8, 10))} ${MONTHS_LONG[Number(date.slice(5, 7)) - 1]}`;
/** Majuscule au premier mot seulement : « Vendredi 1er janvier ». */
const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const frDate = (date: string) => date.split("-").reverse().join("/");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;
const minutesText = (minutes: number) => (minutes >= 60 ? hoursText(minutes) : `${minutes} min`);

/** Couleur de la pastille d'un jour. Le texte est toujours écrit : lisible aussi imprimé en noir et blanc. */
const STATE_STYLE: Record<DayState, string> = {
  present: "bg-emerald-100 text-emerald-900",
  incomplet: "bg-orange-100 text-orange-900",
  absent: "bg-rose-600 text-white",
  horsplan: "bg-slate-700 text-white",
  averifier: "bg-amber-200 text-amber-950",
  ferme: "bg-slate-100 text-slate-600",
  nonsuivi: "border border-dashed border-slate-300 text-slate-500",
  conge: "bg-sky-100 text-sky-900",
  maladie: "bg-violet-100 text-violet-900",
  repos: "bg-slate-100 text-slate-600",
  ecole: "bg-indigo-100 text-indigo-900",
  formation: "bg-teal-100 text-teal-900",
  encours: "border border-emerald-400 text-emerald-800",
};
/** Les jours qui demandent un coup d'œil avant la paie. */
const needsLook = (day: DayReport) => day.state === "absent" || day.state === "incomplet" || day.state === "averifier" || day.state === "horsplan" || day.suspect;

type SortKey = "name" | "planned" | "worked" | "absence" | "absentDays" | "lateCount" | "earlyCount" | "extra" | "offPlan" | "congeDays" | "maladieDays" | "toCheck";
const COLUMNS: [SortKey, string, string][] = [
  ["planned", "Prévu", "Heures prévues au planning sur les jours comptés (pauses déduites, sans les heures supplémentaires)"],
  ["worked", "Fait", "Heures retenues d'après les pointages, pause déduite"],
  ["absence", "Absence", "Heures prévues et non faites : journées sans pointage, retards, départs avant l'heure, pauses trop longues"],
  ["absentDays", "Jours absents", "Journées prévues sans aucun pointage (déjà comptées dans l'absence)"],
  ["lateCount", "Retards", "Arrivées plus de 5 minutes après l'heure prévue. Leurs minutes sont déjà dans l'absence quand elles ne sont pas rattrapées."],
  ["earlyCount", "Départs avant l'heure", "Départs plus de 5 minutes avant la fin prévue. Leurs minutes sont déjà dans l'absence quand elles ne sont pas rattrapées."],
  ["extra", "En plus", "Heures faites au-delà des heures prévues, un jour prévu"],
  ["offPlan", "Hors planning", "Temps pointé un jour où rien n'était attendu (repos, magasin noté fermé, congé, maladie, école, formation). Compté à part : à vous de décider s'il est payé."],
  ["congeDays", "Congés", "Jours de congé notés au planning, et les heures qu'ils représentent d'après la semaine type"],
  ["maladieDays", "Maladie", "Jours de maladie notés au planning, et les heures qu'ils représentent d'après la semaine type"],
  ["toCheck", "À vérifier", "Journées non comptées tant qu'elles ne sont pas corrigées (départ non pointé, pointages à revoir…)"],
];

function Tile({ id, label, value, hint, warn = false }: { id: string; label: string; value: string; hint: string; warn?: boolean }) {
  return (
    <div data-tuile={id} className={`rounded-xl border px-4 py-3 ${warn ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`}>
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="tabular mt-1 text-2xl font-semibold text-slate-900">{value}</div>
      <div className="mt-0.5 text-xs text-slate-500">{hint}</div>
    </div>
  );
}

/** Une case du tableau : la valeur d'une personne pour une colonne. */
function cell(totals: MonthTotals, key: SortKey): string {
  if (key === "planned" || key === "worked" || key === "absence" || key === "extra" || key === "offPlan") return hoursText(totals[key]);
  if (key === "absentDays") return totals.absentDays ? String(totals.absentDays) : "—";
  if (key === "lateCount") return totals.lateCount ? `${totals.lateCount} · ${minutesText(totals.late)}` : "—";
  if (key === "earlyCount") return totals.earlyCount ? `${totals.earlyCount} · ${minutesText(totals.early)}` : "—";
  if (key === "congeDays") return totals.congeDays ? `${totals.congeDays} j · ${hoursText(totals.conge, "0h")}` : "—";
  if (key === "maladieDays") return totals.maladieDays ? `${totals.maladieDays} j · ${hoursText(totals.maladie, "0h")}` : "—";
  if (key === "toCheck") return totals.toCheck ? String(totals.toCheck) : "—";
  return "";
}

/** Version courte, sous le nom dans le tableau (la version longue va dans le fichier exporté). */
const REASON_SHORT: Record<PersonRow["reason"], string> = {
  "": "",
  "sans-compte": "Pas de compte relié",
  jamais: "N'a encore jamais pointé",
  "plus-tard": "Pas encore de jour compté",
  inactive: "Retirée de l'équipe",
};
const REASON: Record<PersonRow["reason"], string> = {
  "": "",
  "sans-compte": "Pas de compte relié : ses heures ne sont pas comptées",
  jamais: "N'a encore jamais pointé",
  "plus-tard": "Pas encore de jour compté ce mois-ci",
  inactive: "Retirée de l'équipe au planning",
};

/** Ce qu'il faut savoir d'un jour, en phrases courtes. */
function notes(day: DayReport): string[] {
  const list: string[] = [];
  if (day.state === "averifier" && day.check) list.push(CHECK_LABEL[day.check]);
  if (day.state === "nonsuivi") list.push(day.planned ? "Avant le début du comptage : rien n'est compté" : "Pointé avant le début du comptage");
  if (day.state === "ferme") list.push("Magasin noté fermé : aucune absence");
  if (day.state === "horsplan") list.push(`A pointé ${hoursText(day.offPlan)} ${day.shut ? "un jour où le magasin est noté fermé" : "un jour non prévu"} : compté à part`);
  if (day.state === "averifier" && day.check === "conge" && day.offPlan > 0) list.push(`${hoursText(day.offPlan)} pointées, comptées à part (hors planning)${day.leaveKind ? ` : ${day.leaveKind === "conge" ? "le congé" : "la maladie"} reste compté aussi, attention à ne pas payer deux fois` : ""}`);
  if (day.late > 0) list.push(`Retard de ${minutesText(day.late)}`);
  if (day.early > 0) list.push(`Parti ${minutesText(day.early)} avant l'heure`);
  if (day.missedExtra > 0) list.push(`Journée Extra : ${hoursText(day.missedExtra)} non faites (pas une absence)`);
  if (day.pause > 0) list.push(`Pause de ${minutesText(day.pause)} retirée d'office (non pointée)`);
  if (day.sup > 0) list.push(`Heures sup notées au planning : ${hoursText(day.sup)}`);
  if (day.suspect) list.push("Arrivé et reparti loin des horaires : des pointages ont peut-être été oubliés");
  if (day.leaveKind) list.push(day.leave ? `${hoursText(day.leave)} d'après la semaine type` : "Jour habituellement non travaillé");
  return list;
}

/** Le calcul du jour, visible : « 9h00 pointées − 1h00 de pause = 8h00 ». */
function calcText(day: DayReport): string {
  if (day.state === "encours") return day.open ? `Présent depuis ${parisClock(day.open)}` : day.punches.length ? `Parti à ${parisClock(day.punches.at(-1)!.at)}` : day.planned ? "Pas encore pointé" : "";
  if (day.state === "absent") return "0h00";
  if (day.state === "horsplan") return hoursText(day.offPlan);
  if (day.state !== "present" && day.state !== "incomplet") return day.gross && day.state !== "averifier" ? "" : day.gross ? `${hoursText(day.gross)} pointées` : "";
  const net = Math.max(0, day.gross - day.pause);
  const kept = net !== day.worked ? `, retenu ${hoursText(day.worked, "0h00")} (tolérance de 5 min)` : "";
  return day.pause > 0 ? `${hoursText(day.gross)} pointées − ${hoursText(day.pause)} de pause = ${hoursText(net, "0h00")}${kept}` : `${hoursText(net, "0h00")}${kept}`;
}

/**
 * Les jours que l'on peut corriger sur la page d'un mois : de son premier jour (ou de la mise en service) à son
 * dernier jour (ou aujourd'hui). Un jour d'un autre mois se corrige sur la page de ce mois-là, où on le voit.
 */
function monthBounds(report: AbsenceReport): { min: string; max: string } {
  const first = `${report.month}-01`;
  const last = monthDays(report.month).at(-1) ?? first;
  return { min: first < POINTAGE_START ? POINTAGE_START : first, max: last < report.today ? last : report.today };
}

function DayLine({ day, person, direction, run, pending }: { day: DayReport; person: PersonRow; direction: boolean; run: Run; pending: boolean }) {
  const main = person.accounts[0] ?? { who: manualWho(person.id), name: person.name };
  const remove = async (id: string, label: string) => {
    if (await confirmDialog({ title: "Retirer ce pointage ?", message: `${person.name} : ${label}, ${dayLabel(day.date)}.`, confirmLabel: "Retirer", tone: "danger" })) run(() => removePunch({ id, date: day.date }), "Pointage retiré");
  };
  const opened = day.punches.find((punch) => punch.at === day.open);
  const gap = day.absence ? -day.absence : day.extra;
  return (
    <li data-jour={day.date} data-etat={day.state} className="px-3 py-2.5 sm:px-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
        <span className="w-[5.5rem] shrink-0 font-medium text-slate-900">{cap(dayLabel(day.date))}</span>
        <span data-pastille className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${STATE_STYLE[day.state]}`} style={{ printColorAdjust: "exact" }}>
          {day.state === "averifier" ? <TriangleAlert size={12} /> : null}
          {STATE_LABEL[day.state]}
        </span>
        <span className="text-xs text-slate-500">Prévu : {day.plannedLabel}</span>
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          {day.punches.map((punch) => (
            <span key={punch.id} data-pointage={punch.kind} title={punch.by ? `Ajouté à la main par ${punch.by}` : "Scanné"} className={`tabular inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${punch.kind === "in" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-slate-50 text-slate-700"}`}>
              {punch.kind === "in" ? "Arrivée" : "Départ"} {parisClock(punch.at)}
              {punch.by ? <span className="text-[10px] text-slate-500">(corrigé)</span> : null}
              {direction ? (
                <button type="button" data-retirer-pointage aria-label={`Retirer ce pointage de ${parisClock(punch.at)}`} disabled={pending} onClick={() => remove(punch.id, `${punch.kind === "in" ? "l'arrivée" : "le départ"} de ${parisClock(punch.at)}`)} className="no-print -mr-1 grid h-5 w-5 place-items-center rounded-full text-slate-400 hover:bg-white hover:text-rose-600">
                  <Trash2 size={11} />
                </button>
              ) : null}
            </span>
          ))}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-2">
          <span data-calcul className="tabular text-xs text-slate-600">{calcText(day)}</span>
          {gap ? (
            <span data-ecart className={`tabular rounded px-1.5 py-0.5 text-xs font-semibold ${gap < 0 ? "bg-rose-50 text-rose-700" : "bg-sky-50 text-sky-800"}`}>
              {gap > 0 ? "+" : ""}
              {hoursText(gap)}
            </span>
          ) : null}
        </span>
      </div>
      {notes(day).length ? <p data-remarques className="mt-1 text-xs text-slate-500 sm:pl-[6.25rem]">{notes(day).join(" · ")}</p> : null}
      {direction && day.state !== "encours" ? (
        <div className="no-print mt-1.5 flex flex-wrap gap-2 sm:pl-[6.25rem]">
          {day.punches.length === 0 && day.start && day.end && (day.state === "absent" || day.state === "averifier") ? (
            <button type="button" data-compter-journee disabled={pending} onClick={() => run(() => addDay({ who: main.who, name: main.name, date: day.date, start: day.start, end: day.end }), "Journée comptée")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              <Check size={13} /> Il était là : compter {day.start} → {day.end}
            </button>
          ) : null}
          {day.check === "depart" && opened && day.end && parisClock(opened.at) < day.end ? (
            <button type="button" data-ajouter-depart disabled={pending} onClick={() => run(() => addPunch({ who: opened.who, name: opened.name, date: day.date, time: day.end, kind: "out" }), "Départ ajouté")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              <LogOut size={13} /> Ajouter le départ à {day.end}
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** Le détail d'une personne : ses jours du mois, et de quoi corriger pour la Direction. */
function PersonDetail({ person, report, direction, run, pending, issuesOnly, setIssuesOnly }: { person: PersonRow; report: AbsenceReport; direction: boolean; run: Run; pending: boolean; issuesOnly: boolean; setIssuesOnly: (value: boolean) => void }) {
  const bounds = monthBounds(report);
  const firstIssue = person.days.find((day) => day.check === "depart")?.date ?? person.days.find((day) => day.state !== "encours")?.date ?? bounds.max;
  const [date, setDate] = useState(firstIssue);
  const [time, setTime] = useState(person.days.find((day) => day.date === firstIssue)?.end || "19:00");
  const [kind, setKind] = useState<PunchKind>("out");
  const [from, setFrom] = useState(person.chosen || person.start || report.today);
  const main = person.accounts[0] ?? { who: manualWho(person.id), name: person.name };
  const days = issuesOnly ? person.days.filter(needsLook) : person.days;
  const t = person.totals;
  return (
    <div data-detail={person.name} className="border-t border-slate-200 bg-slate-50/70">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-3 text-xs text-slate-600 sm:px-4">
        <span>
          {person.accounts.length ? `Compte${person.accounts.length > 1 ? "s" : ""} : ${person.accounts.map((account) => account.name).join(", ")}` : "Aucun compte relié"}
          {person.start ? ` · absences comptées à partir du ${frDate(person.start)}${person.chosen ? "" : " (lendemain du premier pointage)"}` : ""}
        </span>
        <label className="no-print ml-auto inline-flex items-center gap-2">
          <input type="checkbox" data-seulement-a-regarder checked={issuesOnly} onChange={(e) => setIssuesOnly(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
          Seulement les jours à regarder
        </label>
      </div>
      {days.length ? (
        <ul className="divide-y divide-slate-200 border-y border-slate-200 bg-white">
          {days.map((day) => (
            <DayLine key={day.date} day={day} person={person} direction={direction} run={run} pending={pending} />
          ))}
        </ul>
      ) : (
        <p className="border-y border-slate-200 bg-white px-4 py-4 text-sm text-slate-500">{issuesOnly ? "Aucun jour à regarder : tout est en ordre." : "Aucun jour à afficher ce mois-ci."}</p>
      )}
      {person.tracked ? (
        <p data-controle className="tabular px-3 py-2 text-xs text-slate-500 sm:px-4">
          Contrôle : {hoursText(t.planned, "0h00")} prévues = {hoursText(t.worked, "0h00")} faites − {hoursText(t.extra, "0h00")} en plus + {hoursText(t.absence, "0h00")} d&apos;absence
          {t.missedExtra ? ` + ${hoursText(t.missedExtra)} d'extra non fait` : ""}
          {t.toCheckPlanned ? ` + ${hoursText(t.toCheckPlanned)} à vérifier` : ""}
          {t.sup ? ` · heures sup notées au planning : ${hoursText(t.sup)}` : ""}
        </p>
      ) : null}
      {direction ? (
        <div className="no-print grid gap-3 border-t border-slate-200 px-3 py-3 sm:px-4 lg:grid-cols-2">
          <form
            data-ajout-pointage
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => addPunch({ who: main.who, name: main.name, date, time, kind }), "Pointage ajouté");
            }}
          >
            <span className="basis-full text-xs font-medium text-slate-700">Corriger : ajouter un pointage oublié</span>
            <label className="text-xs text-slate-600">
              Jour
              <input
                type="date"
                className={`${inputClass} mt-1`}
                value={date}
                min={bounds.min}
                max={bounds.max}
                onChange={(e) => {
                  setDate(e.target.value);
                  // L'heure proposée suit les horaires prévus du jour choisi.
                  const picked = person.days.find((day) => day.date === e.target.value);
                  const usual = kind === "out" ? picked?.end : picked?.start;
                  if (usual) setTime(usual);
                }}
                required
              />
            </label>
            <label className="text-xs text-slate-600">
              Heure
              <input type="time" className={`${inputClass} mt-1`} value={time} onChange={(e) => setTime(e.target.value)} required />
            </label>
            <label className="text-xs text-slate-600">
              Sens
              <select className={`${inputClass} mt-1`} value={kind} onChange={(e) => setKind(e.target.value === "in" ? "in" : "out")}>
                <option value="out">Départ</option>
                <option value="in">Arrivée</option>
              </select>
            </label>
            <button type="submit" disabled={pending} className={buttonSecondary}>
              {pending ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Ajouter
            </button>
          </form>
          {person.active ? (
            <form
              data-debut-comptage
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                run(() => setTrackingStart({ employeeId: person.id, date: from }), "Date enregistrée");
              }}
            >
              <span className="basis-full text-xs font-medium text-slate-700">Compter ses absences à partir du</span>
              <label className="text-xs text-slate-600">
                <span className="sr-only">Date</span>
                <input type="date" className={inputClass} value={from} min={POINTAGE_START} max={report.today} onChange={(e) => setFrom(e.target.value)} required />
              </label>
              <button type="submit" disabled={pending} className={buttonSecondary}>
                Enregistrer
              </button>
              {person.chosen ? (
                <button type="button" disabled={pending} onClick={() => run(() => setTrackingStart({ employeeId: person.id, date: "" }), "Réglage automatique")} className="text-xs font-medium text-slate-600 underline hover:text-slate-900">
                  Revenir au réglage automatique
                </button>
              ) : null}
            </form>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Texte d'une case de fichier : entre guillemets, et jamais lu comme une formule par le tableur. */
const csvCell = (value: string | number) => {
  const text = typeof value === "number" ? String(value) : /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${text.replace(/"/g, '""')}"`;
};
function download(name: string, lines: (string | number)[][]) {
  const blob = new Blob(["\ufeff" + lines.map((line) => line.map(csvCell).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export default function PointageAbsences({ report, direction }: { report: AbsenceReport; direction: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [tab, setTab] = useState<"personnes" | "historique" | "comptes">("personnes");
  const [open, setOpen] = useState(0);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "absence", dir: -1 });
  const [who, setWho] = useState("");
  const [closing, setClosing] = useState("");
  // « Seulement les jours à regarder » : gardé ici, pour rester coché après chaque correction.
  const [issuesOnly, setIssuesOnly] = useState(false);
  const bounds = monthBounds(report);
  const unlinked = useMemo(() => report.accounts.filter((account) => account.employeeId === null), [report.accounts]);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const choice = (account: { who: string; suggestion: number }) => choices[account.who] ?? (account.suggestion ? String(account.suggestion) : "");

  const run: Run = (action, success, after) =>
    start(async () => {
      const result = await action();
      if (!result.ok) return void toast(result.error, "error");
      toast(success);
      after?.();
      router.refresh();
    });

  const tracked = useMemo(() => {
    const list = report.people.filter((person) => person.tracked);
    const value = (person: PersonRow): number | string => (sort.key === "name" ? person.name : person.totals[sort.key]);
    return list.sort((a, b) => {
      const x = value(a);
      const y = value(b);
      return (typeof x === "string" || typeof y === "string" ? String(x).localeCompare(String(y), "fr") : x - y) * sort.dir || a.name.localeCompare(b.name, "fr");
    });
  }, [report.people, sort]);
  const untracked = report.people.filter((person) => !person.tracked);
  const total = report.totals;
  // Congés et maladie viennent du planning, même pour une personne sans pointage compté : leur total porte sur tout le monde.
  const leaveTotal = report.people.reduce((sum, person) => ({ ...sum, congeDays: sum.congeDays + person.totals.congeDays, conge: sum.conge + person.totals.conge, maladieDays: sum.maladieDays + person.totals.maladieDays, maladie: sum.maladie + person.totals.maladie }), { ...total, congeDays: 0, conge: 0, maladieDays: 0, maladie: 0 });
  // Personne n'est encore suivi : aucun chiffre n'existe, on n'affiche pas des zéros.
  const none = report.trackedCount === 0 && !report.closure;
  // Quelqu'un est déjà suivi, même si aucun jour de ce mois n'est encore compté (le 1er du mois, par exemple).
  const started = report.people.some((person) => person.start !== "" && person.start <= report.today);
  const noneHint = started ? "aucun jour compté pour l'instant" : "personne n'est encore suivi";
  const current = report.month === report.currentMonth;
  const closure = report.closure;
  // Mois clôturé : ses chiffres sont figés, on ne corrige plus rien ici (il faut d'abord le rouvrir).
  const canEdit = direction && !closure;
  const unlinkedPunched = unlinked.some((account) => account.punches > 0);
  const definitive = Boolean(closure) || (!current && total.toCheck === 0 && !unlinkedPunched);
  const close = async (again: boolean) => {
    const warnings = [total.toCheck > 0 && !again ? `Il reste ${plural(total.toCheck, "journée")} à vérifier : elles ne seront comptées ni en heures faites ni en absence.` : "", unlinkedPunched ? "Un compte qui a pointé ce mois-ci n'est relié à personne : ses heures ne sont comptées pour personne." : ""].filter(Boolean);
    const message = `${again ? "Les chiffres recalculés aujourd'hui remplaceront ceux de la première clôture." : "Les chiffres de ce mois seront figés tels qu'ils sont affichés : ils ne bougeront plus, même si le planning change ensuite. À faire une fois la paie préparée."}${warnings.length ? ` ${warnings.join(" ")}` : ""} Vous pourrez rouvrir le mois.`;
    if (await confirmDialog({ title: `Clôturer ${monthLabel(report.month)} ?`, message, confirmLabel: "Clôturer" })) run(() => closeMonth({ month: report.month }), "Mois clôturé");
  };
  const reopen = async () => {
    if (await confirmDialog({ title: `Rouvrir ${monthLabel(report.month)} ?`, message: "Ses chiffres seront de nouveau recalculés d'après le planning et les pointages d'aujourd'hui. Gardez le fichier exporté pour la paie déjà faite.", confirmLabel: "Rouvrir" })) run(() => reopenMonth({ month: report.month }), "Mois rouvert");
  };
  const silent = report.people.filter((person) => person.tracked && person.streak >= 3);
  const sortBy = (key: SortKey) => setSort((now) => (now.key === key ? { key, dir: now.dir === 1 ? -1 : 1 } : { key, dir: key === "name" ? 1 : -1 }));
  const arrow = (key: SortKey) => (sort.key === key ? sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} /> : null);
  const employeeOptions = report.employees.filter((employee) => employee.active);

  const exportPay = () => {
    const header = ["Personne", "Statut", "Compté du", "Compté au", "Jours prévus", "Heures prévues", "Heures faites", "Heures d'absence", "Absence (minutes)", "Dont journées entières sans pointage (jours)", "Dont journées entières sans pointage (heures)", "Retards (nombre)", "Retards (minutes, information : à ne pas ajouter à l'absence)", "Départs avant l'heure (nombre)", "Départs avant l'heure (minutes, information : à ne pas ajouter à l'absence)", "Heures en plus", "Heures sup notées au planning", "Extra non fait (heures)", "Hors planning (heures)", "Congés (jours)", "Congés (heures)", "Maladie (jours)", "Maladie (heures)", "À vérifier (jours)", "À vérifier (heures)", "Définitif", "Remarques"];
    const lines = report.people.map((person) => {
      const t = person.totals;
      const fixed = closure ? "Oui (mois clôturé)" : !current && t.toCheck === 0 && !unlinkedPunched ? "Oui" : "Non";
      if (!person.tracked) return [person.name, person.status, "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", t.congeDays, hoursDecimal(t.conge), t.maladieDays, hoursDecimal(t.maladie), "", "", closure ? "Oui (mois clôturé)" : "", REASON[person.reason]];
      return [person.name, person.status, frDate(person.start < `${report.month}-01` ? `${report.month}-01` : person.start), frDate(report.until), t.plannedDays, hoursDecimal(t.planned), hoursDecimal(t.worked), hoursDecimal(t.absence), t.absence, t.absentDays, hoursDecimal(t.absentFull), t.lateCount, t.late, t.earlyCount, t.early, hoursDecimal(t.extra), hoursDecimal(t.sup), hoursDecimal(t.missedExtra), hoursDecimal(t.offPlan), t.congeDays, hoursDecimal(t.conge), t.maladieDays, hoursDecimal(t.maladie), t.toCheck, hoursDecimal(t.toCheckPlanned), fixed, ""];
    });
    download(`pointages-absences-${report.month}.csv`, [header, ...lines]);
  };
  const exportDetail = () => {
    const header = ["Personne", "Date", "Jour", "État", "Prévu", "Heures prévues", "Pointages", "Temps pointé", "Pause retirée (minutes)", "Heures faites", "Absence", "En plus", "Hors planning", "Retard (minutes)", "Départ avant l'heure (minutes)", "Remarques"];
    const lines = report.people.flatMap((person) =>
      [...person.days].reverse().map((day) => [person.name, frDate(day.date), WEEKDAYS_LONG[utc(day.date).getUTCDay()], STATE_LABEL[day.state], day.plannedLabel, day.counted ? hoursDecimal(day.planned) : "", day.punches.map((punch) => `${punch.kind === "in" ? "Arrivée" : "Départ"} ${parisClock(punch.at)}${punch.by ? " (corrigé)" : ""}`).join(" ; "), day.punches.length ? hoursDecimal(day.gross) : "", day.counted && day.state !== "averifier" ? day.pause : "", day.counted && day.state !== "averifier" ? hoursDecimal(day.worked) : "", day.counted && day.state !== "averifier" ? hoursDecimal(day.absence) : "", day.counted && day.state !== "averifier" ? hoursDecimal(day.extra) : "", day.counted ? hoursDecimal(day.offPlan) : "", day.counted && day.state !== "averifier" ? day.late : "", day.counted && day.state !== "averifier" ? day.early : "", notes(day).join(" · ")]),
    );
    download(`pointages-detail-${report.month}.csv`, [header, ...lines]);
  };

  const history = who ? report.history.filter((line) => (who === "non-relie" ? line.employeeId === null : String(line.employeeId) === who)) : report.history;
  const historyDays = [...new Set(history.map((line) => line.day))];

  const row = (person: PersonRow) => (
    <tr key={person.id} data-personne={person.name} className={`border-b border-slate-100 ${open === person.id ? "bg-slate-50" : ""}`}>
      <th scope="row" className={`sticky left-0 z-[1] px-2 py-2.5 text-left font-normal sm:px-3 ${open === person.id ? "bg-slate-50" : "bg-white"}`}>
        <button type="button" data-ouvrir-detail onClick={() => setOpen(open === person.id ? 0 : person.id)} aria-expanded={open === person.id} className="inline-flex items-center gap-2 text-left">
          <ChevronDown size={15} className={`no-print shrink-0 text-slate-400 transition ${open === person.id ? "rotate-180" : ""}`} />
          <span>
            <span className="whitespace-nowrap">
              <span className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ background: person.color, printColorAdjust: "exact" }} />
              <span className="font-semibold text-slate-900">{person.name}</span>
            </span>
            <span className="block w-[7rem] text-[11px] leading-tight text-slate-500 sm:w-auto sm:whitespace-nowrap">{person.tracked ? person.status : REASON_SHORT[person.reason]}</span>
          </span>
        </button>
      </th>
      {COLUMNS.map(([key]) => {
        const leave = key === "congeDays" || key === "maladieDays";
        const strong = key === "absence" && person.totals.absence > 0;
        const warn = key === "toCheck" && person.totals.toCheck > 0;
        return (
          <td key={key} data-col={key} className={`tabular whitespace-nowrap px-2 py-2.5 text-right sm:px-3 ${strong ? "text-base font-semibold text-rose-700" : warn ? "font-semibold text-amber-700" : key === "worked" || key === "planned" ? "text-slate-900" : "text-slate-700"}`}>
            {person.tracked || leave ? cell(person.totals, key) : "—"}
          </td>
        );
      })}
    </tr>
  );
  const detailRow = (person: PersonRow) =>
    open === person.id ? (
      <tr key={`detail-${person.id}`}>
        <td colSpan={COLUMNS.length + 1} className="p-0">
          {/* Le détail garde la largeur de l'écran, même quand le tableau est plus large et défile (téléphone). */}
          <div className="sticky left-0 w-[100cqw]">
            <PersonDetail key={`${person.id}|${person.chosen}|${person.start}|${person.days.find((day) => day.check === "depart")?.date ?? ""}`} person={person} report={report} direction={canEdit} run={run} pending={pending} issuesOnly={issuesOnly} setIssuesOnly={setIssuesOnly} />
          </div>
        </td>
      </tr>
    ) : null;

  return (
    <div data-planning data-pointages-absences>
      <div className="no-print mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          {report.month > "2026-12" ? (
            <Link href={`/planning/pointages?mois=${shiftMonth(report.month, -1)}`} data-mois-precedent aria-label="Mois précédent" className={`${buttonSecondary} px-2.5`}>
              <ChevronLeft size={18} />
            </Link>
          ) : null}
          <Link href="/planning/pointages" className={buttonSecondary}>
            Ce mois-ci
          </Link>
          {!current ? (
            <Link href={`/planning/pointages?mois=${shiftMonth(report.month, 1)}`} data-mois-suivant aria-label="Mois suivant" className={`${buttonSecondary} px-2.5`}>
              <ChevronRight size={18} />
            </Link>
          ) : null}
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <button type="button" data-export-paie onClick={exportPay} disabled={report.people.length === 0} className={buttonSecondary} title="Une ligne par personne, pour préparer les salaires (CSV, lisible par Excel)">
            <Download size={16} /> Exporter pour la paie
          </button>
          <button type="button" data-export-detail onClick={exportDetail} disabled={report.people.length === 0} className={buttonSecondary} title="Une ligne par personne et par jour">
            <Download size={16} /> Détail par jour
          </button>
          <button type="button" onClick={() => window.print()} className={buttonSecondary}>
            <Printer size={16} /> Imprimer
          </button>
        </div>
      </div>

      <h2 className="mb-3 text-lg font-semibold text-slate-900">
        <span data-mois>{cap(monthLabel(report.month))}</span>
        <span data-compte-jusqu className="ml-2 text-sm font-normal text-slate-500">
          {closure
            ? `mois clôturé le ${frDate(parisDay(closure.at))}${closure.by ? ` par ${closure.by}` : ""} : chiffres figés`
            : report.until && report.trackedCount > 0
              ? current
                ? `compté jusqu'à hier soir (${dayLabel(report.until)}) : aujourd'hui n'est pas encore compté`
                : `mois entier${definitive ? "" : " · chiffres pas encore définitifs"}`
              : current
                ? started
                  ? "rien n'est encore compté ce mois-ci : la journée d'aujourd'hui sera comptée demain"
                  : "rien n'est encore compté : pour chaque personne, le comptage commence le lendemain de son premier pointage"
                : "aucun jour compté ce mois-là"}
        </span>
      </h2>

      {/* Ce qu'il faut régler avant de lire les chiffres. */}
      <div className="no-print space-y-2">
        {closure ? (
          <div data-mois-cloture className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
            <Lock size={16} className="shrink-0 text-slate-500" />
            <span className="min-w-0 flex-1 basis-60">
              <strong className="text-slate-900">Mois clôturé.</strong> Ses chiffres sont figés : ils ne bougent plus, même si le planning ou un pointage change. Pour corriger quelque chose, rouvrez le mois.
            </span>
            {direction ? (
              <button type="button" data-rouvrir disabled={pending} onClick={reopen} className={buttonSecondary}>
                <LockOpen size={16} /> Rouvrir le mois
              </button>
            ) : null}
          </div>
        ) : null}
        {closure && closure.changes.length > 0 ? (
          <div data-cloture-ecarts className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <TriangleAlert size={16} className="shrink-0" />
            <span className="min-w-0 flex-1 basis-60">
              <strong>Depuis la clôture, le planning ou des pointages ont changé.</strong> {closure.changes.slice(0, 6).join(" ; ")}
              {closure.changes.length > 6 ? ` ; et ${plural(closure.changes.length - 6, "autre personne", "autres personnes")}` : ""}. Les chiffres affichés restent ceux de la clôture.
            </span>
            {direction ? (
              <button type="button" data-recloturer disabled={pending} onClick={() => close(true)} className={buttonSecondary}>
                <Lock size={16} /> Clôturer à nouveau
              </button>
            ) : null}
          </div>
        ) : null}
        {!closure && report.finished && direction ? (
          <div data-a-cloturer className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
            <LockOpen size={16} className="shrink-0 text-slate-500" />
            <span className="min-w-0 flex-1 basis-60">
              Ce mois est terminé. Une fois la paie préparée, <strong className="text-slate-900">clôturez-le</strong> : ses chiffres ne bougeront plus, même si vous changez le planning ensuite.
            </span>
            <button type="button" data-cloturer disabled={pending} onClick={() => close(false)} className={buttonSecondary}>
              <Lock size={16} /> Clôturer le mois
            </button>
          </div>
        ) : null}
        {unlinked.length > 0 ? (
          <div data-a-relier className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <p className="flex items-start gap-2 font-medium">
              <Link2 size={16} className="mt-0.5 shrink-0" />
              {plural(unlinked.length, "compte a pointé sans être relié", "comptes ont pointé sans être reliés")} à une personne du planning. Tant qu&apos;un compte n&apos;est pas relié, ses heures ne sont comptées pour personne.
            </p>
            {direction ? (
              <>
                <ul className="mt-2 space-y-1.5">
                  {unlinked.map((account) => (
                    <li key={account.who} data-compte-a-relier={account.name} className="flex flex-wrap items-center gap-2">
                      <span className="min-w-[10rem] flex-1 basis-40">
                        <span className="font-semibold">{account.name}</span>
                        {account.who.includes("@") && account.who !== account.name ? <span className="block text-xs text-amber-900/80">{account.who}</span> : null}
                      </span>
                      <select aria-label={`Personne du planning pour le compte ${account.name}`} className={`${inputClass} w-auto min-w-[14rem] flex-1 basis-56`} value={choice(account)} onChange={(e) => setChoices({ ...choices, [account.who]: e.target.value })}>
                        <option value="">Choisir la personne…</option>
                        {employeeOptions.map((employee) => (
                          <option key={employee.id} value={employee.id}>
                            {employee.name}
                            {account.suggestion === employee.id ? " (proposé)" : ""}
                          </option>
                        ))}
                        <option value="0">Ne fait pas partie du planning</option>
                      </select>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  data-relier
                  disabled={pending || unlinked.every((account) => choice(account) === "")}
                  // Une fois reliés, les choix sont oubliés : un compte qui reviendrait ici repart de zéro.
                  onClick={() => run(() => linkAccounts(unlinked.filter((account) => choice(account) !== "").map((account) => ({ who: account.who, employeeId: Number(choice(account)) }))), "Comptes reliés", () => setChoices({}))}
                  className={`${buttonPrimary} mt-3`}
                >
                  {pending ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Relier
                </button>
              </>
            ) : (
              <p className="mt-1 text-xs">C&apos;est la Direction qui relie les comptes.</p>
            )}
          </div>
        ) : null}
        {report.nobody.map((date) => (
          <div key={date} data-personne-na-pointe={date} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <CalendarOff size={16} className="shrink-0" />
            <span className="min-w-0 flex-1 basis-60">
              <strong>{cap(dayLong(date))}</strong> : personne n&apos;a scanné le QR code. Aucune absence n&apos;est comptée ce jour-là tant que ce n&apos;est pas réglé. Le magasin était fermé ?
            </span>
            {canEdit ? (
              <span className="flex flex-wrap gap-2">
                <button type="button" data-magasin-ferme disabled={pending} onClick={() => run(() => setClosedDay({ date, closed: true }), "Jour noté « magasin fermé »")} className={buttonSecondary}>
                  Oui, magasin fermé
                </button>
                <button type="button" data-magasin-ouvert disabled={pending} title="Ceux qui n'ont aucun pointage ce jour-là seront comptés absents" onClick={() => run(() => setOpenDay({ date, open: true }), "Magasin noté ouvert : ceux qui n'ont pas pointé sont comptés absents")} className={buttonSecondary}>
                  Non, il était ouvert
                </button>
              </span>
            ) : null}
          </div>
        ))}
        {total.toCheck > 0 ? (
          <p data-a-verifier className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            <TriangleAlert size={16} className="mt-0.5 shrink-0" />
            <span>
              <strong>{plural(total.toCheck, "journée")} à vérifier</strong> ({hoursText(total.toCheckPlanned, "0h")} prévues) : elles ne sont comptées ni en heures faites ni en absence tant qu&apos;elles ne sont pas corrigées. {closure ? "Pour les corriger, rouvrez le mois." : "Ouvrez la personne concernée, puis ajoutez le pointage qui manque."}
            </span>
          </p>
        ) : null}
        {silent.map((person) => (
          <p key={person.id} data-ne-pointe-plus={person.name} className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
            <TriangleAlert size={16} className="mt-0.5 shrink-0 text-amber-600" />
            <span>
              <strong>{person.name}</strong> n&apos;a plus pointé depuis le {frDate(person.streakFrom)} ({plural(person.streak, "jour prévu", "jours prévus")} de suite). Si c&apos;est un congé ou une maladie, notez-le au planning : ce ne sera plus compté en absence.
            </span>
          </p>
        ))}
      </div>

      <div className="my-4 grid grid-cols-2 gap-2 lg:grid-cols-3 xl:grid-cols-6">
        <Tile id="absence" label="Heures d'absence" value={none ? "—" : hoursText(total.absence, "0h00")} hint={none ? noneHint : total.absentDays ? `dont ${plural(total.absentDays, "journée entière", "journées entières")} sans pointage` : "aucune journée entière"} />
        <Tile id="faites" label="Heures faites" value={none ? "—" : hoursText(total.worked, "0h00")} hint={none ? noneHint : `sur ${hoursText(total.planned, "0h00")} prévues · ${plural(report.trackedCount, "personne suivie", "personnes suivies")}`} />
        <Tile id="enplus" label="Heures en plus" value={none ? "—" : hoursText(total.extra, "0h00")} hint={total.offPlan ? `et ${hoursText(total.offPlan)} hors planning, à part` : "au-delà des heures prévues"} />
        <Tile id="retards" label="Retards" value={none ? "—" : String(total.lateCount)} hint={total.lateCount ? `${minutesText(total.late)} en tout` : "plus de 5 minutes"} />
        <Tile id="conges" label="Congés · maladie" value={`${leaveTotal.congeDays} j · ${leaveTotal.maladieDays} j`} hint={`${hoursText(leaveTotal.conge, "0h")} et ${hoursText(leaveTotal.maladie, "0h")}`} />
        <Tile id="averifier" label="À vérifier" value={none ? "—" : String(total.toCheck)} hint={none ? "rien à vérifier pour l'instant" : total.toCheck ? "journées non comptées en attendant" : "tout est complet"} warn={total.toCheck > 0} />
      </div>

      <div className="no-print mb-4">
        <span className="inline-flex overflow-hidden rounded-lg border border-slate-200 text-sm font-semibold" role="group" aria-label="Affichage">
          {(
            [
              ["personnes", "Par personne"],
              ["historique", "Historique des pointages"],
              ...(direction ? ([["comptes", "Comptes et fermetures"]] as const) : []),
            ] as const
          ).map(([key, label]) => (
            <button key={key} type="button" data-onglet={key} aria-pressed={tab === key} onClick={() => setTab(key)} className={`px-3 py-2 transition sm:px-4 ${tab === key ? "bg-black text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}>
              {label}
            </button>
          ))}
        </span>
      </div>

      {tab === "personnes" ? (
        <>
          <Card className="overflow-x-auto [container-type:inline-size]">
            <CardHeader title="Par personne" hint="Cliquez sur une personne pour voir ses jours ; sur un titre de colonne pour trier" />
            <table data-tableau-absences className="mt-3 w-full border-collapse text-sm">
              <thead>
                <tr className="border-y border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th scope="col" className="sticky left-0 z-[1] bg-slate-50 px-2 py-2 text-left font-medium sm:px-3">
                    <button type="button" onClick={() => sortBy("name")} className="inline-flex items-center gap-1 hover:text-slate-900">
                      Personne {arrow("name")}
                    </button>
                  </th>
                  {COLUMNS.map(([key, label, hint]) => (
                    <th key={key} scope="col" className="px-2 py-2 text-right font-medium sm:px-3" title={hint} aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                      <button type="button" onClick={() => sortBy(key)} className="inline-flex items-center gap-1 hover:text-slate-900">
                        {label} {arrow(key)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.people.length === 0 ? (
                  <tr>
                    <td colSpan={COLUMNS.length + 1} className="px-4 py-10 text-center text-slate-500">
                      Personne au planning ce mois-ci.
                    </td>
                  </tr>
                ) : null}
                {tracked.flatMap((person) => [row(person), detailRow(person)])}
                {untracked.length > 0 ? (
                  <tr data-sans-pointage className="border-y border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <td colSpan={COLUMNS.length + 1} className="px-3 py-2">
                      Sans pointage compté ce mois-ci : absence non calculée (« — » ne veut pas dire zéro)
                    </td>
                  </tr>
                ) : null}
                {untracked.flatMap((person) => [row(person), detailRow(person)])}
              </tbody>
              {tracked.length > 1 ? (
                <tfoot>
                  <tr data-total className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                    <th scope="row" className="sticky left-0 z-[1] bg-slate-50 px-2 py-2.5 text-left sm:px-3">
                      Total
                    </th>
                    {COLUMNS.map(([key]) => (
                      <td key={key} data-col={key} className="tabular whitespace-nowrap px-2 py-2.5 text-right sm:px-3">
                        {cell(key === "congeDays" || key === "maladieDays" ? leaveTotal : total, key)}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </Card>
          <details data-regles className="mt-4 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
            <summary className="cursor-pointer font-medium text-slate-900">Comment c&apos;est calculé ?</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] leading-relaxed">
              <li>Le planning dit ce qui était prévu, le pointage dit ce qui a été fait. <strong>Heures d&apos;absence = heures prévues − heures faites</strong>, jour par jour.</li>
              <li>Un jour prévu <strong>sans aucun pointage</strong> est compté absent en entier. Si la personne était là et a oublié de pointer, ouvrez-la et cliquez « Il était là ».</li>
              <li><strong>Pause</strong> : la pause prévue au planning est retirée même si elle n&apos;a pas été pointée (exemple : 10h–19h avec 1 h de pause = 8 h, pas 9 h). Elle n&apos;est retirée que sur le temps de présence au-delà de 6 heures (pour une petite journée : au-delà de ses heures prévues moins la pause).</li>
              <li><strong>5 minutes de tolérance</strong> par jour : un écart de 5 minutes ou moins n&apos;est pas compté. Au-delà, tout l&apos;écart compte.</li>
              <li><strong>Retards et départs avant l&apos;heure</strong> expliquent l&apos;absence : quand ils ne sont pas rattrapés, leurs minutes y sont déjà. Ne les ajoutez jamais.</li>
              <li><strong>Congé et maladie</strong> notés au planning ne sont jamais une absence : ils sont comptés à part. Pensez à les noter au planning, sinon le jour est compté absent.</li>
              <li><strong>À vérifier</strong> (départ non pointé, pointages à revoir, jour où personne n&apos;a scanné) : rien n&apos;est compté tant que ce n&apos;est pas corrigé.</li>
              <li><strong>Jour où personne n&apos;a scanné le QR code</strong> : dites si le magasin était fermé (personne n&apos;est attendu) ou ouvert (ceux qui n&apos;ont pas pointé sont comptés absents). Une journée saisie à la main ne compte pas comme un scan.</li>
              <li>Les heures pointées <strong>un jour de repos ou un jour où le magasin est noté fermé</strong> sont comptées à part (« hors planning »).</li>
              <li>On ne compte rien à une personne avant le lendemain de son premier pointage, ni aujourd&apos;hui (la journée n&apos;est pas finie).</li>
              <li>Les heures prévues suivent le planning d&apos;aujourd&apos;hui : changer une semaine type change aussi les mois passés. <strong>Une fois la paie préparée, clôturez le mois</strong> (bouton en haut de la page, quand le mois est terminé) : ses chiffres sont figés. Gardez aussi le fichier exporté.</li>
            </ul>
          </details>
        </>
      ) : null}

      {tab === "historique" ? (
        <Card>
          <div className="flex flex-wrap items-end justify-between gap-3 px-4 pt-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Historique des pointages</h2>
              <p className="mt-0.5 text-xs text-slate-500">{plural(history.length, "pointage")} · du plus récent au plus ancien. Un pointage retiré n&apos;apparaît plus ici ; sa trace est dans le Journal.</p>
            </div>
            <div className="no-print w-full sm:w-64">
              <select data-filtre-historique aria-label="Filtrer par personne" className={inputClass} value={who} onChange={(e) => setWho(e.target.value)}>
                <option value="">Tout le monde</option>
                {report.people.filter((person) => person.accounts.length > 0).map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
                <option value="non-relie">Comptes non reliés</option>
              </select>
            </div>
          </div>
          {history.length === 0 ? <p className="px-4 py-10 text-center text-sm text-slate-500">Aucun pointage ce mois-ci.</p> : null}
          <div data-historique className="mt-3">
            {historyDays.map((day) => (
              <section key={day} data-historique-jour={day}>
                <h3 className="border-y border-slate-200 bg-slate-50 px-4 py-1.5 text-xs font-semibold text-slate-700">{cap(dayLong(day))}</h3>
                <ul className="divide-y divide-slate-100">
                  {history.filter((line) => line.day === day).map((line) => (
                    <li key={line.id} data-historique-ligne className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
                      <span className="tabular w-12 shrink-0 font-semibold text-slate-900">{line.time}</span>
                      <span className={`inline-flex w-24 shrink-0 items-center gap-1 text-xs font-medium ${line.kind === "in" ? "text-emerald-700" : "text-slate-600"}`}>
                        {line.kind === "in" ? <LogIn size={13} /> : <LogOut size={13} />} {line.kind === "in" ? "Arrivée" : "Départ"}
                      </span>
                      <span className="min-w-0 flex-1 basis-40">
                        <span className="font-medium text-slate-900">{line.person || line.account}</span>{" "}
                        {line.person && line.person !== line.account ? <span className="text-xs text-slate-500">· compte {line.account}</span> : null}
                        {line.employeeId === null ? <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">non relié</span> : null}
                        {line.employeeId === 0 ? <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">hors planning</span> : null}
                      </span>
                      <span className="text-xs text-slate-500">{line.by ? `Ajouté à la main par ${line.by}` : "Scanné"}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </Card>
      ) : null}

      {tab === "comptes" && direction ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="overflow-x-auto lg:col-span-2">
            <CardHeader title="Comptes qui pointent" hint="À quelle personne du planning appartient chaque compte. Rien n'est relié tout seul : c'est vous qui validez." />
            <table data-comptes className="mt-3 w-full min-w-[640px] border-collapse text-sm">
              <thead>
                <tr className="border-y border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th scope="col" className="px-4 py-2 text-left font-medium">Compte</th>
                  <th scope="col" className="px-3 py-2 text-left font-medium">Personne du planning</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">Premier pointage</th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">Ce mois-ci</th>
                </tr>
              </thead>
              <tbody>
                {report.accounts.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                      Personne n&apos;a encore pointé.
                    </td>
                  </tr>
                ) : null}
                {report.accounts.map((account) => (
                  <tr key={account.who} data-compte={account.name} className="border-b border-slate-100">
                    <th scope="row" className="px-4 py-2.5 text-left font-normal">
                      <span className="font-semibold text-slate-900">{account.name}</span>
                      {account.who.includes("@") && account.who !== account.name ? <span className="block text-xs text-slate-500">{account.who}</span> : null}
                      {account.manual ? <span className="block text-xs text-slate-500">pointages saisis à la main</span> : null}
                    </th>
                    <td className="px-3 py-2.5">
                      {account.manual ? (
                        <span className="text-slate-700">{report.employees.find((employee) => employee.id === account.employeeId)?.name ?? "Personne retirée du planning"}</span>
                      ) : (
                        <select
                          data-lien
                          aria-label={`Personne du planning pour le compte ${account.name}`}
                          className={inputClass}
                          disabled={pending}
                          value={account.employeeId === null ? "" : String(account.employeeId)}
                          onChange={(e) => run(() => linkAccounts([{ who: account.who, employeeId: e.target.value === "" ? -1 : Number(e.target.value) }]), e.target.value === "" ? "Compte délié" : "Compte relié")}
                        >
                          <option value="">Pas relié</option>
                          {report.employees
                            .filter((employee) => employee.active || employee.id === account.employeeId)
                            .map((employee) => (
                              <option key={employee.id} value={employee.id}>
                                {employee.name}
                              </option>
                            ))}
                          <option value="0">Ne fait pas partie du planning</option>
                        </select>
                      )}
                    </td>
                    <td className="tabular whitespace-nowrap px-3 py-2.5 text-right text-slate-700">{account.first ? frDate(account.first) : "—"}</td>
                    <td className="tabular whitespace-nowrap px-4 py-2.5 text-right text-slate-700">{account.punches ? `${plural(account.punches, "pointage")} · ${hoursText(account.minutes, "0h00")}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <Card>
            <CardHeader title="Jours de fermeture" hint="Un jour où le magasin était fermé : personne n'est attendu, aucune absence n'est comptée." />
            <ul data-fermetures className="mt-3 divide-y divide-slate-100 border-y border-slate-100">
              {report.closed.length === 0 && report.opened.length === 0 ? <li className="px-5 py-3 text-sm text-slate-500">Aucun jour de fermeture ce mois-ci.</li> : null}
              {report.opened.map((date) => (
                <li key={`ouvert-${date}`} data-ouverture={date} className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm">
                  <span className="text-slate-900">
                    {cap(dayLong(date))} <span className="block text-xs text-slate-500">noté ouvert : personne n&apos;avait scanné</span>
                  </span>
                  {canEdit ? (
                    <button type="button" disabled={pending} onClick={() => run(() => setOpenDay({ date, open: false }), "Réglage retiré")} className="text-xs font-medium text-slate-600 underline hover:text-slate-900">
                      Retirer
                    </button>
                  ) : null}
                </li>
              ))}
              {report.closed.map((date) => (
                <li key={date} data-fermeture={date} className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm">
                  <span className="text-slate-900">{cap(dayLong(date))}</span>
                  {canEdit ? (
                    <button type="button" disabled={pending} onClick={() => run(() => setClosedDay({ date, closed: false }), "Jour rouvert")} className="text-xs font-medium text-slate-600 underline hover:text-slate-900">
                      Retirer
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
            {canEdit ? null : <p className="px-5 py-4 text-xs text-slate-500">Mois clôturé : rouvrez-le pour changer les jours de fermeture.</p>}
            <form
              data-ajout-fermeture
              hidden={!canEdit}
              className={canEdit ? "flex flex-wrap items-end gap-2 px-5 py-4" : "hidden"}
              onSubmit={(e) => {
                e.preventDefault();
                if (closing) run(() => setClosedDay({ date: closing, closed: true }), "Jour noté « magasin fermé »");
              }}
            >
              <label className="min-w-0 flex-1 text-xs text-slate-600">
                Ajouter un jour (férié, fermeture)
                <input type="date" className={`${inputClass} mt-1`} value={closing} min={bounds.min} max={bounds.max} onChange={(e) => setClosing(e.target.value)} required />
              </label>
              <button type="submit" disabled={pending || !closing} className={buttonSecondary}>
                <Plus size={16} /> Ajouter
              </button>
            </form>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
