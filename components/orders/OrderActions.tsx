"use client";

import { Ban, CalendarClock, Check, Loader2, Minus, PackageCheck, PackageOpen, Pencil, Plus, ShoppingBag, Trash2, Undo2, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addFloaPayment, addShopPayment, cancelOrder, completeOrder, editPayment, handOver, removeExtra, removePayment, reopenPickup, resetHandover, scheduleOrder, setPaid, setPrepared, settleOrder } from "@/app/commandes/actions";
import { eur } from "@/lib/format";
import { toast } from "@/lib/client";
import { FLOA_TIMES, PAYMENT_METHODS, floaOf, handedOf, handover, isPickup, isStockComplete, methodLabel, orderBalance, takenAwayOf } from "@/lib/orders/logic";
import type { Order, Payment, PaymentMethod, Result } from "@/lib/orders/types";
import { buttonPrimary, buttonSecondary } from "../ui";
import { confirmDialog } from "../ConfirmDialog";
import PickupWhen from "./PickupWhen";
import { MomentSelect, inputClass, momentOf, parseMoment } from "./bits";

/** Lance une action serveur, affiche le résultat et rafraîchit la page. */
export function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (action: () => Promise<Result<unknown>>, success?: string) =>
    start(async () => {
      const result = await action();
      if (!result.ok) return void toast(result.error, "error");
      if (success) toast(success);
      router.refresh();
    });
  return { pending, run };
}

/** Sélecteur de date + créneau pour programmer une livraison ou un retrait. */
export function ScheduleControl({ order, compact = false }: { order: Order; compact?: boolean }) {
  const { pending, run } = useAction();
  const [date, setDate] = useState(order.scheduledDate ?? "");
  const [moment, setMoment] = useState(momentOf(order));
  const changed = date !== (order.scheduledDate ?? "") || moment !== momentOf(order);
  const pickup = isPickup(order);
  return (
    // Téléphone : date et heure côte à côte, puis le bouton sur toute la largeur. Écran large : tout sur une ligne.
    <div className={compact ? "flex flex-wrap items-end gap-2" : "grid grid-cols-2 items-end gap-2 sm:flex sm:flex-nowrap"}>
      <label className={compact ? "min-w-[140px] flex-1" : "min-w-0 sm:min-w-[140px] sm:flex-1"}>
        <span className="mb-1 block text-xs font-medium text-slate-700">{pickup ? "Date de retrait" : "Date de livraison"}</span>
        <input type="date" className={`${inputClass} h-[42px] min-w-0 md:h-[38px]`} value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label className={compact ? "min-w-[120px] flex-1" : "min-w-0 sm:min-w-[120px] sm:flex-1"}>
        <span className="mb-1 block text-xs font-medium text-slate-700">Heure</span>
        <MomentSelect value={moment} onChange={setMoment} className={`${inputClass} h-[42px] min-w-0 md:h-[38px]`} />
      </label>
      <div className={compact ? "contents" : "col-span-2 flex gap-2 sm:contents"}>
      <button
        type="button"
        disabled={pending || !date || !changed}
        onClick={() => run(() => scheduleOrder(order.id, date, parseMoment(moment).slot, parseMoment(moment).time), pickup ? "Retrait planifié" : "Livraison programmée")}
        className={`${buttonPrimary} h-[42px] shrink-0 justify-center md:h-[38px] ${compact ? "" : "flex-1 sm:flex-none"}`}
      >
        {pending ? <Loader2 size={16} className="animate-spin" /> : <CalendarClock size={16} />}
        {order.scheduledDate ? "Modifier" : "Programmer"}
      </button>
      {order.scheduledDate ? (
        <button
          type="button"
          disabled={pending}
          title="Retirer la date"
          aria-label="Retirer la date"
          onClick={() => {
            setDate("");
            run(() => scheduleOrder(order.id, null, ""), "Date retirée");
          }}
          className={`${buttonSecondary} h-[42px] shrink-0 md:h-[38px]`}
        >
          <Undo2 size={16} />
        </button>
      ) : null}
      </div>
    </div>
  );
}

/** Retire une prestation ajoutée par erreur (refusé si le client l'a déjà réglée). */
export function RemoveExtraButton({ orderId, extraId, label }: { orderId: string; extraId: string; label: string }) {
  const { pending, run } = useAction();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label={`Retirer la prestation « ${label} »`}
      title="Retirer cette prestation"
      onClick={() =>
        void confirmDialog({ title: `Retirer « ${label} » ?`, message: "La prestation sera retirée du total et du bon de commande.", confirmLabel: "Retirer", tone: "danger" }).then(
          (ok) => ok && run(() => removeExtra(orderId, extraId), "Prestation retirée"),
        )
      }
      className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"
    >
      {pending ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
    </button>
  );
}

/** Suivi du règlement : acompte, solde, reste à payer. */
export function PaymentControl({ order }: { order: Order }) {
  const { pending, run } = useAction();
  const balance = orderBalance(order);
  const [amount, setAmount] = useState("");
  const value = Number(amount.replace(",", ".")) || 0;
  const [floaTimes, setFloaTimes] = useState(3);
  const floa = floaOf(order);
  return (
    <div>
      <dl className="tabular flex flex-col gap-1.5 text-sm">
        <div className="flex justify-between">
          <dt className="text-slate-500">Total TTC</dt>
          <dd className="font-medium text-slate-900">{eur(balance.total)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-slate-500">Déjà réglé</dt>
          <dd className="font-medium text-slate-900">{eur(balance.paid)}</dd>
        </div>
        {floa.amount > 0 ? (
          <div className="flex justify-between">
            <dt className="text-slate-500">dont Floa{floa.times ? ` en ${floa.times} fois` : ""}</dt>
            <dd className="font-medium text-slate-900">{eur(floa.amount)}</dd>
          </div>
        ) : null}
        <div className="flex items-baseline justify-between border-t border-slate-100 pt-2">
          <dt className="font-semibold text-slate-900">Reste à payer</dt>
          <dd className={`text-lg font-semibold ${balance.settled ? "text-emerald-700" : "text-slate-900"}`}>{balance.settled ? "Payé" : eur(balance.rest)}</dd>
        </div>
      </dl>
      {order.status !== "cancelled" && !balance.settled ? (
        <div className="mt-3 flex flex-col gap-2">
          <div className="flex gap-2">
            <input className={inputClass} inputMode="decimal" placeholder="Montant encaissé (€)" aria-label="Montant encaissé" value={amount} onChange={(e) => setAmount(e.target.value)} />
            <button
              type="button"
              disabled={pending || value <= 0}
              onClick={() =>
                run(async () => {
                  const result = await addShopPayment(order.id, value);
                  if (result.ok) setAmount("");
                  return result;
                }, "Paiement enregistré")
              }
              className={buttonSecondary}
            >
              <Wallet size={16} /> Ajouter
            </button>
          </div>
          <button type="button" disabled={pending} onClick={() => run(() => settleOrder(order.id), "Commande réglée")} className={`${buttonPrimary} justify-center`}>
            <Check size={16} /> Marquer payée en totalité
          </button>
          <div className="mt-1 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <div className="text-xs font-medium text-slate-700">Paiement en plusieurs fois avec Floa</div>
            <div className="mt-2 flex gap-2">
              <select className={inputClass} aria-label="Nombre de fois Floa" value={floaTimes} onChange={(e) => setFloaTimes(Number(e.target.value))}>
                {FLOA_TIMES.map((times) => (
                  <option key={times} value={times}>
                    {times} fois
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={pending}
                title={value > 0 ? undefined : "Sans montant saisi au-dessus, Floa finance tout le reste à payer"}
                onClick={async () => {
                  // Un clic par erreur marquait le bon « payé » : on fait confirmer, en disant ce que ça change.
                  const financed = value > 0 ? value : balance.rest;
                  const settles = financed >= balance.rest;
                  const sure = await confirmDialog({
                    title: `Enregistrer ${eur(financed)} en Floa ${floaTimes} fois ?`,
                    message: settles
                      ? "Le bon sera marqué « PAYÉ » : Floa règle tout le reste au magasin.\n\nSi la cliente verse seulement un acompte, annulez et utilisez « Montant encaissé » puis « Ajouter »."
                      : `Ce montant sera compté comme réglé par Floa. Il restera ${eur(balance.rest - financed)} à payer.`,
                    confirmLabel: "Enregistrer en Floa",
                  });
                  if (!sure) return;
                  run(async () => {
                    const result = await addFloaPayment(order.id, financed, floaTimes);
                    if (result.ok) setAmount("");
                    return result;
                  }, "Paiement Floa enregistré");
                }}
                className={`${buttonSecondary} shrink-0`}
              >
                Floa : {eur(value > 0 ? value : balance.rest)}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {order.status !== "cancelled" && balance.paid > 0 ? (
        <button type="button" disabled={pending} onClick={() => void confirmDialog({ title: "Remettre le montant réglé à zéro ?", message: "Tous les encaissements enregistrés sur cette commande seront effacés.", confirmLabel: "Remettre à zéro", tone: "danger" }).then((ok) => ok && run(() => setPaid(order.id, 0), "Paiement remis à zéro"))} className="mt-2 text-xs font-medium text-slate-500 underline hover:text-slate-900">
          Corriger : remettre à zéro
        </button>
      ) : null}
    </div>
  );
}

/** Moyens de paiement proposés pour corriger un encaissement : « floa-3 » = Floa en 3 fois. */
const METHOD_CHOICES: { value: string; label: string }[] = [
  { value: "", label: "Non précisé" },
  ...Object.entries(PAYMENT_METHODS).map(([value, label]) => ({ value, label })),
  ...FLOA_TIMES.map((times) => ({ value: `floa-${times}`, label: `Floa en ${times} fois` })),
];
const choiceOf = (payment: Pick<Payment, "method" | "times">) => (payment.method === "floa" ? `floa-${payment.times ?? 3}` : payment.method);

/** Une ligne d'encaissement, avec sa correction : moyen de paiement, montant, ou suppression. */
function PaymentRow({ orderId, payment, index, label, editable }: { orderId: string; payment: Payment; index: number; label: string; editable: boolean }) {
  const { pending, run } = useAction();
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState(choiceOf(payment));
  const [amount, setAmount] = useState(String(payment.amount).replace(".", ","));
  const value = Number(amount.replace(",", ".")) || 0;
  const method = methodLabel(payment);

  const show = () => {
    setChoice(choiceOf(payment));
    setAmount(String(payment.amount).replace(".", ","));
    setOpen(true);
  };
  const save = () => {
    const floa = choice.startsWith("floa-");
    run(async () => {
      const result = await editPayment(orderId, index, payment.at, { method: (floa ? "floa" : choice) as PaymentMethod, times: floa ? Number(choice.slice(5)) : undefined, amount: value });
      if (result.ok) setOpen(false);
      return result;
    }, "Encaissement corrigé");
  };
  const remove = () =>
    void confirmDialog({
      title: `Supprimer cet encaissement de ${eur(payment.amount)} ?`,
      message: "Le montant ne sera plus compté comme réglé sur cette commande. À faire seulement s'il a été saisi par erreur.",
      confirmLabel: "Supprimer",
      tone: "danger",
    }).then((ok) => ok && run(() => removePayment(orderId, index, payment.at), "Encaissement supprimé"));

  return (
    <li data-encaissement>
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 text-slate-600">
          {label} · {payment.by === "livreur" ? "livreur" : "magasin"}
          {method ? ` · ${payment.method === "floa" ? method : method.toLowerCase()}` : ""}
        </span>
        <span className="flex shrink-0 items-center gap-1">
          <span className="font-medium text-slate-900">{eur(payment.amount)}</span>
          {editable ? (
            <button type="button" data-modifier-encaissement aria-label={`Corriger l'encaissement de ${eur(payment.amount)}`} title="Corriger cet encaissement" aria-expanded={open} disabled={pending} onClick={() => (open ? setOpen(false) : show())} className="grid h-9 w-9 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-900">
              <Pencil size={15} />
            </button>
          ) : null}
        </span>
      </div>
      {open ? (
        <div data-correction-encaissement className="mb-2 mt-1 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-700">Moyen de paiement</span>
              <select className={inputClass} value={choice} onChange={(e) => setChoice(e.target.value)} disabled={pending}>
                {METHOD_CHOICES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-700">Montant (€)</span>
              <input className={inputClass} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} disabled={pending} />
            </label>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button type="button" disabled={pending || value <= 0} onClick={save} className={buttonPrimary}>
              {pending ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />} Enregistrer
            </button>
            <button type="button" disabled={pending} onClick={() => setOpen(false)} className={buttonSecondary}>
              Annuler
            </button>
            <button type="button" disabled={pending} onClick={remove} className="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-rose-600 hover:bg-rose-50">
              <Trash2 size={15} /> Supprimer
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

/**
 * Détail des encaissements d'une commande. Chaque ligne se corrige (crayon) : changer le moyen de paiement — un Floa
 * mis par erreur pour un simple acompte —, le montant, ou supprimer la ligne. `labels` : la date de chaque ligne, déjà écrite.
 */
export function PaymentList({ order, labels }: { order: Order; labels: string[] }) {
  if (order.payments.length === 0) return null;
  return (
    <ul className="tabular mt-4 flex flex-col gap-0.5 border-t border-slate-100 pt-2 text-sm">
      {order.payments.map((payment, index) => (
        <PaymentRow key={`${index}-${payment.at}-${payment.amount}-${payment.method}`} orderId={order.id} payment={payment} index={index} label={labels[index] ?? ""} editable={order.status !== "cancelled"} />
      ))}
    </ul>
  );
}

/**
 * Annulation d'un bon fait par erreur : le bouton ouvre un encadré qui dit ce qui va se passer,
 * laisse noter le motif, puis demande de confirmer. Sert aussi pour un bon déjà marqué livré ou retiré.
 */
export function CancelControl({ order, full = false }: { order: Order; full?: boolean }) {
  const { pending, run } = useAction();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  if (order.status === "cancelled") return null;
  const done = order.status === "done";
  const pieces = order.lines.filter((l) => l.reserved && !l.expo).reduce((sum, l) => sum + l.quantity, 0);
  const paid = orderBalance(order).paid;
  if (!open) {
    return (
      <button type="button" data-annuler-bon disabled={pending} onClick={() => setOpen(true)} className={`${buttonSecondary} justify-center text-rose-700 hover:bg-rose-50 ${full ? "w-full sm:w-auto" : ""}`}>
        <Ban size={16} /> Annuler le bon
      </button>
    );
  }
  return (
    <div data-annulation className="col-span-full rounded-lg border border-rose-200 bg-rose-50 p-3">
      <div className="text-sm font-semibold text-rose-900">Annuler le bon {order.number} ?</div>
      <ul className="mt-1.5 list-disc pl-5 text-sm text-rose-900">
        <li>{pieces > 0 ? `${pieces} pièce${pieces > 1 ? "s" : ""} ${pieces > 1 ? "reviennent" : "revient"} dans le stock.` : "Aucune pièce n'était sortie du stock pour ce bon."}</li>
        <li>Le bon reste dans la liste, marqué « Annulée », et ne compte plus dans les ventes.</li>
        {paid > 0 ? <li>{eur(paid)} étaient notés comme encaissés : ils ne sont plus comptés. Pensez à rendre l&apos;argent au client si besoin.</li> : null}
        {done ? <li>Ce bon était marqué {isPickup(order) ? "retiré" : "livré"} : à annuler seulement s&apos;il a été fait par erreur.</li> : null}
        {order.invoice ? <li>La facture {order.invoice.number} garde son numéro, mais n&apos;est plus proposée sur ce bon.</li> : null}
      </ul>
      <label className="mt-3 block">
        <span className="mb-1.5 block text-xs font-medium text-rose-900">Motif (facultatif)</span>
        <input className={inputClass} aria-label="Motif de l'annulation" placeholder="Erreur de saisie, bon fait en double…" maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" data-confirmer-annulation disabled={pending} onClick={() => run(() => cancelOrder(order.id, reason), "Bon annulé")} className="inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50">
          {pending ? <Loader2 size={16} className="animate-spin" /> : <Ban size={16} />} Oui, annuler ce bon
        </button>
        <button type="button" disabled={pending} onClick={() => setOpen(false)} className={buttonSecondary}>
          Ne pas annuler
        </button>
      </div>
    </div>
  );
}

/**
 * Remise en plusieurs fois : on coche ce qui part cette fois-ci, article par article.
 *   - Retrait : ce que le client emporte ; le reste est à retirer plus tard.
 *   - Livraison : soit un retrait direct (le client emporte lui-même un article au magasin, le reste est livré),
 *     soit une livraison en plusieurs fois (une partie seulement est livrée).
 * Ce qui est déjà parti reste affiché ; quand tout est parti, le bon est clôturé tout seul.
 */
export function HandoverControl({ order }: { order: Order }) {
  const { pending, run } = useAction();
  // « magasin » : retrait direct sur une livraison ; « remise » : retrait ou livraison en plusieurs fois.
  const [open, setOpen] = useState<null | "magasin" | "remise">(null);
  const [taking, setTaking] = useState<Record<string, number>>({});
  const state = handover(order);
  if (order.status !== "active" || state.total < 2) return null;
  const pickup = isPickup(order);
  const direct = open === "magasin" && !pickup;
  const done = pickup || direct ? (direct ? "emporté" : "retiré") : "livré";
  const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;
  const rows = order.lines.map((line) => {
    const gone = handedOf(line);
    const away = pickup ? 0 : takenAwayOf(line);
    const left = line.quantity - gone;
    return { line, gone, away, delivered: gone - away, left, take: Math.min(left, Math.max(0, taking[line.id] ?? 0)) };
  });
  const pieces = rows.reduce((sum, r) => sum + r.take, 0);
  const everything = pieces === state.rest;
  const set = (lineId: string, value: number) => setTaking((t) => ({ ...t, [lineId]: value }));
  const list = (count: (r: (typeof rows)[number]) => number) => rows.filter((r) => count(r) > 0).map((r) => `${count(r)} × ${r.line.name}`).join(", ");
  const show = (mode: "magasin" | "remise") => {
    setTaking({});
    setOpen(mode);
  };
  const save = () =>
    run(
      async () => {
        const result = await handOver(order.id, rows.filter((r) => r.take > 0).map((r) => ({ lineId: r.line.id, quantity: r.take })), direct);
        if (result.ok) {
          setTaking({});
          setOpen(null);
        }
        return result;
      },
      direct
        ? everything
          ? "Le client a tout emporté : bon clôturé"
          : `Retrait direct noté · reste ${plural(state.rest - pieces, "pièce")} à livrer`
        : everything
          ? pickup
            ? "Commande retirée en entier"
            : "Commande livrée en entier"
          : `${pickup ? "Retrait" : "Livraison"} noté · reste ${plural(state.rest - pieces, "pièce")}`,
    );
  const undo = async (lineId: string, name: string, gone: number) => {
    const sure = await confirmDialog({
      title: `Corriger « ${name} » ?`,
      message: `${plural(gone, "pièce")} ${gone > 1 ? "sont notées" : "est notée"} ${pickup ? `retirée${gone > 1 ? "s" : ""}` : `remise${gone > 1 ? "s" : ""} au client`}. Si c'est une erreur, cette ligne repart à zéro.`,
      confirmLabel: "Remettre à zéro",
      tone: "danger",
    });
    if (sure) run(() => resetHandover(order.id, lineId), "Ligne remise à zéro");
  };
  /** État d'une ligne déjà partie en entier : « Emporté », « Livré », « Retiré » ou « Remis » (un peu des deux). */
  const goneLabel = (r: (typeof rows)[number]) => (pickup ? "Retiré" : r.away === r.gone ? "Emporté" : r.away === 0 ? "Livré" : "Remis");
  const dashed = "flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 px-3.5 py-2.5 text-center text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:bg-slate-50";

  if (!open) {
    if (state.partial) {
      const away = list((r) => r.away);
      const delivered = list((r) => r.delivered);
      return (
        <div data-remise className="rounded-lg border border-indigo-200 bg-indigo-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold text-indigo-900">
              <PackageOpen size={16} className="shrink-0" /> {pickup ? "Retiré" : away && !delivered ? "Emporté" : delivered && !away ? "Livré" : "Remis"} en partie : {plural(state.handed, "pièce")} sur {state.total}
            </p>
            <div className="flex flex-wrap gap-2">
              {pickup ? null : (
                <button type="button" data-ouvrir-remise="magasin" onClick={() => show("magasin")} className={`${buttonSecondary} justify-center`}>
                  <ShoppingBag size={16} className="shrink-0" /> Retrait direct
                </button>
              )}
              <button type="button" data-ouvrir-remise="remise" onClick={() => show("remise")} className={`${buttonSecondary} justify-center`}>
                {pickup ? "Noter un autre retrait" : "Noter une livraison"}
              </button>
            </div>
          </div>
          <div className="mt-1.5 flex flex-col gap-0.5 text-sm text-indigo-900">
            {!pickup && away ? <p data-remise-emporte>Emporté par le client au magasin : {away}</p> : null}
            {!pickup && delivered ? <p>Déjà livré : {delivered}</p> : null}
            <p data-remise-reste>
              Reste à {pickup ? "retirer" : "livrer"} : {list((r) => r.left)}
            </p>
          </div>
        </div>
      );
    }
    return pickup ? (
      <button type="button" data-ouvrir-remise="remise" onClick={() => show("remise")} className={dashed}>
        <PackageOpen size={16} className="shrink-0" /> Le client n&apos;emporte qu&apos;une partie ? Retrait en plusieurs fois
      </button>
    ) : (
      <div className="grid grid-cols-1 gap-2 @md:grid-cols-2">
        <button type="button" data-ouvrir-remise="magasin" onClick={() => show("magasin")} className={dashed}>
          <ShoppingBag size={16} className="shrink-0" /> Un article part tout de suite ? Retrait direct
        </button>
        <button type="button" data-ouvrir-remise="remise" onClick={() => show("remise")} className={dashed}>
          <PackageOpen size={16} className="shrink-0" /> Livraison en plusieurs fois
        </button>
      </div>
    );
  }

  return (
    <div data-remise data-remise-mode={direct ? "magasin" : "remise"} className="rounded-lg border border-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2.5">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            {direct ? <ShoppingBag size={16} className="shrink-0" /> : <PackageOpen size={16} className="shrink-0" />}
            {direct ? "Qu'est-ce que le client emporte maintenant ?" : pickup ? "Qu'est-ce que le client emporte ?" : "Qu'est-ce qui est livré ?"}
          </p>
          {direct ? <p className="mt-0.5 text-xs text-slate-500">Retrait direct : il part avec ces articles, le reste lui sera livré.</p> : null}
        </div>
        {direct ? null : (
          <button type="button" data-remise-tout onClick={() => setTaking(Object.fromEntries(rows.map((r) => [r.line.id, r.left])))} className="text-xs font-medium text-slate-900 underline underline-offset-4">
            Tout le reste
          </button>
        )}
      </div>
      <ul className="divide-y divide-slate-100">
        {rows.map((row) => {
          const { line, gone, away, delivered, left, take } = row;
          return (
            <li key={line.id} data-remise-ligne className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 ${take > 0 ? "bg-emerald-50/60" : ""}`}>
              <div className="min-w-0 flex-1 basis-40">
                <div className="break-words text-sm font-medium text-slate-900">{line.name}</div>
                <div className="text-xs text-slate-500">
                  {plural(line.quantity, "pièce")}
                  {pickup && gone > 0 ? ` · ${gone} déjà retiré${gone > 1 ? "es" : "e"}` : ""}
                  {away > 0 ? ` · ${away} emporté${away > 1 ? "es" : "e"} au magasin` : ""}
                  {!pickup && delivered > 0 ? ` · ${delivered} déjà livré${delivered > 1 ? "es" : "e"}` : ""}
                  {gone > 0 ? (
                    <>
                      {" · "}
                      <button type="button" data-remise-corriger disabled={pending} onClick={() => undo(line.id, line.name, gone)} className="font-medium text-slate-700 underline underline-offset-2">
                        Corriger
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
              {left === 0 ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-medium text-white">
                  <Check size={12} strokeWidth={2.5} /> {goneLabel(row)}
                </span>
              ) : left === 1 ? (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={take === 1}
                  aria-label={`${line.name} : ${pickup || direct ? "emporté" : "livré"} maintenant`}
                  onClick={() => set(line.id, take === 1 ? 0 : 1)}
                  className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition ${take === 1 ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"}`}
                >
                  <span className={`grid h-4 w-4 place-items-center rounded border ${take === 1 ? "border-white bg-white text-emerald-700" : "border-slate-400"}`}>{take === 1 ? <Check size={12} strokeWidth={3} /> : null}</span>
                  {pickup || direct ? "Emporté" : "Livré"}
                </button>
              ) : (
                <div className="flex shrink-0 items-center gap-1.5">
                  <button type="button" aria-label={`Moins de ${line.name}`} disabled={take === 0} onClick={() => set(line.id, take - 1)} className="grid h-10 w-10 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40">
                    <Minus size={16} />
                  </button>
                  <span className="tabular w-14 text-center text-sm font-semibold text-slate-900" aria-live="polite">
                    {take} <span className="font-normal text-slate-400">/ {left}</span>
                  </span>
                  <button type="button" aria-label={`Plus de ${line.name}`} disabled={take >= left} onClick={() => set(line.id, take + 1)} className="grid h-10 w-10 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40">
                    <Plus size={16} />
                  </button>
                  <button type="button" onClick={() => set(line.id, left)} className="ml-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-700 underline underline-offset-2">
                    Tout
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-3 py-2.5">
        <button type="button" data-remise-enregistrer disabled={pending || pieces === 0} onClick={save} className={`${buttonPrimary} flex-1 justify-center sm:flex-none`}>
          {pending ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
          {pieces === 0
            ? direct
              ? "Noter le retrait direct"
              : pickup
                ? "Noter le retrait"
                : "Noter la livraison"
            : everything
              ? direct
                ? "Le client emporte tout : clôturer le bon"
                : `Tout est ${done} : clôturer le bon`
              : `Noter ${plural(pieces, "pièce")} ${done}${pieces > 1 ? "es" : "e"}`}
        </button>
        <button type="button" disabled={pending} onClick={() => setOpen(null)} className={buttonSecondary}>
          Fermer
        </button>
        {pieces > 0 && !everything ? <span className="text-xs text-slate-500">Il restera {plural(state.rest - pieces, "pièce")} à {pickup ? "retirer" : "livrer"}.</span> : null}
      </div>
    </div>
  );
}

/** Bon noté « retiré » alors que le client n'a rien emporté : on reprogramme le retrait, sans refaire le bon. */
function ReopenPickup({ order }: { order: Order }) {
  const { pending, run } = useAction();
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" data-reprogrammer-retrait onClick={() => setOpen(true)} className={`${buttonPrimary} w-full justify-center sm:w-auto`}>
        <CalendarClock size={16} /> Pas encore retiré ? Programmer le retrait
      </button>
    );
  }
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
      <p className="text-sm font-semibold text-slate-900">Quand le client vient-il chercher sa commande ?</p>
      <p className="mb-3 mt-0.5 text-xs text-slate-500">Le bon repasse en cours et les articles restent mis de côté pour lui. S&apos;il a déjà emporté une partie, notez-la juste après avec « Retrait en plusieurs fois ».</p>
      <PickupWhen pending={pending} onCancel={() => setOpen(false)} onSave={(date, slot, time) => run(() => reopenPickup(order.id, date, slot, time), "Retrait programmé : le bon est de nouveau en cours")} />
    </div>
  );
}

export default function OrderActions({ order }: { order: Order }) {
  const { pending, run } = useAction();
  if (order.status === "cancelled") return null;
  // Bon déjà livré ou retiré : reprogrammer un retrait noté trop vite, ou annuler un bon fait par erreur.
  if (order.status === "done") {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-sm text-slate-600">Ce bon est clôturé. S&apos;il a été fait par erreur, vous pouvez encore l&apos;annuler. Pour un retour du client, ouvrez plutôt un SAV.</p>
        {isPickup(order) ? <ReopenPickup order={order} /> : null}
        <CancelControl order={order} full />
      </div>
    );
  }
  const complete = isStockComplete(order);
  const pickup = isPickup(order);
  return (
    // Le nombre de colonnes suit la largeur du cadre (et non de l'écran) : le menu de gauche ne serre plus les boutons.
    <div className="@container flex flex-col gap-4">
      <ScheduleControl order={order} />
      <div data-actions-bon className="grid grid-cols-1 gap-2 @md:grid-cols-2 @2xl:grid-cols-3">
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => setPrepared(order.id, !order.prepared), order.prepared ? "Préparation annulée" : "Commande marquée préparée")}
          className={`${buttonSecondary} justify-center`}
        >
          <PackageCheck size={16} /> {order.prepared ? "Annuler la préparation" : "Marquer préparée"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => completeOrder(order.id), pickup ? "Commande retirée" : "Commande livrée")}
          className={`${buttonPrimary} order-first justify-center @md:col-span-2 @2xl:order-none @2xl:col-span-1`}
        >
          <Check size={16} /> {pickup ? "Marquer retirée" : "Marquer livrée"}
        </button>
        <CancelControl order={order} />
      </div>
      <HandoverControl order={order} />
      {!complete ? <p className="text-xs text-slate-500">Un article n&apos;est pas compté en stock : la commande peut quand même être préparée et livrée.</p> : null}
    </div>
  );
}
