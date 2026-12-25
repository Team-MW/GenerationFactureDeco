"use client";

import { Loader2, Trash2, Undo2, X } from "lucide-react";
import { restoreArticle } from "@/app/commandes/actions";
import { eur } from "@/lib/format";
import type { TrashLine } from "@/lib/orders/trash";
import { buttonSecondary } from "../ui";
import { useAction } from "./OrderActions";

const when = (iso: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/**
 * Corbeille du stock : les articles supprimés ne sont que retirés de l'affichage. Ils sont gardés ici avec toute
 * leur fiche, et « Remettre dans le stock » les fait revenir tels qu'ils étaient.
 */
export default function StockTrash({ items, onClose }: { items: TrashLine[]; onClose: () => void }) {
  const { pending, run } = useAction();
  return (
    <div data-corbeille className="border-b border-slate-200 bg-slate-50 px-3 py-3 sm:px-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Trash2 size={16} className="shrink-0 text-slate-500" /> Corbeille : {items.length} article{items.length > 1 ? "s" : ""} supprimé{items.length > 1 ? "s" : ""}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">Un article supprimé disparaît seulement de l&apos;affichage : sa fiche, son prix, sa quantité et sa photo sont gardés ici. « Remettre » le fait revenir tel quel.</p>
        </div>
        <button type="button" onClick={onClose} className={`${buttonSecondary} px-2.5 py-1.5 text-xs`}>
          <X size={14} /> Fermer
        </button>
      </div>
      {items.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white px-3 py-6 text-center text-sm text-slate-500">La corbeille est vide.</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {items.map((item) => (
            <li key={item.id} data-article-supprime className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 text-sm">
              <div className="min-w-0 flex-1 basis-48">
                <div className="break-words font-medium text-slate-900">{item.label}</div>
                <div className="tabular break-words text-xs text-slate-500">
                  {[item.category, `${item.stock} en stock`, item.price > 0 ? eur(item.price) : "", item.reference].filter(Boolean).join(" · ")}
                </div>
                <div className="text-xs text-slate-400">
                  Supprimé le {when(item.at)}
                  {item.by ? ` par ${item.by}` : ""}
                </div>
              </div>
              <button type="button" data-remettre disabled={pending} onClick={() => run(() => restoreArticle(item.id), `« ${item.label} » remis dans le stock`)} className={`${buttonSecondary} shrink-0 px-2.5 py-1.5 text-xs`}>
                {pending ? <Loader2 size={14} className="animate-spin" /> : <Undo2 size={14} />} Remettre dans le stock
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
