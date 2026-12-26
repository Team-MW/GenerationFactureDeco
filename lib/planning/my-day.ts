import { KIND_LABEL, TIMED_KINDS, formatDuration, formatTime, supMinutes, workedMinutes, type ResolvedPlan } from "./logic";

/**
 * Ce que « Mon planning » montre d'une journée à la personne concernée : ses heures, sa pause, ses heures
 * supplémentaires, ou « Repos », « Congé », « Maladie », « École ». Jamais les étiquettes comptables (D / B) ni la
 * note écrite par la Direction sur la journée.
 */
export interface DayView {
  /** Ce qu'on lit en premier : « 10h – 19h », « Repos », « Congé ». */
  main: string;
  detail: string;
  /** Minutes travaillées ce jour-là (0 : rien à afficher). */
  minutes: number;
  /** A-t-elle des heures de début et de fin à afficher ? */
  timed: boolean;
  tone: string;
}

export function dayView(plan: ResolvedPlan): DayView {
  if (plan.outside) return { main: "—", detail: "Hors de vos dates de présence", minutes: 0, timed: false, tone: "bg-slate-50 text-slate-400" };
  if (TIMED_KINDS.includes(plan.kind)) {
    const timed = Boolean(plan.start && plan.end);
    const sup = supMinutes(plan);
    const detail = [plan.kind === "travail" ? "" : KIND_LABEL[plan.kind], timed ? (plan.pause > 0 ? `pause ${formatDuration(plan.pause)}` : "sans pause") : "horaires à préciser", sup ? `+ ${formatDuration(sup)} supplémentaires` : ""].filter(Boolean).join(" · ");
    return { main: timed ? `${formatTime(plan.start)} – ${formatTime(plan.end)}` : KIND_LABEL[plan.kind], detail, minutes: workedMinutes(plan), timed, tone: plan.kind === "formation" ? "bg-teal-50 text-teal-950" : "bg-white text-slate-900" };
  }
  if (plan.kind === "conge") return { main: KIND_LABEL.conge, detail: "", minutes: 0, timed: false, tone: "bg-amber-50 text-amber-900" };
  if (plan.kind === "maladie") return { main: KIND_LABEL.maladie, detail: "", minutes: 0, timed: false, tone: "bg-rose-50 text-rose-900" };
  if (plan.kind === "ecole" || plan.school) return { main: KIND_LABEL.ecole, detail: "", minutes: 0, timed: false, tone: "bg-sky-50 text-sky-900" };
  return { main: "Repos", detail: "", minutes: 0, timed: false, tone: "bg-slate-50 text-slate-500" };
}

/** Heures et jours travaillés d'une période. */
export function workedTotal(plans: ResolvedPlan[]): { minutes: number; days: number } {
  const counted = plans.filter((plan) => !plan.outside);
  return { minutes: counted.reduce((sum, plan) => sum + workedMinutes(plan), 0), days: counted.filter((plan) => workedMinutes(plan) > 0).length };
}

/** « 35h · 5 jours travaillés ». */
export const totalText = (total: { minutes: number; days: number }) => (total.minutes ? `${formatDuration(total.minutes)} · ${total.days} jour${total.days > 1 ? "s" : ""} travaillé${total.days > 1 ? "s" : ""}` : "aucune heure prévue");
