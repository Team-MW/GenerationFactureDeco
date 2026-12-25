"use client";

import { Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { JournalEntry } from "@/lib/journal";
import { Card } from "./ui";
import { inputClass } from "./orders/bits";

const PARIS = "Europe/Paris";
const dayKey = (iso: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: PARIS, dateStyle: "short" }).format(new Date(iso));
const dayTitle = (iso: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: PARIS, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
const hour = (iso: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: PARIS, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
const flat = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const PERIOD_LABEL: Record<number, string> = { 1: "Aujourd'hui", 7: "7 jours", 30: "30 jours", 90: "3 mois" };
/** Valeur du filtre « personne non enregistrée » (aucun vrai nom ne peut valoir ça). */
const NOBODY = "\u0000";

/** Journal : les actions de l'équipe, jour par jour, avec le nom de la personne et l'heure. */
/** `base` : l'adresse de la page qui l'affiche (le journal existe dans les Paramètres et dans l'espace Planning). */
export default function JournalBoard({ entries, days, periods, cut, base = "/parametres/journal" }: { entries: JournalEntry[]; days: number; periods: number[]; cut: boolean; base?: string }) {
  const [person, setPerson] = useState("");
  const [kind, setKind] = useState<"" | "bon" | "stock">("");
  const [query, setQuery] = useState("");

  // Seulement les jours demandés, comptés à l'heure de Paris (« Aujourd'hui » = depuis minuit).
  const inPeriod = useMemo(() => {
    const first = dayKey(new Date(Date.now() - (days - 1) * 86_400_000).toISOString());
    return entries.filter((e) => dayKey(e.at) >= first);
  }, [entries, days]);
  const people = useMemo(() => [...new Set(inPeriod.map((e) => e.by).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [inPeriod]);
  const unknown = inPeriod.some((e) => !e.by);

  const list = useMemo(() => {
    const words = flat(query.trim()).split(/\s+/).filter(Boolean);
    return inPeriod.filter((e) => (!person || (person === NOBODY ? !e.by : e.by === person)) && (!kind || e.kind === kind) && words.every((w) => flat(`${e.text} ${e.target} ${e.by}`).includes(w)));
  }, [inPeriod, person, kind, query]);

  const groups = useMemo(() => {
    const map = new Map<string, JournalEntry[]>();
    for (const entry of list) {
      const key = dayKey(entry.at);
      const day = map.get(key);
      if (day) day.push(entry);
      else map.set(key, [entry]);
    }
    return [...map.entries()];
  }, [list]);

  const pill = (active: boolean) => `whitespace-nowrap rounded-full border px-3 py-1.5 text-sm font-medium transition ${active ? "border-black bg-black text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`;

  return (
    <>
      <Card className="mb-3 p-3 md:p-4">
        <div className="flex flex-wrap items-center gap-2" data-periodes>
          {periods.map((p) => (
            <Link key={p} href={`${base}?jours=${p}`} className={pill(p === days)} aria-current={p === days ? "page" : undefined}>
              {PERIOD_LABEL[p] ?? `${p} jours`}
            </Link>
          ))}
          <span className="ml-auto text-xs text-slate-500" data-nombre-lignes>
            {list.length} action{list.length > 1 ? "s" : ""}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3 [&>*]:min-w-0">
          <label className="relative block">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher : client, produit, numéro de bon…" aria-label="Rechercher dans le journal" className={`${inputClass} pl-9`} />
          </label>
          <select className={inputClass} aria-label="Filtrer par personne" data-filtre-personne value={person} onChange={(e) => setPerson(e.target.value)}>
            <option value="">Toute l&apos;équipe</option>
            {people.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
            {unknown ? <option value={NOBODY}>Personne non enregistrée</option> : null}
          </select>
          <select className={inputClass} aria-label="Filtrer par type d'action" value={kind} onChange={(e) => setKind(e.target.value as "" | "bon" | "stock")}>
            <option value="">Bons de commande et stock</option>
            <option value="bon">Bons de commande seulement</option>
            <option value="stock">Stock, prix et arrivages seulement</option>
          </select>
        </div>
        {cut ? <p className="mt-2 text-xs text-amber-800">Seules les actions les plus récentes sont affichées : choisissez une période plus courte pour tout voir.</p> : null}
      </Card>

      {groups.length === 0 ? (
        <Card className="px-4 py-10 text-center text-sm text-slate-500">Aucune action sur cette période avec ces filtres.</Card>
      ) : (
        <div className="flex flex-col gap-3" data-journal>
          {groups.map(([key, day]) => (
            <Card key={key} className="overflow-hidden">
              <h2 className="flex items-baseline justify-between gap-3 border-b border-slate-100 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900 first-letter:uppercase md:px-4">
                <span className="first-letter:uppercase">{dayTitle(day[0].at)}</span>
                <span className="text-xs font-normal text-slate-500">
                  {day.length} action{day.length > 1 ? "s" : ""}
                </span>
              </h2>
              <ul className="divide-y divide-slate-100">
                {day.map((entry, index) => (
                  <li key={`${entry.at}-${index}`} data-ligne-journal className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2.5 text-sm md:px-4">
                    <span className="tabular w-12 shrink-0 font-semibold text-slate-900">{hour(entry.at)}</span>
                    <span data-qui className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${entry.by ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`} title={entry.by ? undefined : "Action faite avant la mise en place du journal, par le client lui-même, ou automatiquement"}>
                      {entry.by || "Non enregistré"}
                    </span>
                    <span className="min-w-0 flex-1 basis-64 break-words text-slate-900">{entry.text}</span>
                    {entry.target ? (
                      entry.link ? (
                        <Link href={entry.link} className="min-w-0 break-words text-xs font-medium text-slate-600 underline underline-offset-2 hover:text-slate-900">
                          {entry.target}
                        </Link>
                      ) : (
                        <span className="min-w-0 break-words text-xs text-slate-600">{entry.target}</span>
                      )
                    ) : null}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
