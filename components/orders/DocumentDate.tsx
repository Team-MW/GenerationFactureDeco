"use client";

import { Loader2 } from "lucide-react";
import { setDocumentDate } from "@/app/commandes/actions";
import { useAction } from "./OrderActions";
import { inputClass } from "./bits";

/** Date imprimée sur le bon de commande ou sur la facture : on choisit un autre jour et il s'enregistre tout seul. */
export default function DocumentDate({ orderId, kind, value, today }: { orderId: string; kind: "bon" | "facture"; value: string; today: string }) {
  const { pending, run } = useAction();
  const label = kind === "bon" ? "Date du bon de commande" : "Date de la facture";
  return (
    <label className="block text-sm">
      <span className="mb-1 flex items-center gap-2 text-xs font-medium text-slate-700">
        {label} {pending ? <Loader2 size={13} className="animate-spin" /> : null}
      </span>
      <input
        key={value}
        type="date"
        aria-label={label}
        className={`${inputClass} w-44`}
        defaultValue={value}
        max={today}
        disabled={pending}
        onChange={(e) => {
          const date = e.target.value;
          // Une date effacée ou en cours de saisie n'est pas enregistrée.
          if (/^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today && date !== value) run(() => setDocumentDate(orderId, kind, date), `${label} corrigée`);
        }}
      />
    </label>
  );
}
