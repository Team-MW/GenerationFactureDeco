"use client";

import { Loader2, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { renameEvent, setOrderEvent } from "@/app/commandes/actions";
import { toast } from "@/lib/client";
import { DEFAULT_EVENT } from "@/lib/orders/events";
import { buttonPrimary, buttonSecondary } from "../ui";
import { useAction } from "./OrderActions";
import { inputClass } from "./bits";

/** Fiche d'un bon : le ranger dans un événement, en changer ou l'en sortir. */
export function OrderEvent({ orderId, value, events }: { orderId: string; value: string; events: string[] }) {
  const { pending, run } = useAction();
  const names = events.length ? events : [DEFAULT_EVENT];
  return (
    <label className="block text-sm">
      <span className="mb-1 flex items-center gap-2 text-xs font-medium text-slate-700">
        Événement {pending ? <Loader2 size={13} className="animate-spin" /> : null}
      </span>
      <select aria-label="Événement" className={inputClass} value={value} disabled={pending} onChange={(e) => run(() => setOrderEvent(orderId, e.target.value), e.target.value ? `Bon rangé dans « ${e.target.value} »` : "Bon sorti de l'événement")}>
        <option value="">Aucun (vente au magasin)</option>
        {names.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Corrige le nom d'un événement : tous ses bons suivent. */
export function RenameEvent({ name }: { name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(name);
  const [saving, setSaving] = useState(false);
  if (!open)
    return (
      <button type="button" data-renommer-evenement onClick={() => { setValue(name); setOpen(true); }} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900">
        <Pencil size={14} /> Renommer
      </button>
    );
  return (
    <form
      className="flex w-full flex-wrap gap-2 sm:w-auto"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        const result = await renameEvent(name, value);
        setSaving(false);
        if (!result.ok) return toast(result.error, "error");
        toast("Événement renommé");
        setOpen(false);
        router.replace(`/commandes/evenements?nom=${encodeURIComponent(result.data)}`);
      }}
    >
      <input autoFocus aria-label="Nouveau nom de l'événement" maxLength={60} className={`${inputClass} sm:w-64`} value={value} onChange={(e) => setValue(e.target.value)} />
      <button type="submit" disabled={saving} className={buttonPrimary}>
        Enregistrer
      </button>
      <button type="button" onClick={() => setOpen(false)} className={buttonSecondary}>
        Annuler
      </button>
    </form>
  );
}
