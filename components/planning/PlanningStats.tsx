"use client";

import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Loader2, Printer } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { addDays, addMonths, endOfMonth, formatDuration, formatMonth, formatShort, isISODate, isoWeekNumber, makeResolver, personStats, rangeDays, startOfMonth, startOfWeek, statusLabel, todayISO, type PersonStats, type PlanningState, type Tag } from "@/lib/planning/logic";
import { Card, CardHeader, buttonSecondary } from "../ui";
import { inputClass } from "../orders/bits";

type Mode = "semaine" | "mois" | "annee" | "libre";
const MODES: [Mode, string][] = [
  ["semaine", "Semaine"],
  ["mois", "Mois"],
  ["annee", "Année"],
  ["libre", "Dates au choix"],
];

type SortKey = "name" | "hoursD" | "hoursB" | "supD" | "supB" | "untagged" | "minutes" | "workedDays" | "weeklyAverage" | "gap" | "repos" | "conge" | "maladie" | "ecole" | "formation" | "sundays" | "extraMinutes" | "longestDay" | "overrides";
const COLUMNS: [SortKey, string, string][] = [
  ["minutes", "Heures travaillées", "Travail et extras, pauses déduites"],
  ["hoursD", "Heures D", "Heures des journées étiquetées D, heures supplémentaires D comprises"],
  ["hoursB", "Heures B", "Heures des journées étiquetées B, heures supplémentaires B comprises"],
  ["supD", "Dont sup D", "Heures supplémentaires étiquetées D (déjà comptées dans les heures D)"],
  ["supB", "Dont sup B", "Heures supplémentaires étiquetées B (déjà comptées dans les heures B)"],
  ["untagged", "Sans étiquette", "Heures travaillées sans étiquette D ou B"],
  ["workedDays", "Jours travaillés", "Jours avec une présence"],
  ["weeklyAverage", "Moyenne / semaine", "Heures travaillées ramenées à une semaine"],
  ["gap", "Écart au contrat", "Heures travaillées moins les heures du contrat sur la période"],
  ["extraMinutes", "Dont extras", "Heures des journées « Extra »"],
  ["longestDay", "Plus longue journée", ""],
  ["sundays", "Dimanches", "Dimanches travaillés"],
  ["repos", "Repos", "Jours de repos"],
  ["conge", "Congés", "Jours de congé"],
  ["maladie", "Maladie", "Jours de maladie"],
  ["ecole", "École", "Jours d'école"],
  ["formation", "Formation", "Jours de formation"],
  ["overrides", "Changements", "Journées différentes de la semaine type"],
];
/** Colonnes de la vue « Statistiques D » ou « Statistiques B » : tout y est compté pour cette seule étiquette. */
const tagColumns = (tag: Tag): [SortKey, string, string][] => [
  ["minutes", `Heures ${tag}`, `Heures étiquetées ${tag}, heures supplémentaires ${tag} comprises, pauses déduites`],
  [tag === "D" ? "supD" : "supB", `Dont heures sup ${tag}`, `Heures supplémentaires étiquetées ${tag} (déjà comptées dans les heures ${tag})`],
  ["workedDays", `Jours ${tag}`, `Jours avec des heures ${tag}`],
  ["weeklyAverage", "Moyenne / semaine", `Heures ${tag} ramenées à une semaine`],
  ["extraMinutes", "Dont extras", `Heures ${tag} des journées « Extra »`],
  ["longestDay", "Plus longue journée", ""],
  ["sundays", "Dimanches", `Dimanches avec des heures ${tag}`],
];
const VIEWS: ["" | Tag, string][] = [
  ["", "Tout"],
  ["D", "Statistiques D"],
  ["B", "Statistiques B"],
];
const DAY_KEYS = ["repos", "conge", "maladie", "ecole", "formation"] as const;

function value(row: PersonStats, key: SortKey): number | string {
  if (key === "name") return row.employee.name;
  if (key === "gap") return row.gap ?? -Infinity;
  if ((DAY_KEYS as readonly string[]).includes(key)) return row.days[key as (typeof DAY_KEYS)[number]];
  return row[key as "minutes"];
}

const hours = (minutes: number) => (minutes ? formatDuration(minutes) : "—");
const count = (n: number) => (n ? String(n) : "—");

/** Une case du tableau, d'après sa colonne. */
function StatCell({ row, column, max }: { row: PersonStats; column: SortKey; max: number }) {
  const plain = "tabular px-3 py-2.5 text-right text-slate-700";
  if (column === "minutes")
    return (
      <td data-heures className="px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span className="tabular w-16 shrink-0 text-base font-semibold text-slate-900">{formatDuration(row.minutes)}</span>
          <span className="h-2 w-40 overflow-hidden rounded-full bg-slate-100">
            <span className="block h-full rounded-full bg-slate-800" style={{ width: `${(row.minutes / max) * 100}%`, printColorAdjust: "exact" }} />
          </span>
        </div>
      </td>
    );
  if (column === "hoursD" || column === "hoursB") return <td data-heures-etiquette={column === "hoursD" ? "D" : "B"} className="tabular px-3 py-2.5 text-right font-semibold text-slate-900">{hours(row[column])}</td>;
  if (column === "untagged") return <td className={`tabular px-3 py-2.5 text-right ${row.untagged && (row.hoursD || row.hoursB) ? "text-amber-700" : "text-slate-700"}`}>{hours(row.untagged)}</td>;
  if (column === "workedDays") return <td className="tabular px-3 py-2.5 text-right text-slate-900">{count(row.workedDays)}</td>;
  if (column === "weeklyAverage") return <td className="tabular px-3 py-2.5 text-right text-slate-900">{hours(row.weeklyAverage)}</td>;
  if (column === "gap")
    return (
      <td data-ecart className="tabular whitespace-nowrap px-3 py-2.5 text-right" title={row.expectedMinutes == null ? "Pas d'heures de contrat renseignées dans la fiche" : `Contrat sur la période : ${formatDuration(row.expectedMinutes)}`}>
        {row.gap == null ? (
          <span className="text-slate-300">—</span>
        ) : (
          <span className={`font-semibold ${Math.abs(row.gap) < 60 ? "text-slate-700" : row.gap > 0 ? "text-rose-700" : "text-amber-700"}`}>
            {row.gap > 0 ? "+" : ""}
            {formatDuration(row.gap)}
          </span>
        )}
      </td>
    );
  if (column === "longestDay") return <td className={`tabular px-3 py-2.5 text-right ${row.longestDay > 600 ? "font-semibold text-rose-700" : "text-slate-700"}`}>{hours(row.longestDay)}</td>;
  if (column === "supD" || column === "supB" || column === "extraMinutes") return <td className={plain}>{hours(row[column])}</td>;
  if (column === "sundays" || column === "overrides") return <td className={plain}>{count(row[column])}</td>;
  if (column === "name") return null;
  return <td className={plain}>{count(row.days[column])}</td>;
}

function Tile({ label, value: shown, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="tabular mt-1 text-2xl font-semibold text-slate-900">{shown}</div>
      <div className="mt-0.5 text-xs text-slate-500">{hint}</div>
    </div>
  );
}

export default function PlanningStats() {
  const [today, setToday] = useState("");
  const [mode, setMode] = useState<Mode>("mois");
  const [anchor, setAnchor] = useState("");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const [pole, setPole] = useState(0);
  /** Vue : tout, ou seulement les heures D, ou seulement les heures B. */
  const [only, setOnly] = useState<"" | Tag>("");
  const [state, setState] = useState<PlanningState | null>(null);
  const [failure, setFailure] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "minutes", dir: -1 });

  useEffect(() => {
    const now = todayISO();
    setToday(now);
    setAnchor(now);
    setCustom({ from: startOfMonth(now), to: now });
  }, []);

  const period = useMemo(() => {
    if (!anchor) return null;
    if (mode === "semaine") return { from: startOfWeek(anchor), to: addDays(startOfWeek(anchor), 6), label: `Semaine ${isoWeekNumber(anchor)} · du ${formatShort(startOfWeek(anchor))} au ${formatShort(addDays(startOfWeek(anchor), 6))}` };
    if (mode === "mois") return { from: startOfMonth(anchor), to: endOfMonth(anchor), label: formatMonth(anchor) };
    if (mode === "annee") return { from: `${anchor.slice(0, 4)}-01-01`, to: `${anchor.slice(0, 4)}-12-31`, label: `Année ${anchor.slice(0, 4)}` };
    if (!isISODate(custom.from) || !isISODate(custom.to) || custom.to < custom.from) return null;
    return { from: custom.from, to: custom.to, label: `Du ${formatShort(custom.from)} au ${formatShort(custom.to)}` };
  }, [mode, anchor, custom]);

  const from = period?.from;
  const to = period?.to;
  useEffect(() => {
    if (!from || !to) return;
    let alive = true;
    setFailure("");
    fetch(`/api/planning/state?from=${from}&to=${to}`, { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body?.error ?? "Chargement impossible.");
        if (alive) setState(body as PlanningState);
      })
      .catch((error) => alive && setFailure(error instanceof Error ? error.message : "Chargement impossible."));
    return () => {
      alive = false;
    };
  }, [from, to]);

  const days = useMemo(() => (from && to ? rangeDays(from, to) : []), [from, to]);
  const everyone = useMemo(() => {
    if (!state) return [];
    const resolve = makeResolver(state);
    return state.employees.filter((employee) => employee.active && (!pole || employee.pole_id === pole)).map((employee) => personStats(employee, resolve, days, only || undefined)).filter((row) => row.countedDays > 0);
  }, [state, days, pole, only]);
  const rows = useMemo(() => {
    // Vue D ou B : seulement les personnes qui ont des heures de cette étiquette.
    const list = everyone.filter((row) => !only || row.minutes > 0);
    return list.sort((a, b) => {
      const x = value(a, sort.key);
      const y = value(b, sort.key);
      return (typeof x === "string" || typeof y === "string" ? String(x).localeCompare(String(y), "fr") : x - y) * sort.dir || a.employee.position - b.employee.position;
    });
  }, [everyone, only, sort]);

  if (!anchor) return null;

  const step = (dir: number) => setAnchor(mode === "semaine" ? addDays(anchor, 7 * dir) : mode === "mois" ? addMonths(anchor, dir) : `${Number(anchor.slice(0, 4)) + dir}-${anchor.slice(5)}`);
  const total = rows.reduce((sum, row) => sum + row.minutes, 0);
  const workedDays = rows.reduce((sum, row) => sum + row.workedDays, 0);
  const sumOf = (key: "hoursD" | "hoursB" | "supD" | "supB" | "untagged" | "extraMinutes" | "sundays" | "overrides") => rows.reduce((sum, row) => sum + row[key], 0);
  const columns = only ? tagColumns(only) : COLUMNS;
  /** Toutes les heures travaillées de la période, toutes étiquettes confondues. */
  const allHours = everyone.reduce((sum, row) => sum + row.hoursD + row.hoursB + row.untagged, 0);
  const onlySup = only === "D" ? sumOf("supD") : sumOf("supB");
  const sick = rows.reduce((sum, row) => sum + row.days.maladie, 0);
  const leave = rows.reduce((sum, row) => sum + row.days.conge, 0);
  const max = Math.max(1, ...rows.map((row) => row.minutes));
  const poleName = (id: number) => state?.poles.find((p) => p.id === id)?.name ?? "";
  const future = Boolean(to && today && to > today);

  const download = () => {
    const cell = (text: string | number) => `"${String(text).replace(/"/g, '""')}"`;
    const decimal = (minutes: number) => (minutes / 60).toFixed(2).replace(".", ",");
    const header = only ? ["Personne", "Pôle", "Statut", `Heures ${only}`, `Dont heures sup ${only}`, `Jours avec des heures ${only}`, "Moyenne par semaine (h)", "Dont extras (h)", "Plus longue journée (h)", "Dimanches"] : ["Personne", "Pôle", "Statut", "Heures travaillées", "Heures D", "Heures B", "Dont heures sup D", "Dont heures sup B", "Heures sans étiquette", "Jours travaillés", "Moyenne par semaine (h)", "Contrat sur la période (h)", "Écart au contrat (h)", "Dont extras (h)", "Plus longue journée (h)", "Dimanches travaillés", "Repos", "Congés", "Maladie", "École", "Formation", "Changements"];
    const lines = rows.map((row) => only ? [row.employee.name, poleName(row.employee.pole_id), statusLabel(row.employee), decimal(row.minutes), decimal(only === "D" ? row.supD : row.supB), row.workedDays, decimal(row.weeklyAverage), decimal(row.extraMinutes), decimal(row.longestDay), row.sundays] : [row.employee.name, poleName(row.employee.pole_id), statusLabel(row.employee), decimal(row.minutes), decimal(row.hoursD), decimal(row.hoursB), decimal(row.supD), decimal(row.supB), decimal(row.untagged), row.workedDays, decimal(row.weeklyAverage), row.expectedMinutes == null ? "" : decimal(row.expectedMinutes), row.gap == null ? "" : decimal(row.gap), decimal(row.extraMinutes), decimal(row.longestDay), row.sundays, row.days.repos, row.days.conge, row.days.maladie, row.days.ecole, row.days.formation, row.overrides]);
    const blob = new Blob(["﻿" + [header, ...lines].map((line) => line.map(cell).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `statistiques-${only ? `${only}-` : ""}planning-${from}-${to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const sortBy = (key: SortKey) => setSort((current) => (current.key === key ? { key, dir: current.dir === 1 ? -1 : 1 } : { key, dir: key === "name" ? 1 : -1 }));
  const arrow = (key: SortKey) => (sort.key === key ? sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} /> : null);

  return (
    <div data-planning data-stats>
      <div className="no-print mb-4 flex flex-wrap items-center gap-2">
        <span className="inline-flex overflow-hidden rounded-lg border border-slate-200 text-sm font-medium" role="group" aria-label="Période">
          {MODES.map(([key, label]) => (
            <button key={key} type="button" data-periode={key} aria-pressed={mode === key} onClick={() => setMode(key)} className={`px-3 py-2 transition ${mode === key ? "bg-black text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}>
              {label}
            </button>
          ))}
        </span>
        {mode === "libre" ? (
          <>
            <div className="w-40">
              <input type="date" className={inputClass} aria-label="Du" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
            </div>
            <div className="w-40">
              <input type="date" className={inputClass} aria-label="Au" value={custom.to} min={custom.from} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
            </div>
          </>
        ) : (
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => step(-1)} aria-label="Période précédente" className={`${buttonSecondary} px-2.5`}>
              <ChevronLeft size={18} />
            </button>
            <button type="button" onClick={() => setAnchor(today)} className={buttonSecondary}>
              Aujourd&apos;hui
            </button>
            <button type="button" onClick={() => step(1)} aria-label="Période suivante" className={`${buttonSecondary} px-2.5`}>
              <ChevronRight size={18} />
            </button>
          </div>
        )}
        <div className="w-52">
          <select className={inputClass} aria-label="Filtrer par pôle" value={pole} onChange={(e) => setPole(Number(e.target.value))}>
            <option value={0}>Tous les pôles</option>
            {(state?.poles ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={download} disabled={rows.length === 0} className={buttonSecondary} title="Télécharger le tableau (CSV, lisible par Excel)">
            <Download size={16} /> Exporter
          </button>
          <button type="button" onClick={() => window.print()} className={buttonSecondary}>
            <Printer size={16} /> Imprimer
          </button>
        </div>
      </div>

      <div className="no-print mb-4">
        <span className="inline-flex overflow-hidden rounded-lg border border-slate-200 text-sm font-semibold" role="group" aria-label="Statistiques à afficher">
          {VIEWS.map(([key, label]) => (
            <button key={label} type="button" data-vue={key || "tout"} aria-pressed={only === key} onClick={() => setOnly(key)} className={`px-4 py-2 transition ${only === key ? "bg-black text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}>
              {label}
            </button>
          ))}
        </span>
      </div>

      <h2 data-titre-periode className="mb-3 text-lg font-semibold text-slate-900">
        {only ? <span data-titre-vue className="mr-2 rounded bg-slate-900 px-2 py-0.5 text-white" style={{ printColorAdjust: "exact" }}>Statistiques {only}</span> : null}
        {period ? period.label : "Choisissez une date de début et une date de fin"}
        {period ? <span className="ml-2 text-sm font-normal text-slate-500">{days.length} jour{days.length > 1 ? "s" : ""}</span> : null}
      </h2>
      {failure ? <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{failure}</p> : null}
      {future ? <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">Cette période n&apos;est pas terminée : les jours à venir sont comptés d&apos;après le planning prévu.</p> : null}

      {!state && !failure ? (
        <p className="inline-flex items-center gap-2 py-10 text-sm text-slate-500">
          <Loader2 size={16} className="animate-spin" /> Chargement…
        </p>
      ) : null}

      {state && period ? (
        <>
          {only ? (
            <div data-compta-vue className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
              <Tile label={`Heures ${only}`} value={formatDuration(total)} hint={`${rows.length} personne${rows.length > 1 ? "s" : ""}${rows.length ? ` · ${formatDuration(Math.round(total / rows.length))} en moyenne` : ""}`} />
              <Tile label={`Dont heures sup ${only}`} value={formatDuration(onlySup)} hint={`déjà comptées dans les heures ${only}`} />
              <Tile label={`Jours ${only}`} value={String(workedDays)} hint={`jours avec des heures ${only}, toutes personnes réunies`} />
              <Tile label="Part des heures" value={allHours ? `${Math.round((total / allHours) * 100)} %` : "—"} hint={`sur ${formatDuration(allHours)} travaillées en tout`} />
            </div>
          ) : (
            <>
              <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
                <Tile label="Heures travaillées" value={formatDuration(total)} hint={`${rows.length} personne${rows.length > 1 ? "s" : ""}${rows.length ? ` · ${formatDuration(Math.round(total / rows.length))} en moyenne` : ""}`} />
                <Tile label="Jours travaillés" value={String(workedDays)} hint="toutes personnes réunies" />
                <Tile label="Jours de congé" value={String(leave)} hint="sur la période" />
                <Tile label="Jours de maladie" value={String(sick)} hint="sur la période" />
              </div>
              <div data-compta className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
                <Tile label="Heures D" value={formatDuration(sumOf("hoursD"))} hint={sumOf("supD") ? `dont ${formatDuration(sumOf("supD"))} d'heures sup` : "heures sup comprises"} />
                <Tile label="Heures B" value={formatDuration(sumOf("hoursB"))} hint={sumOf("supB") ? `dont ${formatDuration(sumOf("supB"))} d'heures sup` : "heures sup comprises"} />
                <Tile label="Heures sup" value={formatDuration(sumOf("supD") + sumOf("supB"))} hint={`D ${formatDuration(sumOf("supD"))} · B ${formatDuration(sumOf("supB"))}`} />
                <Tile label="Sans étiquette" value={formatDuration(sumOf("untagged"))} hint="heures ni D ni B" />
              </div>
            </>
          )}

          <Card className="overflow-x-auto">
            <CardHeader title={only ? `Par personne · heures ${only}` : "Par personne"} hint="Cliquez sur un titre de colonne pour trier" />
            <table data-tableau-stats className={`w-full border-collapse text-sm ${only ? "min-w-[1000px]" : "min-w-[1900px]"}`}>
              <thead>
                <tr className="border-y border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th scope="col" className="px-3 py-2 text-left font-medium">
                    <button type="button" onClick={() => sortBy("name")} className="inline-flex items-center gap-1 hover:text-slate-900">
                      Personne {arrow("name")}
                    </button>
                  </th>
                  {columns.map(([key, label, hint]) => (
                    <th key={key} scope="col" className={`px-3 py-2 font-medium ${key === "minutes" ? "text-left" : "text-right"}`} title={hint || undefined} aria-sort={sort.key === key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                      <button type="button" onClick={() => sortBy(key)} className="inline-flex items-center gap-1 hover:text-slate-900">
                        {label} {arrow(key)}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length + 1} className="px-4 py-10 text-center text-slate-500">
                      {only ? `Aucune heure ${only} sur cette période.` : "Personne à afficher."}
                    </td>
                  </tr>
                ) : null}
                {rows.map((row) => (
                  <tr key={row.employee.id} data-stat={row.employee.name} className="border-b border-slate-100">
                    <th scope="row" className="whitespace-nowrap px-3 py-2.5 text-left font-normal">
                      <span className="mr-1.5 inline-block h-2 w-2 rounded-full align-middle" style={{ background: row.employee.color }} />
                      <span className="font-semibold text-slate-900">{row.employee.name}</span>
                      <span className="block text-[11px] text-slate-500">{[poleName(row.employee.pole_id), statusLabel(row.employee)].filter(Boolean).join(" · ")}</span>
                    </th>
                    {columns.map(([key]) => (
                      <StatCell key={key} row={row} column={key} max={max} />
                    ))}
                  </tr>
                ))}
              </tbody>
              {rows.length > 1 ? (
                <tfoot>
                  <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                    <th scope="row" className="px-3 py-2.5 text-left">
                      Total
                    </th>
                    {columns.map(([key]) => (
                      <td key={key} className={`tabular px-3 py-2.5 ${key === "minutes" ? "" : "text-right"}`}>
                        {key === "minutes"
                          ? formatDuration(total)
                          : key === "workedDays"
                            ? workedDays
                            : key === "sundays" || key === "overrides"
                              ? count(sumOf(key))
                              : key === "hoursD" || key === "hoursB" || key === "supD" || key === "supB" || key === "untagged" || key === "extraMinutes"
                                ? hours(sumOf(key))
                                : (DAY_KEYS as readonly string[]).includes(key)
                                  ? count(rows.reduce((sum, row) => sum + row.days[key as (typeof DAY_KEYS)[number]], 0))
                                  : ""}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </Card>
          <p className="mt-3 text-xs text-slate-500">
            Les heures viennent du planning (semaine type et modifications), pauses déduites : ce sont les heures prévues, pas un pointage. L&apos;écart au contrat compare les heures travaillées aux heures du contrat ramenées à la période ; il n&apos;apparaît que si le contrat est renseigné dans la fiche de la personne.
          </p>
        </>
      ) : null}
    </div>
  );
}
