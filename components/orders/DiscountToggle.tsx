"use client";

import { setBonDiscountShown } from "@/app/commandes/actions";
import { useAction } from "./OrderActions";

/** Case « Afficher la réduction sur le bon de commande » de la fiche commande. */
export default function DiscountToggle({ orderId, hidden }: { orderId: string; hidden: boolean }) {
  const { pending, run } = useAction();
  return (
    <label className="flex cursor-pointer items-start gap-2 text-sm">
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 accent-black"
        checked={!hidden}
        disabled={pending}
        onChange={(e) => run(() => setBonDiscountShown(orderId, e.target.checked), e.target.checked ? "Réduction affichée sur le bon" : "Réduction masquée sur le bon")}
      />
      <span>
        <span className="font-medium text-slate-900">Afficher la réduction sur le bon de commande</span>
        <span className="block text-xs text-slate-500">Décochée : la ligne « Réduction » disparaît et les prix des articles sont montrés réduction déduite. Le total reste le même.</span>
      </span>
    </label>
  );
}
