"use client";

import { Loader2, PencilLine, Save } from "lucide-react";
import { useState } from "react";
import { setCustomerDetails } from "@/app/commandes/actions";
import type { Order } from "@/lib/orders/types";
import { AddressInput, PhoneInput, formatPhone } from "../ContactInputs";
import { buttonPrimary, buttonSecondary } from "../ui";
import { useAction } from "./OrderActions";
import { inputClass } from "./bits";

const labelClass = "mb-1 block text-xs font-medium text-slate-700";

/** Correction des coordonnées du client sur une commande : une adresse mal saisie se rattrape sans refaire le bon. */
export default function CustomerEdit({ order }: { order: Order }) {
  const { pending, run } = useAction();
  const [open, setOpen] = useState(false);
  const initial = () => ({ name: order.customer.name, phone: formatPhone(order.customer.phone), address: order.customer.address, postalCode: order.customer.postalCode, city: order.customer.city, notes: order.customer.notes ?? "" });
  const [customer, setCustomer] = useState(initial);
  const pickup = order.delivery.mode === "retrait";

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setCustomer(initial());
          setOpen(true);
        }}
        className={`${buttonSecondary} mt-3`}
      >
        <PencilLine size={16} /> Modifier les coordonnées
      </button>
    );
  }
  return (
    <form
      className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        run(async () => {
          const result = await setCustomerDetails(order.id, customer);
          if (result.ok) setOpen(false);
          return result;
        }, "Coordonnées enregistrées");
      }}
    >
      <label className="block">
        <span className={labelClass}>Nom du client</span>
        <input className={inputClass} value={customer.name} onChange={(e) => setCustomer((c) => ({ ...c, name: e.target.value }))} required />
      </label>
      <label className="block">
        <span className={labelClass}>Téléphone</span>
        <PhoneInput className={inputClass} value={customer.phone} onChange={(phone) => setCustomer((c) => ({ ...c, phone }))} />
      </label>
      <label className="block">
        <span className={labelClass}>Adresse</span>
        <AddressInput className={inputClass} value={customer.address} onChange={(address) => setCustomer((c) => ({ ...c, address }))} onPick={(picked) => setCustomer((c) => ({ ...c, ...picked }))} required={!pickup} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label>
          <span className={labelClass}>Code postal</span>
          <input className={inputClass} inputMode="numeric" maxLength={5} value={customer.postalCode} onChange={(e) => setCustomer((c) => ({ ...c, postalCode: e.target.value.replace(/\D/g, "").slice(0, 5) }))} />
        </label>
        <label>
          <span className={labelClass}>Ville</span>
          <input className={inputClass} value={customer.city} onChange={(e) => setCustomer((c) => ({ ...c, city: e.target.value }))} required={!pickup} />
        </label>
      </div>
      <label className="block">
        <span className={labelClass}>Note (étage, digicode…)</span>
        <textarea className={`${inputClass} min-h-[56px]`} value={customer.notes} onChange={(e) => setCustomer((c) => ({ ...c, notes: e.target.value }))} />
      </label>
      {order.signature ? <p className="text-xs text-slate-500">Le bon déjà signé par le client garde les coordonnées du jour de la signature.</p> : null}
      <div className="flex flex-wrap gap-2 pt-1">
        <button type="submit" disabled={pending} className={buttonPrimary}>
          {pending ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Enregistrer
        </button>
        <button type="button" onClick={() => setOpen(false)} className={buttonSecondary}>
          Annuler
        </button>
      </div>
    </form>
  );
}
