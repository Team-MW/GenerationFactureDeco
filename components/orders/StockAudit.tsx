"use client";

import { AlertTriangle, CheckCircle2, FolderInput, Loader2, Search, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { fileArticles } from "@/app/commandes/actions";
import { auditStock, type AuditItem, type AuditSource } from "@/lib/orders/audit";
import { buttonPrimary, buttonSecondary } from "../ui";
import { useAction } from "./OrderActions";
import { inputClass } from "./bits";

/** Au-delà, la liste se replie : « Voir les 12 autres ». */
const SHOWN = 6;

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

function Section({ id, title, count, hint, children }: { id: string; title: string; count: number; hint: string; children: ReactNode }) {
  return (
    <section data-analyse={id} className="rounded-lg border border-slate-200 bg-white">
      <header className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 border-b border-slate-100 px-3 py-2">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <span className="tabular rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">{count}</span>
        <p className="basis-full text-xs text-slate-500">{hint}</p>
      </header>
      <div className="divide-y divide-slate-100">{children}</div>
    </section>
  );
}

/** Lignes de produits, repliées au-delà de quelques-unes. `action` : ce qu'on peut faire sur chaque ligne. */
function Items({ items, onShow, action }: { items: AuditItem[]; onShow: (text: string) => void; action?: (item: AuditItem) => ReactNode }) {
  const [all, setAll] = useState(false);
  const list = all ? items : items.slice(0, SHOWN);
  return (
    <ul className="divide-y divide-slate-100">
      {list.map((entry) => (
        <li key={entry.id} data-analyse-produit className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 text-sm">
          <div className="min-w-0 flex-1 basis-48">
            <div className="break-words font-medium text-slate-900">{entry.label}</div>
            <div className="tabular break-all text-xs text-slate-500">
              {[entry.category || "Sans catégorie", `${entry.stock} en stock`, entry.reference].filter(Boolean).join(" · ")}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {action?.(entry)}
            <button type="button" onClick={() => onShow(entry.reference || entry.label)} className={`${buttonSecondary} px-2.5 py-1.5 text-xs`} title="Afficher ce produit dans le stock">
              <Search size={14} /> Voir
            </button>
          </div>
        </li>
      ))}
      {items.length > SHOWN ? (
        <li className="px-3 py-2">
          <button type="button" onClick={() => setAll(!all)} className="text-xs font-medium text-slate-700 underline hover:text-slate-950">
            {all ? "Replier la liste" : `Voir les ${items.length - SHOWN} autres`}
          </button>
        </li>
      ) : null}
    </ul>
  );
}

/**
 * Analyse du stock, sur les produits tels qu'ils sont à l'instant : fiches mal rangées, sans catégorie,
 * catégories écrites de deux façons, chiffres à vérifier. Chaque rangement proposé se fait d'un clic.
 */
export default function StockAudit({ rows, categories, onShow, onClose }: { rows: AuditSource[]; categories: string[]; onShow: (text: string) => void; onClose: () => void }) {
  const report = useMemo(() => auditStock(rows), [rows]);
  const { pending, run } = useAction();
  const file = (ids: string[], category: string) => run(() => fileArticles(ids, category), ids.length > 1 ? `${ids.length} produits rangés dans « ${category} »` : `Rangé dans « ${category} »`);

  // Vue d'ensemble : chaque catégorie avec son nombre de produits et de pièces en stock.
  const overview = useMemo(() => {
    const byCategory = new Map<string, { products: number; pieces: number }>();
    for (const row of rows) {
      const entry = byCategory.get(row.category) ?? { products: 0, pieces: 0 };
      entry.products += 1;
      entry.pieces += Math.max(0, row.stock);
      byCategory.set(row.category, entry);
    }
    return [...byCategory.entries()].sort((a, b) => (a[0] === "" ? 1 : b[0] === "" ? -1 : a[0].localeCompare(b[0], "fr")));
  }, [rows]);

  const small = `${buttonSecondary} px-2.5 py-1.5 text-xs`;

  return (
    <div data-analyse-stock className="border-b border-slate-200 bg-slate-50 px-3 py-3 sm:px-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            {report.count > 0 ? <AlertTriangle size={16} className="shrink-0 text-amber-600" /> : <CheckCircle2 size={16} className="shrink-0 text-emerald-600" />}
            <span data-analyse-resume>{report.count > 0 ? `Analyse du stock : ${plural(report.count, "point à regarder", "points à regarder")}` : "Analyse du stock : tout est bien rangé"}</span>
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {plural(rows.length, "produit analysé", "produits analysés")}, tels qu&apos;ils sont en ce moment. Rien n&apos;est modifié tant que vous ne cliquez pas sur « Ranger ».
          </p>
        </div>
        <button type="button" onClick={onClose} className={small}>
          <X size={14} /> Fermer
        </button>
      </div>

      <ul data-analyse-categories className="mb-3 flex flex-wrap gap-1.5">
        {overview.map(([name, entry]) => (
          <li key={name || "—"} className={`tabular rounded-full border px-2.5 py-1 text-xs ${name ? "border-slate-200 bg-white text-slate-700" : "border-amber-300 bg-amber-50 text-amber-900"}`}>
            <span className="font-medium">{name || "Sans catégorie"}</span> · {plural(entry.products, "produit", "produits")} · {plural(entry.pieces, "pièce", "pièces")}
          </li>
        ))}
      </ul>

      <div className="grid gap-3">
        {report.moves.length > 0 ? (
          <Section
            id="mal-ranges"
            title="Produits mal rangés"
            count={report.moves.reduce((total, move) => total + move.items.length, 0)}
            hint="Le nom du produit dit un type de meuble, mais il n'est pas dans la catégorie de ce type : on ne le voit donc pas en filtrant par catégorie."
          >
            {report.moves.map((move) => (
              <div key={`${move.from}→${move.to}`} data-analyse-rangement={move.to}>
                <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50/60 px-3 py-2">
                  <p className="min-w-0 flex-1 basis-48 text-xs text-slate-700">
                    {plural(move.items.length, "produit", "produits")} {move.from ? <>dans « <strong>{move.from}</strong> »</> : <strong>sans catégorie</strong>}, à ranger dans « <strong>{move.to}</strong> »
                    {move.created ? " (cette catégorie sera créée)" : ""}.
                  </p>
                  <button type="button" data-analyse-tout-ranger disabled={pending} onClick={() => file(move.items.map((entry) => entry.id), move.to)} className={`${buttonPrimary} px-2.5 py-1.5 text-xs`}>
                    {pending ? <Loader2 size={14} className="animate-spin" /> : <FolderInput size={14} />} Ranger {move.items.length > 1 ? `les ${move.items.length}` : "ce produit"} dans « {move.to} »
                  </button>
                </div>
                <Items
                  items={move.items}
                  onShow={onShow}
                  action={(entry) => (
                    <button type="button" data-analyse-ranger disabled={pending} onClick={() => file([entry.id], move.to)} className={small}>
                      <FolderInput size={14} /> Ranger
                    </button>
                  )}
                />
              </div>
            ))}
          </Section>
        ) : null}

        {report.uncategorized.length > 0 ? (
          <Section id="sans-categorie" title="Rangés dans « Divers »" count={report.uncategorized.length} hint="Le logiciel n'a pas su dire ce que sont ces produits d'après leur nom : il les a mis dans « Divers ». Choisissez leur vraie catégorie.">
            <Items
              items={report.uncategorized}
              onShow={onShow}
              action={(entry) => (
                <select
                  className={`${inputClass} w-auto max-w-[11rem] py-1.5 text-xs`}
                  aria-label={`Catégorie de ${entry.label}`}
                  value=""
                  disabled={pending}
                  onChange={(e) => {
                    if (e.target.value) file([entry.id], e.target.value);
                  }}
                >
                  <option value="">Ranger dans…</option>
                  {categories.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            />
          </Section>
        ) : null}

        {report.twins.length > 0 ? (
          <Section id="categories-en-double" title="Catégories écrites de deux façons" count={report.twins.length} hint="La même catégorie existe sous deux écritures : les produits sont coupés en deux listes.">
            {report.twins.map((twin) =>
              twin.others.map((other) => (
                <div key={other.name} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <p className="min-w-0 flex-1 basis-48 text-sm text-slate-700">
                    « <strong>{other.name}</strong> » ({plural(other.items.length, "produit", "produits")}) et « <strong>{twin.keep}</strong> »
                  </p>
                  <button type="button" data-analyse-fusionner disabled={pending} onClick={() => file(other.items.map((entry) => entry.id), twin.keep)} className={`${buttonPrimary} px-2.5 py-1.5 text-xs`}>
                    <FolderInput size={14} /> Tout mettre dans « {twin.keep} »
                  </button>
                </div>
              )),
            )}
          </Section>
        ) : null}

        {report.negative.length > 0 ? (
          <Section id="stock-negatif" title="Stock négatif" count={report.negative.length} hint="Un stock ne peut pas être en dessous de zéro : recomptez ces produits.">
            <Items items={report.negative} onShow={onShow} />
          </Section>
        ) : null}

        {report.unpriced.length > 0 ? (
          <Section id="sans-prix" title="En stock sans prix de vente" count={report.unpriced.length} hint="Ces produits sont en stock mais leur prix de vente est à 0 € : ils ne comptent pas dans la valeur du stock.">
            <Items items={report.unpriced} onShow={onShow} />
          </Section>
        ) : null}

        {report.duplicates.length > 0 ? (
          <Section id="doublons" title="Fiches qui se ressemblent" count={report.duplicates.length} hint="Même modèle, mêmes dimensions, même coloris et même local : c'est peut-être le même produit saisi deux fois. À vérifier.">
            {report.duplicates.map((group) => (
              <Items key={group.map((entry) => entry.id).join("-")} items={group} onShow={onShow} />
            ))}
          </Section>
        ) : null}
      </div>
    </div>
  );
}
