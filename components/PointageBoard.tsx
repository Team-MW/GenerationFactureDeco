"use client";

import { ChevronDown, ChevronLeft, ChevronRight, Download, Loader2, LogIn, LogOut, Plus, QrCode, ScanLine, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { addPunch, punch, removePunch } from "@/app/pointage/actions";
import { toast } from "@/lib/client";
import { armSound, beep } from "@/lib/sound";
import { monthLabel } from "@/lib/format";
import type { Result } from "@/lib/orders/types";
import { codeFromQr, decimalHours, duration, parisClock, shiftMonth, type DaySummary, type PersonSummary, type PunchKind } from "@/lib/pointage";
import { confirmDialog } from "./ConfirmDialog";
import QrScanner, { type ScanAnswer } from "./QrScanner";
import { inputClass } from "./orders/bits";
import { Card, buttonSecondary } from "./ui";

const WEEKDAYS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
/** « 2026-12-25 » → « ven. 25/12 ». */
function dayLabel(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

/** Minutes à afficher : le temps d'une personne présente continue de courir entre deux chargements de la page. */
const live = (minutes: number, running: boolean, drift: number) => minutes + (running ? drift : 0);

function Tile({ label, value, id }: { label: string; value: string; id: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-center">
      <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div data-temps={id} className="tabular mt-0.5 text-lg font-semibold text-slate-900">
        {value}
      </div>
    </div>
  );
}

/** Les pointages d'un jour : « Arrivée 09:02 · Départ 12:31 ». `onRemove` : la Direction peut en retirer un. */
function DayRow({ day, drift, onRemove }: { day: DaySummary; drift: number; onRemove?: (id: string, label: string) => void }) {
  return (
    <li data-jour={day.date} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 text-sm">
      <span className="w-24 shrink-0 font-medium capitalize text-slate-900">{dayLabel(day.date)}</span>
      <span className="flex min-w-0 flex-1 basis-40 flex-wrap items-center gap-1.5">
        {day.punches.map((p) => (
          <span key={p.id} data-pointage={p.kind} title={p.by ? `Ajouté à la main par ${p.by}` : undefined} className={`tabular inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs ${p.kind === "in" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-slate-50 text-slate-700"}`}>
            {p.kind === "in" ? "Arrivée" : "Départ"} {parisClock(p.at)}
            {p.by ? <span className="text-[10px] text-slate-500">(corrigé)</span> : null}
            {onRemove ? (
              <button type="button" aria-label={`Retirer ce pointage de ${parisClock(p.at)}`} onClick={() => onRemove(p.id, `${p.kind === "in" ? "l'arrivée" : "le départ"} de ${parisClock(p.at)}`)} className="-mr-1 grid h-5 w-5 place-items-center rounded-full text-slate-400 hover:bg-white hover:text-rose-600">
                <Trash2 size={11} />
              </button>
            ) : null}
          </span>
        ))}
        {day.forgotten ? (
          <span data-depart-oublie className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
            <TriangleAlert size={12} /> départ non pointé
          </span>
        ) : null}
      </span>
      <span className="tabular shrink-0 font-semibold text-slate-900">{duration(live(day.minutes, Boolean(day.since), drift))}</span>
    </li>
  );
}

/** Direction : le détail d'une personne sur le mois, avec de quoi corriger (ajouter ou retirer un pointage). */
function PersonDetail({ person, today, drift, run, pending }: { person: PersonSummary; today: string; drift: number; run: (action: () => Promise<Result<unknown>>, success: string) => void; pending: boolean }) {
  const [date, setDate] = useState(person.days.find((d) => d.forgotten)?.date ?? today);
  const [time, setTime] = useState("18:00");
  const [kind, setKind] = useState<PunchKind>("out");
  const remove = async (id: string, label: string, day: string) => {
    if (await confirmDialog({ title: "Retirer ce pointage ?", message: `${person.name} : ${label}, ${dayLabel(day)}.`, confirmLabel: "Retirer", tone: "danger" })) run(() => removePunch({ id, date: day }), "Pointage retiré");
  };
  return (
    <div data-detail-personne className="border-t border-slate-100 bg-slate-50/60">
      {person.days.length > 0 ? (
        <ul className="divide-y divide-slate-100">
          {person.days.map((day) => (
            <DayRow key={day.date} day={day} drift={drift} onRemove={(id, label) => remove(id, label, day.date)} />
          ))}
        </ul>
      ) : (
        <p className="px-3 py-3 text-sm text-slate-500">Aucun pointage ce mois-ci.</p>
      )}
      <form
        data-ajout-pointage
        className="flex flex-wrap items-end gap-2 border-t border-slate-100 px-3 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => addPunch({ who: person.who, name: person.name, date, time, kind }), "Pointage ajouté");
        }}
      >
        <span className="basis-full text-xs font-medium text-slate-600">Corriger : ajouter un pointage oublié</span>
        <label className="text-xs text-slate-600">
          Jour
          <input type="date" className={`${inputClass} mt-1`} value={date} max={today} onChange={(e) => setDate(e.target.value)} required />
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
    </div>
  );
}

interface Props {
  name: string;
  mine: PersonSummary;
  /** Prochain pointage attendu : arrivée ou départ. */
  next: PunchKind;
  /** Code du QR code scanné, s'il est valable : sans lui, on ne peut pas pointer. */
  code: string;
  /** La page a été ouverte par un QR code (valable ou non). */
  scanned: boolean;
  direction: boolean;
  team: PersonSummary[];
  month: string;
  currentMonth: string;
  today: string;
  /** Instant du serveur au chargement (ms) : sert à faire courir le temps des personnes présentes. */
  now: number;
}

export default function PointageBoard({ name, mine, next, code, scanned, direction, team, month, currentMonth, today, now }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState("");
  const [scanning, setScanning] = useState(false);
  // Minutes écoulées depuis le chargement : le compteur d'une personne présente avance sans recharger la page.
  const [drift, setDrift] = useState(0);
  useEffect(() => {
    const loaded = Date.now();
    setDrift(0);
    const timer = window.setInterval(() => setDrift((Date.now() - loaded) / 60000), 20000);
    return () => window.clearInterval(timer);
  }, [now]);

  // Le QR code de l'affiche ouvre « /pointage?c=… ». Le code est retiré de l'adresse dès l'ouverture : la page ne peut
  // pas être gardée en favori, ni rouverte depuis l'historique, pour pointer sans être au magasin. Le bouton garde le
  // code reçu le temps d'un pointage ; ensuite il faut rescanner l'affiche sur place.
  const [held, setHeld] = useState(code);
  // QR code scanné mais plus valable (affiche changée) : le message reste, même une fois l'adresse nettoyée.
  const [badCode] = useState(scanned && !code);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("c")) router.replace("/pointage", { scroll: false });
  }, [router]);

  const run = (action: () => Promise<Result<unknown>>, success: string) =>
    start(async () => {
      const result = await action();
      if (!result.ok) return void toast(result.error, "error");
      toast(success);
      router.refresh();
    });

  /** Le scanner a lu un QR code : si c'est celui du magasin, le pointage part tout de suite, avec un son. */
  const onScan = async (text: string): Promise<ScanAnswer> => {
    const found = codeFromQr(text);
    if (!found) {
      beep("error");
      return { ok: false, message: "Ce n'est pas le QR code du pointage. Scannez celui affiché au magasin." };
    }
    const result = await punch(found);
    if (!result.ok) {
      beep("error");
      return { ok: false, message: result.error };
    }
    beep("ok");
    router.refresh();
    return { ok: true, message: result.data.kind === "in" ? `Arrivée pointée à ${result.data.time}` : `Départ pointé à ${result.data.time}` };
  };

  const doPunch = () => {
    // Préparé pendant le clic : sans cela le téléphone refuse le son qui suit.
    armSound();
    start(async () => {
      const result = await punch(held);
      if (!result.ok) {
        beep("error");
        return void toast(result.error, "error");
      }
      beep("ok");
      setHeld("");
      toast(result.data.kind === "in" ? `Arrivée pointée à ${result.data.time}. Bonne journée !` : `Départ pointé à ${result.data.time}. À bientôt !`);
      router.refresh();
    });
  };

  const present = Boolean(mine.today.since);
  const lastOut = mine.today.punches.filter((p) => p.kind === "out").at(-1);
  const status = present ? `Présent depuis ${parisClock(mine.today.since)}` : lastOut ? `Parti à ${parisClock(lastOut.at)}` : "Pas encore pointé aujourd'hui";

  const exportCsv = () => {
    const lines = [["Personne", "Jour", "Pointages", "Heures", "Heures (décimal)", "À corriger"].join(";")];
    for (const person of team) {
      for (const day of [...person.days].reverse()) {
        lines.push([person.name, day.date.split("-").reverse().join("/"), day.punches.map((p) => `${p.kind === "in" ? "Arrivée" : "Départ"} ${parisClock(p.at)}`).join(" - "), duration(day.minutes), decimalHours(day.minutes), day.forgotten ? "départ non pointé" : ""].join(";"));
      }
      lines.push([person.name, `Total ${monthLabel(month)}`, "", duration(person.month), decimalHours(person.month), person.forgotten ? `${person.forgotten} départ(s) non pointé(s)` : ""].join(";"));
    }
    const url = URL.createObjectURL(new Blob([`\uFEFF${lines.join("\n")}`], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `pointage-${month}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid gap-5">
      {scanning ? <QrScanner title={next === "in" ? "Pointer mon arrivée" : "Pointer mon départ"} hint="Placez le QR code du magasin dans le cadre" onRead={onScan} onClose={() => setScanning(false)} /> : null}
      <Card className="mx-auto w-full max-w-xl px-4 py-5 sm:px-6">
        <div className="text-center">
          <p className="text-sm text-slate-500">Bonjour</p>
          <p data-moi className="text-xl font-semibold tracking-tight text-slate-900">
            {name || "Compte non reconnu"}
          </p>
          <p data-statut className={`mt-2 inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium ${present ? "bg-emerald-100 text-emerald-900" : "bg-slate-100 text-slate-700"}`}>
            <span className={`h-2 w-2 rounded-full ${present ? "bg-emerald-500" : "bg-slate-400"}`} />
            {status}
          </p>
        </div>

        {held ? (
          <button
            type="button"
            data-pointer={next}
            disabled={pending}
            onClick={doPunch}
            className={`mt-5 flex w-full items-center justify-center gap-3 rounded-2xl px-5 py-5 text-lg font-semibold text-white shadow-sm transition disabled:opacity-60 ${next === "in" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-black hover:bg-neutral-800"}`}
          >
            {pending ? <Loader2 size={22} className="animate-spin" /> : next === "in" ? <LogIn size={22} /> : <LogOut size={22} />}
            {next === "in" ? "Pointer mon arrivée" : "Pointer mon départ"}
          </button>
        ) : (
          <>
            <button
              type="button"
              data-ouvrir-scanner
              onClick={() => {
                armSound();
                setScanning(true);
              }}
              className={`mt-5 flex w-full items-center justify-center gap-3 rounded-2xl px-5 py-5 text-lg font-semibold text-white shadow-sm transition ${next === "in" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-black hover:bg-neutral-800"}`}
            >
              <ScanLine size={22} />
              {next === "in" ? "Scanner pour pointer mon arrivée" : "Scanner pour pointer mon départ"}
            </button>
          <div data-sans-code className={`mt-3 flex items-start gap-3 rounded-xl border px-4 py-3 text-left text-sm ${badCode ? "border-amber-300 bg-amber-50 text-amber-900" : "border-slate-200 bg-slate-50 text-slate-700"}`}>
            <ScanLine size={20} className="mt-0.5 shrink-0" />
            <p>
              {badCode ? "Ce QR code n'est plus valable. " : ""}
              Pour pointer, appuyez sur le bouton puis scannez le QR code affiché au magasin : le pointage part tout seul, avec un bip.
            </p>
          </div>
          </>
        )}

        <div className="mt-5 grid grid-cols-3 gap-2">
          <Tile id="jour" label="Aujourd'hui" value={duration(live(mine.today.minutes, present, drift))} />
          <Tile id="semaine" label="Cette semaine" value={duration(live(mine.week, present, drift))} />
          <Tile id="mois" label="Ce mois" value={duration(live(mine.month, present, drift))} />
        </div>

        {mine.days.length > 0 ? (
          <div className="mt-5">
            <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Mes pointages de {monthLabel(currentMonth).toLowerCase()}</h2>
            <ul data-mes-jours className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {mine.days.map((day) => (
                <DayRow key={day.date} day={day} drift={drift} />
              ))}
            </ul>
            {mine.forgotten > 0 ? <p className="mt-2 text-xs text-amber-800">Un départ n&apos;a pas été pointé : ce temps n&apos;est pas compté. Demandez à la Direction de le corriger.</p> : null}
          </div>
        ) : null}
      </Card>

      {direction ? (
        <Card className="overflow-hidden">
          <div data-equipe className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <div className="flex items-center gap-1">
              <h2 className="mr-2 text-base font-semibold text-slate-900">Équipe</h2>
              <Link href={`/pointage?mois=${shiftMonth(month, -1)}`} aria-label="Mois précédent" className="grid h-8 w-8 place-items-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50">
                <ChevronLeft size={16} />
              </Link>
              <span data-mois className="min-w-[8.5rem] text-center text-sm font-medium capitalize text-slate-900">
                {monthLabel(month)}
              </span>
              {month < currentMonth ? (
                <Link href={`/pointage?mois=${shiftMonth(month, 1)}`} aria-label="Mois suivant" className="grid h-8 w-8 place-items-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50">
                  <ChevronRight size={16} />
                </Link>
              ) : (
                <span className="h-8 w-8" />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={exportCsv} disabled={team.length === 0} className={buttonSecondary} title="Heures du mois, lisibles par Excel">
                <Download size={16} /> Exporter
              </button>
              <Link href="/pointage/qr" data-lien-qr className={buttonSecondary}>
                <QrCode size={16} /> QR code à imprimer
              </Link>
            </div>
          </div>
          {team.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-slate-500">Personne n&apos;a encore pointé ce mois-ci. Imprimez le QR code et collez-le à l&apos;entrée du magasin.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {team.map((person) => {
                const here = Boolean(person.today.since);
                const out = person.today.punches.filter((p) => p.kind === "out").at(-1);
                return (
                  <li key={person.who} data-personne={person.name}>
                    <button type="button" aria-expanded={open === person.who} onClick={() => setOpen(open === person.who ? "" : person.who)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-slate-50 sm:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))_auto]">
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-slate-900">{person.name}</span>
                        <span className={`inline-flex items-center gap-1.5 text-xs ${here ? "text-emerald-700" : "text-slate-500"}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${here ? "bg-emerald-500" : "bg-slate-300"}`} />
                          {here ? `Présent depuis ${parisClock(person.today.since)}` : out ? `Parti à ${parisClock(out.at)}` : "Absent aujourd'hui"}
                          {person.forgotten > 0 ? <span className="ml-1 rounded-full bg-amber-100 px-1.5 py-0.5 font-medium text-amber-900">{person.forgotten} à corriger</span> : null}
                        </span>
                      </span>
                      <ChevronDown size={16} className={`shrink-0 text-slate-400 transition sm:order-last ${open === person.who ? "rotate-180" : ""}`} />
                      {(
                        [
                          ["Aujourd'hui", live(person.today.minutes, here, drift)],
                          ["Semaine", live(person.week, here, drift)],
                          ["Mois", live(person.month, here && month === currentMonth, drift)],
                        ] as const
                      ).map(([label, minutes]) => (
                        <span key={label} className="max-sm:col-span-2 max-sm:flex max-sm:items-baseline max-sm:justify-between sm:text-right">
                          <span className="text-[11px] uppercase tracking-wide text-slate-500 sm:block">{label}</span>
                          <span className="tabular text-sm font-semibold text-slate-900">{duration(minutes)}</span>
                        </span>
                      ))}
                    </button>
                    {open === person.who ? <PersonDetail person={person} today={today} drift={drift} run={run} pending={pending} /> : null}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      ) : null}
    </div>
  );
}
