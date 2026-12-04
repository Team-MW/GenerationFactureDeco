"use client";

import { Loader2 } from "lucide-react";
import { setInvoiceDiscountShown, setPaymentDate } from "@/app/commandes/actions";
import { eur } from "@/lib/format";
import { methodLabel, parisDate } from "@/lib/orders/logic";
import type { Order } from "@/lib/orders/types";
import { useAction } from "./OrderActions";
import { inputClass } from "./bits";

/** Réglages de la facture d'une commande : afficher ou non la réduction, et corriger la date de chaque règlement. */
export default function InvoiceOptions({ order, hasDiscount, today }: { order: Order; hasDiscount: boolean; today: string }) {
  const { pending, run } = useAction();
  const payments = order.payments.map((payment, index) => ({ payment, index })).filter(({ payment }) => payment.amount > 0);

  return (
    <div className="flex flex-col gap-4 text-sm">
      {hasDiscount ? (
        <label className="flex cursor-pointer items-start gap-2">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-black"
            checked={!order.invoice?.hideDiscount}
            disabled={pending}
            onChange={(e) => run(() => setInvoiceDiscountShown(order.id, e.target.checked), e.target.checked ? "Réduction affichée sur la facture" : "Réduction masquée sur la facture")}
          />
          <span>
            <span className="font-medium text-slate-900">Afficher la réduction sur la facture</span>
            <span className="block text-xs text-slate-500">Décochée : la ligne « Réduction » disparaît et les prix des articles sont montrés réduction déduite. Le total reste le même.</span>
          </span>
        </label>
      ) : null}
      <div>
        <p className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-700">
          Date des règlements sur la facture {pending ? <Loader2 size={13} className="animate-spin" /> : null}
        </p>
        {payments.length ? (
          <ul className="flex flex-col gap-3">
            {payments.map(({ payment, index }) => (
              <li key={`${index}-${payment.at}`}>
                {/* Le règlement sur une ligne, sa date en dessous : tout tient dans la carte, même étroite. */}
                <div className="mb-1 flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-slate-600">{methodLabel(payment) || "Règlement"}</span>
                  <span className="tabular shrink-0 font-medium text-slate-900">{eur(payment.amount)}</span>
                </div>
                <input
                  type="date"
                  aria-label={`Date du règlement de ${eur(payment.amount)}`}
                  className={inputClass}
                  defaultValue={parisDate(payment.at)}
                  max={today}
                  disabled={pending}
                  onChange={(e) => {
                    const date = e.target.value;
                    // Une date effacée ou en cours de saisie n'est pas enregistrée.
                    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today && date !== parisDate(payment.at)) run(() => setPaymentDate(order.id, index, date), "Date du règlement corrigée");
                  }}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-slate-500">Aucun règlement enregistré pour l&apos;instant.</p>
        )}
      </div>
    </div>
  );
}
