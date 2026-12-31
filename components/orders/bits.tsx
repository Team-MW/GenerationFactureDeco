import { AlertTriangle, Check, Hourglass, PackageOpen, PenLine, Tent } from "lucide-react";
import { STAGE_STYLE, handover, hourLabel, isPickup, isStockComplete, orderStage, stageLabel, takenAwayOf } from "@/lib/orders/logic";
import type { Order, Slot } from "@/lib/orders/types";

export const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base text-slate-900 outline-none placeholder:text-slate-400 focus:border-brand focus:ring-2 focus:ring-neutral-200 md:text-sm";

export function StageBadge({ order }: { order: Order }) {
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STAGE_STYLE[orderStage(order)]}`}>
      {stageLabel(order)}
    </span>
  );
}

/** État du stock d'une commande : icône + libellé, jamais la couleur seule. */
export function StockBadge({ order }: { order: Order }) {
  if (order.status !== "active") return null;
  return isStockComplete(order) ? (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
      <Check size={12} strokeWidth={2.5} /> En stock
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
      <Hourglass size={12} strokeWidth={2.2} /> Article en attente
    </span>
  );
}

export function PreparedBadge({ order }: { order: Order }) {
  if (!order.prepared || order.status !== "active") return null;
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-slate-900 px-2 py-0.5 text-xs font-medium text-white">
      <Check size={12} strokeWidth={2.5} /> Préparée
    </span>
  );
}

/**
 * Commande remise en plusieurs fois : « Retiré en partie · 1/7 » tant qu'il reste des pièces à remettre.
 * Livraison : « Emporté en partie » quand le client a emporté un article au magasin (retrait direct).
 */
export function HandoverBadge({ order }: { order: Order }) {
  const state = handover(order);
  if (!state.partial) return null;
  const away = isPickup(order) ? 0 : order.lines.reduce((sum, l) => sum + takenAwayOf(l), 0);
  const word = isPickup(order) ? "Retiré" : away === state.handed ? "Emporté" : away === 0 ? "Livré" : "Remis";
  return (
    <span data-remise-partielle className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
      <PackageOpen size={12} strokeWidth={2.2} /> {word} en partie · {state.handed}/{state.total}
    </span>
  );
}

/** Signature du client : « Signé » en vert plein, « Pas signé » en pointillés. Rien sur un bon annulé jamais signé. */
/** Bouton « Modèle d'expo » d'un article : enfoncé, la vente n'enlève rien du stock. */
export function ExpoButton({ on, name, onChange }: { on: boolean; name: string; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      data-modele-expo
      aria-pressed={on}
      aria-label={`${name} : modèle d'expo`}
      onClick={() => onChange(!on)}
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition ${on ? "border-violet-600 bg-violet-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"}`}
    >
      {on ? <Check size={14} strokeWidth={2.5} /> : null} Modèle d&apos;expo
    </button>
  );
}

/** Article vendu comme modèle d'exposition. */
export function ExpoBadge() {
  return <span data-badge-expo className="inline-flex shrink-0 items-center rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-800">Modèle d&apos;expo</span>;
}

/** Bon pris sur un événement (salon, foire). */
export function EventBadge({ order }: { order: Pick<Order, "event"> }) {
  if (!order.event) return null;
  return (
    <span data-evenement className="inline-flex max-w-full items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-800">
      <Tent size={12} className="shrink-0" /> <span className="truncate">{order.event}</span>
    </span>
  );
}

export function SignedBadge({ order }: { order: Pick<Order, "signature" | "status"> }) {
  if (order.signature) {
    return (
      <span data-signe className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-medium text-white">
        <PenLine size={12} strokeWidth={2.4} /> Signé
      </span>
    );
  }
  if (order.status === "cancelled") return null;
  return (
    <span data-pas-signe className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-dashed border-slate-300 px-2 py-0.5 text-xs font-medium text-slate-500">
      <PenLine size={12} /> Pas signé
    </span>
  );
}

export function Warning({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <AlertTriangle size={16} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

export function EmptyState({ icon, title, text, children }: { icon: React.ReactNode; title: string; text: string; children?: React.ReactNode }) {
  return (
    <div className="grid place-items-center px-6 py-14 text-center">
      <div className="grid h-14 w-14 place-items-center rounded-full bg-brand-soft text-slate-900">{icon}</div>
      <h2 className="mt-4 text-base font-semibold text-slate-900">{title}</h2>
      <p className="mt-1 max-w-sm text-sm text-slate-500">{text}</p>
      {children ? <div className="mt-5">{children}</div> : null}
    </div>
  );
}

/** Heures proposées pour une livraison : de 7h à 20h30, par demi-heure. */
export const TIME_OPTIONS = Array.from({ length: 28 }, (_, i) => `${String(7 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

/** Valeur du sélecteur de moment : "" (journée), "matin", "apres-midi" ou une heure « HH:MM ». */
export const momentOf = (order: Pick<Order, "slot" | "time">) => order.time || order.slot;
export const parseMoment = (value: string): { slot: Slot; time: string } =>
  value.includes(":") ? { slot: "", time: value } : { slot: value as Slot, time: "" };

/** Choix du moment : demi-journée ou heure précise. */
export function MomentSelect({ value, onChange, disabled, className = inputClass }: { value: string; onChange: (value: string) => void; disabled?: boolean; className?: string }) {
  return (
    <select className={className} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} aria-label="Heure ou demi-journée">
      <optgroup label="Sans heure précise">
        <option value="">Journée</option>
        <option value="matin">Matin</option>
        <option value="apres-midi">Après-midi</option>
      </optgroup>
      <optgroup label="Heure précise">
        {TIME_OPTIONS.map((time) => (
          <option key={time} value={time}>
            {hourLabel(time)}
          </option>
        ))}
      </optgroup>
    </select>
  );
}
