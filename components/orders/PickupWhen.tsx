"use client";

import { CalendarClock, Loader2 } from "lucide-react";
import { useState } from "react";
import { addDays, dayLabel, hourLabel, parisToday } from "@/lib/orders/logic";
import { parisTime } from "@/lib/orders/pickups";
import type { Slot } from "@/lib/orders/types";
import { buttonPrimary, buttonSecondary } from "../ui";
import { MomentSelect, TIME_OPTIONS, inputClass, parseMoment } from "./bits";

const MOMENT_TEXT: Record<string, string> = { "": "", matin: " matin", "apres-midi": " après-midi" };

/**
 * Nouvelle date d'un retrait : les cas courants en un clic (ce soir, demain…), ou une date et une heure au choix.
 * Affiché seulement après un clic : l'heure de l'appareil peut donc servir à proposer « Ce soir ».
 */
export default function PickupWhen({ pending, onSave, onCancel, cancelLabel = "Annuler" }: { pending: boolean; onSave: (date: string, slot: Slot, time: string) => void; onCancel: () => void; cancelLabel?: string }) {
  const today = parisToday();
  const tomorrow = addDays(today, 1);
  const now = parisTime();
  // « Ce soir » : 18h, ou la prochaine demi-heure s'il est déjà plus tard. Trop tard pour aujourd'hui : pas proposé.
  const evening = TIME_OPTIONS.find((time) => time >= "18:00" && time > now);
  const choices = [
    ...(evening ? [{ label: `Ce soir (${hourLabel(evening)})`, date: today, moment: evening }] : []),
    { label: "Demain matin", date: tomorrow, moment: "matin" },
    { label: "Demain après-midi", date: tomorrow, moment: "apres-midi" },
    { label: "Après-demain", date: addDays(today, 2), moment: "" },
  ];
  const [date, setDate] = useState("");
  const [moment, setMoment] = useState("");
  const valid = Boolean(date) && date >= today;
  const day = date === today ? "aujourd'hui" : date === tomorrow ? "demain" : valid ? dayLabel(date, today).toLowerCase() : "";
  const text = moment.includes(":") ? ` à ${hourLabel(moment)}` : MOMENT_TEXT[moment];
  return (
    <div data-retrait-quand>
      <div className="grid grid-cols-2 gap-2">
        {choices.map((choice) => {
          const on = date === choice.date && moment === choice.moment;
          return (
            <button
              key={choice.label}
              type="button"
              data-retrait-choix
              aria-pressed={on}
              onClick={() => {
                setDate(choice.date);
                setMoment(choice.moment);
              }}
              className={`min-h-11 rounded-lg border px-3 py-2 text-sm font-medium transition ${on ? "border-black bg-black text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"}`}
            >
              {choice.label}
            </button>
          );
        })}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="min-w-0">
          <span className="mb-1 block text-xs font-medium text-slate-700">Ou une autre date</span>
          <input type="date" aria-label="Date du retrait" min={today} className={`${inputClass} h-[42px] min-w-0`} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="min-w-0">
          <span className="mb-1 block text-xs font-medium text-slate-700">Heure</span>
          <MomentSelect value={moment} onChange={setMoment} className={`${inputClass} h-[42px] min-w-0`} />
        </label>
      </div>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="button" data-retrait-enregistrer disabled={pending || !valid} onClick={() => onSave(date, parseMoment(moment).slot, parseMoment(moment).time)} className={`${buttonPrimary} min-h-11 flex-1 justify-center`}>
          {pending ? <Loader2 size={16} className="animate-spin" /> : <CalendarClock size={16} />}
          {valid ? `Retrait ${day}${text}` : "Choisissez quand il revient"}
        </button>
        <button type="button" disabled={pending} onClick={onCancel} className={`${buttonSecondary} min-h-11 justify-center`}>
          {cancelLabel}
        </button>
      </div>
    </div>
  );
}
