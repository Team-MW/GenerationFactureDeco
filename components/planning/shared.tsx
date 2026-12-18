"use client";

import { X } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import type { Category, Employee, Kind, Occurrence, Plan, PlanningEvent, PlanningState, Pole, Resolver } from "@/lib/planning/logic";

/** Tout ce dont les vues ont besoin, passé d'un bloc. */
export interface Ctx {
  state: PlanningState;
  resolve: Resolver;
  /** Occurrences de la période chargée (mois affiché, plus une semaine de chaque côté). */
  occurrences: Occurrence[];
  today: string;
  date: string;
  setDate: (date: string) => void;
  setView: (view: View) => void;
  /** Pôles et personnes actives, une fois le filtre de pôle appliqué. */
  poles: Pole[];
  people: Employee[];
  /** Envoie une action au serveur, recharge, affiche le message. Renvoie true si elle a réussi. */
  run: (type: string, payload: unknown, success?: string) => Promise<boolean>;
  openShift: (employeeId: number, date: string) => void;
  openEvent: (target: EventTarget) => void;
  openEmployee: (employeeId: number | null) => void;
}

export type View = "semaine" | "jour" | "mois" | "agenda" | "equipe" | "reglages";
export const VIEWS: [View, string][] = [
  ["semaine", "Semaine"],
  ["jour", "Jour"],
  ["mois", "Mois"],
  ["agenda", "Agenda & camions"],
  ["equipe", "Équipe"],
  ["reglages", "Réglages"],
];

/** Ouverture de la fenêtre d'événement : une date précise d'un événement, l'événement entier, ou un nouvel événement. */
export type EventTarget = { occurrence: Occurrence } | { event: PlanningEvent } | { category: Category; date: string };

/** Couleurs des types de journée. */
export const KIND_STYLE: Record<Kind, string> = {
  travail: "bg-white text-slate-900 border-slate-200",
  extra: "bg-violet-50 text-violet-900 border-violet-200",
  formation: "bg-teal-50 text-teal-900 border-teal-200",
  repos: "bg-slate-100 text-slate-400 border-slate-100",
  ecole: "bg-sky-50 text-sky-800 border-sky-100",
  conge: "bg-amber-50 text-amber-800 border-amber-100",
  maladie: "bg-rose-50 text-rose-800 border-rose-100",
};

/** Couleurs des catégories de l'agenda. */
export const CATEGORY_STYLE: Record<Category, string> = {
  arrivage: "bg-indigo-600 text-white",
  evenement: "bg-emerald-600 text-white",
  collecte: "bg-amber-100 text-amber-900",
  travaux: "bg-orange-100 text-orange-900",
  autre: "bg-slate-200 text-slate-800",
};

export const MIME_OCC = "application/x-occ";
export const MIME_SHIFT = "application/x-shift";

export const samePlan = (a: Plan, b: Plan) => a.kind === b.kind && a.start === b.start && a.end === b.end && a.pause === b.pause && a.note === b.note && (a.tag ?? "") === (b.tag ?? "") && (a.sup ?? 0) === (b.sup ?? 0) && (a.sup_tag ?? "") === (b.sup_tag ?? "");

/** Fenêtre posée par-dessus la page. Échap ou un clic à côté la ferme. */
export function Modal({ title, onClose, wide = false, children, footer }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="no-print fixed inset-0 z-[1000] flex items-start justify-center overflow-y-auto bg-black/50 p-3 sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`my-auto w-full rounded-2xl bg-white shadow-xl ${wide ? "max-w-3xl" : "max-w-xl"}`}>
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
          <h2 className="min-w-0 truncate text-base font-semibold text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer ? <div className="flex flex-wrap items-center justify-end gap-2 rounded-b-2xl border-t border-slate-100 bg-slate-50 px-5 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}

export function Field({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-medium text-slate-700">{label}</span>
      {children}
    </label>
  );
}

export const buttonDanger = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-50 disabled:opacity-50";
export const chip = "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition";
