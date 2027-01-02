"use client";

import { Check, Loader2, PackageCheck, PackageOpen, Phone } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { completeOrder, scheduleOrder } from "@/app/commandes/actions";
import { eur } from "@/lib/format";
import { addDays, dayLabel, parisToday } from "@/lib/orders/logic";
import { pickupKey, type PendingPickup } from "@/lib/orders/pickups";
import type { Slot } from "@/lib/orders/types";
import { Card, buttonPrimary, buttonSecondary } from "../ui";
import { useAction } from "./OrderActions";
import PickupWhen from "./PickupWhen";

/** « Plus tard » : la question revient au bout d'une heure, sur cet appareil. */
const SNOOZE_MS = 60 * 60 * 1000;
const SNOOZE_KEY = "retraits-plus-tard";

function readSnoozed(): Record<string, number> {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(SNOOZE_KEY) ?? "{}");
    if (saved && typeof saved === "object") return Object.fromEntries(Object.entries(saved).filter(([, until]) => typeof until === "number" && until > Date.now()));
  } catch {
    // Stockage du navigateur indisponible : la question est simplement reposée.
  }
  return {};
}

const planned = (pickup: PendingPickup, today: string) => {
  const moment = pickup.moment ? ` · ${pickup.moment.toLowerCase()}` : "";
  if (pickup.date === today) return `aujourd'hui${moment}`;
  if (pickup.date === addDays(today, -1)) return `hier${moment}`;
  return `${dayLabel(pickup.date, today).toLowerCase()}${moment}`;
};

const paidNote = (pickup: PendingPickup) => (pickup.rest > 0 ? ` Il reste ${eur(pickup.rest)} à encaisser.` : "");

/**
 * Fenêtre « le client a bien retiré sa commande ? » : elle s'ouvre toute seule quand le moment prévu est passé.
 *   - Oui → le bon est clôturé (« Retirée ») ;
 *   - Pas encore → nouvelle date en un clic ;
 *   - Une partie seulement → la fiche du bon, où l'on note ce qui est parti ;
 *   - Me redemander plus tard → la question revient dans une heure.
 * Elle ne coupe jamais quelqu'un qui remplit un bon, tape dans un champ, note une remise ou a déjà une autre
 * fenêtre ouverte.
 */
export function PickupPrompt() {
  const pathname = usePathname();
  const { pending, run } = useAction();
  const [due, setDue] = useState<PendingPickup[]>([]);
  const [visible, setVisible] = useState(false);
  const [moving, setMoving] = useState(false);
  const yes = useRef<HTMLButtonElement>(null);
  const busy = pathname.startsWith("/commandes/nouveau");

  const load = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    try {
      const response = await fetch("/api/commandes/retraits", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { due?: PendingPickup[] };
      const snoozed = readSnoozed();
      setDue((data.due ?? []).filter((pickup) => !snoozed[pickup.key]));
    } catch {
      // Pas de réseau : on réessaie à la prochaine minute.
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 60_000);
    const onVisible = () => void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load, pathname]);

  const current = due[0];
  const waiting = Boolean(current) && !busy;
  const open = waiting && visible;

  // On attend que la personne soit disponible avant d'ouvrir.
  useEffect(() => {
    if (!waiting) return setVisible(false);
    const tryOpen = () => {
      const typing = document.activeElement?.matches("input, textarea, select");
      const other = document.querySelector('[role="dialog"], [role="alertdialog"], [data-modifier-bon], [data-remise-mode], [data-annulation], [data-retrait-quand]');
      if (!typing && !other) setVisible(true);
    };
    if (visible) return;
    const first = setTimeout(tryOpen, 600);
    const timer = setInterval(tryOpen, 4000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [waiting, visible]);

  useEffect(() => setMoving(false), [current?.key]);

  const snooze = useCallback((keys: string[]) => {
    try {
      window.localStorage.setItem(SNOOZE_KEY, JSON.stringify({ ...readSnoozed(), ...Object.fromEntries(keys.map((key) => [key, Date.now() + SNOOZE_MS])) }));
    } catch {
      // Sans stockage, la question reviendra à la prochaine minute.
    }
    setDue((list) => list.filter((pickup) => !keys.includes(pickup.key)));
  }, []);

  useEffect(() => {
    if (!open) return;
    yes.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && snooze(due.map((pickup) => pickup.key));
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, due, snooze]);

  if (!open || !current) return null;
  const today = parisToday();

  const answer = (work: () => ReturnType<typeof completeOrder>, success: string) =>
    run(async () => {
      const result = await work();
      // Réponse enregistrée : on passe au suivant. Refusée (un collègue a déjà répondu) : on relit la liste.
      if (result.ok) setDue((list) => list.filter((pickup) => pickup.id !== current.id));
      else void load();
      return result;
    }, success);
  const move = (date: string, slot: Slot, time: string) =>
    answer(async () => {
      const result = await scheduleOrder(current.id, date, slot, time);
      // Reprogrammé pour aujourd'hui : on ne repose pas la question dans la minute.
      if (result.ok && date === today) snooze([pickupKey(current.id, date, slot, time)]);
      return result;
    }, "Retrait reprogrammé");

  return (
    <div className="fixed inset-0 z-[2400] flex items-end justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:items-center sm:p-6">
      <div data-retrait-question={current.id} role="dialog" aria-modal="true" aria-labelledby="retrait-question-titre" className="toast-in max-h-full w-full max-w-md overflow-y-auto rounded-2xl bg-white shadow-2xl">
        <div className="p-5 sm:p-6">
          <div className="flex items-start gap-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-700">
              <PackageCheck size={22} strokeWidth={1.8} />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              {due.length > 1 ? <p className="mb-0.5 text-xs font-medium text-slate-500">{due.length} retraits à confirmer</p> : null}
              <h2 id="retrait-question-titre" className="break-words text-base font-semibold text-slate-900">
                {moving ? `Quand revient ${current.customer || "le client"} ?` : `${current.customer || "Le client"} a bien retiré ${current.partial ? "le reste de sa commande" : "sa commande"} ?`}
              </h2>
              <p className="mt-1 text-sm text-slate-600">Retrait prévu {planned(current, today)}</p>
            </div>
          </div>
          <div className="mt-4 rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-900">
            <div className="break-words">{current.pieces}</div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span className="tabular">{current.number}</span>
              {current.phone ? (
                <a href={`tel:${current.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1 font-medium text-slate-700 underline underline-offset-2">
                  <Phone size={12} /> {current.phone}
                </a>
              ) : null}
            </div>
          </div>
          {current.rest > 0 && !moving ? <p data-retrait-reste className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">Reste à payer : {eur(current.rest)}</p> : null}
          <div className="mt-4">
            {moving ? (
              <PickupWhen key={current.key} pending={pending} onSave={move} onCancel={() => setMoving(false)} cancelLabel="Retour" />
            ) : (
              <div className="flex flex-col gap-2">
                <button ref={yes} type="button" data-retrait-oui disabled={pending} onClick={() => answer(() => completeOrder(current.id), `Retrait confirmé.${paidNote(current)}`)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
                  {pending ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} strokeWidth={2.5} />} Oui, c&apos;est retiré
                </button>
                <button type="button" data-retrait-non disabled={pending} onClick={() => setMoving(true)} className={`${buttonSecondary} min-h-11 justify-center`}>
                  Non, changer la date
                </button>
                {current.total > 1 ? (
                  <Link href={`/commandes/${current.id}`} data-retrait-partie onClick={() => snooze([current.key])} className={`${buttonSecondary} min-h-11 justify-center`}>
                    <PackageOpen size={16} /> Seulement une partie
                  </Link>
                ) : null}
              </div>
            )}
          </div>
        </div>
        {moving ? null : (
          <div className="border-t border-slate-100 bg-slate-50 px-5 py-3 text-center">
            <button type="button" data-retrait-plus-tard disabled={pending} onClick={() => snooze(due.map((pickup) => pickup.key))} className="min-h-9 px-3 text-sm font-medium text-slate-600 underline underline-offset-4 hover:text-slate-900">
              Me redemander dans 1 heure
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Les retraits du jour (et ceux en retard) en haut des commandes : un clic quand le client est passé, même en avance. */
export function PickupsToday({ pickups, today }: { pickups: PendingPickup[]; today: string }) {
  const { pending, run } = useAction();
  const [busyId, setBusyId] = useState("");
  if (pickups.length === 0) return null;
  const confirm = (pickup: PendingPickup) => {
    setBusyId(pickup.id);
    run(() => completeOrder(pickup.id), `Retrait de ${pickup.customer || pickup.number} confirmé.${paidNote(pickup)}`);
  };
  return (
    <Card className="mb-4 overflow-hidden">
      <div data-retraits-du-jour>
        <h2 className="flex items-center gap-2 px-4 pt-3.5 text-sm font-semibold text-slate-900">
          <PackageCheck size={16} className="text-slate-500" /> Retraits à confirmer <span className="font-normal text-slate-500">{pickups.length}</span>
        </h2>
        <ul className="mt-2 max-h-72 divide-y divide-slate-100 overflow-y-auto border-t border-slate-100">
          {pickups.map((pickup) => {
            const late = pickup.date < today;
            return (
              <li key={pickup.id} className="flex items-center gap-3 px-4 py-2.5">
                <Link href={`/commandes/${pickup.id}`} className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-slate-900">{pickup.customer || pickup.number}</span>
                  <span className="block truncate text-xs text-slate-500">
                    <span className={late ? "font-medium text-rose-700" : "font-medium text-slate-700"}>{late ? `En retard · prévu ${planned(pickup, today)}` : planned(pickup, today).replace(/^a/, "A")}</span>
                    {pickup.rest > 0 ? ` · reste ${eur(pickup.rest)}` : ""} · {pickup.pieces}
                  </span>
                </Link>
                <button type="button" data-retrait-confirmer={pickup.id} disabled={pending} onClick={() => confirm(pickup)} className={`${buttonPrimary} min-h-10 shrink-0`}>
                  {pending && busyId === pickup.id ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Retiré
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Card>
  );
}
