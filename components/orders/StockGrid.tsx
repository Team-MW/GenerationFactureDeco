"use client";

import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, ChevronsUpDown, ClipboardCheck, Download, Loader2, Pencil, Plus, Search, Trash2, Upload, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { addSize, importArticles, importInventory, setArticleCost, setArticlePrice, setStock } from "@/app/commandes/actions";
import { isInventory, matchInventory, parseInventory, type InventoryLine } from "@/lib/orders/inventory";
import { auditStock } from "@/lib/orders/audit";
import { toast } from "@/lib/client";
import { eur } from "@/lib/format";
import { parseProducts, productsToCsv, type ProductLine } from "@/lib/orders/csv";
import { LOCATIONS, locationLabel, sizeText } from "@/lib/orders/logic";
import { categoryOptions, configSummary, groupModels, matchesCategory, modelOf } from "@/lib/orders/models";
import type { PhotoIndex } from "@/lib/orders/photos";
import type { TrashLine } from "@/lib/orders/trash";
import { VAT_RATE, landedCost, margin as productMargin, profitability, proposePrice, transportPerUnit, type ChargeRate, type PriceProposal, type CostItem, type PricingSettings, type Transport } from "@/lib/orders/pricing";
import { sellable, stockValue, type StockRow } from "@/lib/orders/stock";
import type { Result } from "@/lib/orders/types";
import { Card, buttonPrimary, buttonSecondary } from "../ui";
import { useAction } from "./OrderActions";
import ProductPhoto from "./ProductPhoto";
import StockAudit from "./StockAudit";
import StockTrash from "./StockTrash";
import { ArticleForm, DeleteArticle, StockEntry, type PriceEngine } from "./StockTable";
import { inputClass } from "./bits";

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const num = (s: string) => Number(String(s).replace(/\s/g, "").replace(",", "."));

type SortKey = "name" | "category" | "supplier" | "cost" | "transport" | "auto" | "floor" | "price" | "margin" | "stock" | "reserved" | "waiting";
type Only = "" | "stock" | "rupture" | "attente" | "prix" | "achat";

const COLUMNS: { key: SortKey; label: string; numeric?: boolean }[] = [
  { key: "name", label: "Produit" },
  { key: "category", label: "Catégorie" },
  { key: "supplier", label: "Fournisseur" },
  { key: "cost", label: "Achat", numeric: true },
  { key: "transport", label: "Transport", numeric: true },
  { key: "auto", label: "Prix auto", numeric: true },
  { key: "floor", label: "Prix plancher", numeric: true },
  { key: "price", label: "Vente TTC", numeric: true },
  { key: "margin", label: "Bénéfice", numeric: true },
  { key: "stock", label: "Disponible", numeric: true },
  { key: "reserved", label: "Réservé", numeric: true },
  { key: "waiting", label: "En attente", numeric: true },
];

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    // Tuile sur une seule ligne : la place est laissée à la liste des produits. Le détail apparaît au survol.
    <Card className="flex items-baseline justify-between gap-2 px-3 py-2">
      <span className="truncate text-[11px] font-medium uppercase tracking-wide text-slate-500" title={hint}>
        {label}
      </span>
      <span data-tuile={label} className="tabular shrink-0 text-base font-semibold text-slate-900" title={hint}>
        {value}
      </span>
    </Card>
  );
}

/**
 * Valeur modifiable sur place : un clic ouvre le champ, Entrée (ou un clic ailleurs) enregistre, Échap annule.
 * Sert au comptage du stock et à la saisie rapide des prix.
 */
export function QuickEdit({ value, label, display, save, done, decimal = false }: { value: number; label: string; display: React.ReactNode; save: (next: number) => Promise<Result<unknown>>; done: string; decimal?: boolean }) {
  const { pending, run } = useAction();
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const next = num(draft);
    setDraft(null);
    if (draft.trim() === "" || !Number.isFinite(next) || next < 0 || next === value) return;
    run(() => save(decimal ? next : Math.floor(next)), done);
  };
  if (draft !== null) {
    return (
      <input
        autoFocus
        className={`${inputClass} ml-auto w-24 text-right`}
        inputMode={decimal ? "decimal" : "numeric"}
        aria-label={label}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") setDraft(null);
        }}
      />
    );
  }
  return (
    <button type="button" disabled={pending} title="Cliquer pour modifier" aria-label={label} onClick={() => setDraft(value > 0 || !decimal ? String(value).replace(".", ",") : "")} className="ml-auto inline-flex min-w-[3rem] items-center justify-end gap-1 rounded-md border border-transparent px-2 py-1 hover:border-slate-300 hover:bg-white">
      {pending ? <Loader2 size={14} className="animate-spin text-slate-400" /> : display}
    </button>
  );
}

type Proposals = Map<string, PriceProposal | null>;

/**
 * Un repère de prix calculé par le moteur (prix automatique ou prix plancher), avec un bouton pour en faire le prix
 * de vente. `warn` : le repère est en rouge (prix automatique qui ne couvre pas les frais).
 */
function PriceMark({ id, name, value, apply = value, current, warn, note }: { id: string; name: string; value: number; apply?: number; current: number; warn?: boolean; note?: string }) {
  const { pending, run } = useAction();
  return (
    <div className="text-right">
      <div className={`font-medium ${warn ? "text-rose-700" : "text-slate-900"}`}>{eur(value)}</div>
      {note ? <div className={`text-[11px] ${warn ? "text-rose-700" : "text-slate-500"}`}>{note}</div> : null}
      {current !== apply ? (
        <button type="button" disabled={pending} onClick={() => run(() => setArticlePrice(id, apply), `${name} : ${eur(apply)}`)} aria-label={`Mettre ${name} à ${eur(apply)}`} title={`Mettre le prix de vente à ${eur(apply)}`} className="text-[11px] font-medium text-slate-500 underline underline-offset-2 hover:text-slate-900 disabled:opacity-50">
          {pending ? "…" : "appliquer"}
        </button>
      ) : (
        <div className="text-[11px] text-emerald-700">prix actuel</div>
      )}
    </div>
  );
}

/** Les deux cases « prix automatique » et « prix plancher » d'une ligne du stock. */
function PriceCells({ article, proposal, pad }: { article: StockRow; proposal: PriceProposal | null | undefined; pad: string }) {
  const empty = <span className="text-slate-300">—</span>;
  const label = [article.name, article.dimensions, article.color].filter(Boolean).join(" ");
  return (
    <>
      <td data-prix-propose className={`tabular whitespace-nowrap ${pad} text-right`}>{proposal ? <PriceMark id={article.id} name={label} value={proposal.autoTtc} current={article.price} warn={!proposal.autoCovers} note={proposal.autoCovers ? undefined : "ne couvre pas les frais"} /> : empty}</td>
      <td data-prix-plancher className={`tabular whitespace-nowrap ${pad} text-right`}>{proposal ? <PriceMark id={article.id} name={label} value={proposal.floorTtc} apply={proposal.floorRoundedTtc} current={article.price} /> : empty}</td>
    </>
  );
}

/** Prix de vente modifiable sur place, signalé en rouge quand il est sous le prix plancher. */
function SalePrice({ article, proposal }: { article: StockRow; proposal: PriceProposal | null | undefined }) {
  const below = !!proposal?.belowFloor;
  return (
    <>
      <div className="flex">
        <QuickEdit
          decimal
          value={article.price}
          label={`Prix de ${article.name} ${article.dimensions} ${article.color}`.trim()}
          done="Prix enregistré"
          save={(next) => setArticlePrice(article.id, next)}
          display={article.price > 0 ? <span className={`font-semibold ${below ? "text-rose-700" : "text-slate-900"}`}>{eur(article.price)}</span> : <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">À définir</span>}
        />
      </div>
      {below ? <div data-sous-plancher className="ml-auto max-w-[7.5rem] whitespace-normal pr-2 text-right text-[11px] font-medium leading-tight text-rose-700">sous le plancher : vente à perte</div> : null}
    </>
  );
}

/** Import d'un fichier de produits : aperçu de ce qui sera créé ou mis à jour, puis confirmation. */
function ImportPanel({ rows, onClose }: { rows: StockRow[]; onClose: () => void }) {
  const { pending, run } = useAction();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; lines: ProductLine[]; hasStock: boolean; hasPrice: boolean } | null>(null);
  const [perLine, setPerLine] = useState("1");
  const known = useMemo(() => new Set(rows.filter((r) => r.reference).map((r) => r.reference.toLowerCase())), [rows]);
  const updated = file ? file.lines.filter((l) => l.reference && known.has(l.reference.toLowerCase())).length : 0;

  const [inventory, setInventory] = useState<{ name: string; lines: InventoryLine[] } | null>(null);
  const matches = useMemo(() => (inventory ? matchInventory(inventory.lines, rows) : []), [inventory, rows]);

  const read = async (picked: File | undefined) => {
    if (!picked) return;
    try {
      if (picked.size > 2 * 1024 * 1024) throw new Error("Fichier trop volumineux (2 Mo maximum).");
      const content = await picked.text();
      setInventory(null);
      setFile(null);
      // Inventaire fournisseur (modèle, référence couleur, type, showroom…) : lecture et aperçu dédiés.
      if (isInventory(content)) return setInventory({ name: picked.name, lines: parseInventory(content).lines });
      setFile({ name: picked.name, ...parseProducts(content) });
    } catch (error) {
      setFile(null);
      setInventory(null);
      toast(error instanceof Error ? error.message : "Fichier illisible.", "error");
    }
  };

  return (
    <div className="border-b border-slate-100 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <input ref={input} type="file" accept=".csv,text/csv" className="hidden" aria-label="Fichier de produits" onChange={(e) => read(e.target.files?.[0])} />
        <button type="button" onClick={() => input.current?.click()} className={buttonSecondary}>
          <Upload size={16} /> {file ? "Choisir un autre fichier" : "Choisir un fichier CSV"}
        </button>
        <p className="min-w-0 flex-1 text-xs text-slate-500">Colonnes reconnues : reference ; nom ; categorie ; dimensions ; coloris ; prix ; fournisseur ; prix_achat ; stock ; depot (Portet ou Mirail). Un produit déjà présent (même référence) est mis à jour, jamais créé en double. Un inventaire fournisseur (Modèle, Référence, Couleur / Tissu, Type, Qté ShowRoom, Qté Stock, Fournisseur) est reconnu tout seul.</p>
      </div>
      {inventory ? (
        <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3 text-sm">
          <div className="font-medium text-slate-900">
            {inventory.name} · inventaire fournisseur · {inventory.lines.length} ligne{inventory.lines.length > 1 ? "s" : ""} · {inventory.lines.reduce((t, l) => t + l.stock, 0)} pièces dont {inventory.lines.reduce((t, l) => t + l.showroom, 0)} au showroom
          </div>
          <ul className="mt-1 list-inside list-disc text-slate-600">
            <li>
              {matches.filter((m) => !m).length} nouveau{matches.filter((m) => !m).length > 1 ? "x" : ""} produit{matches.filter((m) => !m).length > 1 ? "s" : ""}, {matches.filter(Boolean).length} déjà au catalogue (stock et fiche mis à jour, prix conservé)
            </li>
            <li>Un même modèle dans un autre tissu, une autre couleur, un autre côté ou chez un autre fournisseur reste un produit séparé.</li>
            <li>Les quantités du fichier remplacent le stock disponible de ces produits. Les nouveaux produits arrivent sans prix de vente.</li>
            {inventory.lines.some((l) => l.notes.length) ? <li className="text-amber-800">{inventory.lines.filter((l) => l.notes.length).length} ligne{inventory.lines.filter((l) => l.notes.length).length > 1 ? "s" : ""} à vérifier (en orange ci-dessous) : elles sont importées telles quelles.</li> : null}
          </ul>
          <div className="mt-3 max-h-[420px] overflow-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[980px] text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  {["Ligne", "Dans le fichier", "Produit", "Configuration", "Tissu", "Code", "Fournisseur", "Showroom", "Total", "Résultat"].map((label) => (
                    <th key={label} scope="col" className="px-2.5 py-2 font-medium">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inventory.lines.map((line, index) => {
                  const known = matches[index] ? rows.find((r) => r.id === matches[index]) : undefined;
                  return (
                    <tr key={line.row} className={line.notes.length ? "bg-amber-50/60" : ""}>
                      <td className="tabular px-2.5 py-1.5 text-slate-500">{line.row}</td>
                      <td className="px-2.5 py-1.5 text-slate-500">{[line.raw.model, line.raw.code, line.raw.color, line.raw.type].filter(Boolean).join(" · ")}</td>
                      <td className="px-2.5 py-1.5">
                        <div className="font-medium text-slate-900">{line.name}</div>
                        <div className="text-slate-500">{line.category} · {line.color}</div>
                        {line.notes.map((note) => (
                          <div key={note} className="text-amber-800">
                            {note}
                          </div>
                        ))}
                      </td>
                      <td className="px-2.5 py-1.5 text-slate-700">{line.dimensions || "—"}</td>
                      <td className="px-2.5 py-1.5 text-slate-700">{line.fabric || "—"}</td>
                      <td className="tabular px-2.5 py-1.5 text-slate-700">{line.colorCode || "—"}</td>
                      <td className="px-2.5 py-1.5 text-slate-700">{line.supplier || "—"}</td>
                      <td className="tabular px-2.5 py-1.5 text-slate-700">{line.showroom || "—"}</td>
                      <td className="tabular px-2.5 py-1.5 font-semibold text-slate-900">{line.stock}</td>
                      <td className="px-2.5 py-1.5">
                        {known ? (
                          <span className="text-sky-800">
                            Met à jour « {[known.name, known.dimensions, known.color].filter(Boolean).join(" · ")} » (stock {known.stock} → {line.stock})
                          </span>
                        ) : (
                          <span className="text-emerald-700">Nouveau produit</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  const result = await importInventory(inventory.lines);
                  if (result.ok) {
                    toast(`${result.data.created} produit${result.data.created > 1 ? "s" : ""} créé${result.data.created > 1 ? "s" : ""}, ${result.data.updated} mis à jour`);
                    onClose();
                  }
                  return result;
                })
              }
              className={buttonPrimary}
            >
              {pending ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />} Importer l&apos;inventaire ({inventory.lines.length} lignes)
            </button>
            <button type="button" onClick={onClose} className={buttonSecondary}>
              Annuler
            </button>
          </div>
        </div>
      ) : null}
      {file ? (
        <div className="mt-3 rounded-lg border border-slate-200 bg-white p-3 text-sm">
          <div className="font-medium text-slate-900">
            {file.name} · {file.lines.length} produit{file.lines.length > 1 ? "s" : ""}
          </div>
          <ul className="mt-1 list-inside list-disc text-slate-600">
            <li>
              {file.lines.length - updated} nouveau{file.lines.length - updated > 1 ? "x" : ""}, {updated} déjà présent{updated > 1 ? "s" : ""} (fiche mise à jour)
            </li>
            <li>{file.hasPrice ? `${file.lines.filter((l) => !l.price).length} sans prix : ils resteront « à définir »` : "Pas de colonne de prix : les prix existants sont conservés"}</li>
            {file.lines.some((l) => l.location) ? <li data-depot-import>Dépôt lu dans le fichier : {[...new Set(file.lines.map((l) => locationLabel(l.location)).filter(Boolean))].join(", ")} ({file.lines.filter((l) => l.location).length} produit{file.lines.filter((l) => l.location).length > 1 ? "s" : ""})</li> : null}
            <li>{file.hasStock ? "Quantités lues dans le fichier : elles remplacent le stock disponible" : "Pas de colonne de stock : le stock des produits déjà présents n'est pas modifié"}</li>
          </ul>
          {!file.hasStock && file.lines.length - updated > 0 ? (
            <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-700">
              Quantité en stock pour chaque nouveau produit
              <input className={`${inputClass} w-20 text-center`} inputMode="numeric" aria-label="Quantité par nouveau produit" value={perLine} onChange={(e) => setPerLine(e.target.value)} />
            </label>
          ) : null}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                run(async () => {
                  // Fichier avec une colonne de stock : une case vide vaut 0. Sinon, la quantité choisie ci-dessus.
                  const result = await importArticles(file.lines, file.hasStock ? 0 : Math.max(0, Math.floor(num(perLine)) || 0));
                  if (result.ok) {
                    toast(`${result.data.created} produit${result.data.created > 1 ? "s" : ""} créé${result.data.created > 1 ? "s" : ""}, ${result.data.updated} mis à jour`);
                    onClose();
                  }
                  return result;
                })
              }
              className={buttonPrimary}
            >
              {pending ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />} Importer {file.lines.length} produit{file.lines.length > 1 ? "s" : ""}
            </button>
            <button type="button" onClick={onClose} className={buttonSecondary}>
              Annuler
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Vue simple du stock : les produits regroupés par modèle (« Canapé Orion », « Lit Aristo » : voir `lib/orders/models.ts`),
 * une ligne de détail par version (angle droit ou gauche, 3+2+1, taille, tissu et couleur, fournisseur).
 */
type ModelViewProps = { photos: PhotoIndex; engine?: PriceEngine; proposals: Proposals; list: StockRow[]; editing: string | null; onEdit: (id: string | null) => void; categories: string[]; suppliers: string[]; transports: Transport[]; sizeIdeas: Map<string, string[]> };

/** Tailles de lit courantes, proposées en un clic quand le modèle ne les a pas encore. */
const BED_SIZES = ["90 × 190", "140 × 190", "160 × 200", "180 × 200"];
const PURE_SIZE = /^\d{2,3} × \d{2,3}$/;

/**
 * « Ajouter une taille » sur un modèle : la taille, la couleur, le prix et la quantité, sur une ligne. Le nom, la
 * catégorie, le fournisseur et le dépôt sont repris du modèle. Sur un modèle sans taille (des chaises, par exemple),
 * le bouton propose d'ajouter une couleur.
 */
function AddSize({ group, ideas, buttonClass = "" }: { group: ReturnType<typeof groupModels<StockRow>>[number]; ideas: string[]; buttonClass?: string }) {
  const { pending, run } = useAction();
  const rows = group.items.map(({ row }) => row);
  // Un modèle « à tailles » : il en a déjà une, ou c'est un meuble qui se vend par taille (tout sauf les sièges).
  const sized = rows.some((row) => (row.dimensions ?? "").trim()) || !/^(chaise|fauteuil|tabouret|pouf|canap)/i.test(group.kind);
  const colors = [...new Set(rows.map((row) => (row.color ?? "").trim()).filter(Boolean))];
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState("");
  const [color, setColor] = useState(sized ? (colors[0] ?? "") : "");
  const [price, setPrice] = useState("");
  const [quantity, setQuantity] = useState("");
  const sizeRef = useRef<HTMLInputElement>(null);
  const colorRef = useRef<HTMLInputElement>(null);
  const what = sized ? "une taille" : "une couleur";
  const taken = new Set(rows.map((row) => normalize(row.dimensions ?? "")));
  const proposed = [...new Set([...ideas, ...(/^(lit|matelas|sommier)/i.test(group.kind) ? BED_SIZES : [])])]
    .filter((idea) => !taken.has(normalize(idea)))
    .sort((a, b) => a.localeCompare(b, "fr", { numeric: true }))
    .slice(0, 6);
  const ready = sized ? Boolean(size.trim()) : Boolean(color.trim());
  const listId = `couleurs-${group.key.replace(/[^a-z0-9]+/g, "-")}`;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready || pending) return;
    const dimensions = sizeText(size);
    const amount = price.trim() ? num(price) : 0;
    const stock = quantity.trim() ? Math.floor(num(quantity)) : 0;
    if (!Number.isFinite(amount) || amount < 0) return void toast("Prix invalide.", "error");
    if (!Number.isFinite(stock) || stock < 0) return void toast("Quantité invalide.", "error");
    // La nouvelle taille part de la version de la même couleur, sinon de la première du modèle.
    const base = rows.find((row) => normalize(row.color ?? "") === normalize(color)) ?? rows[0];
    run(
      async () => {
        const result = await addSize(base.id, { dimensions, color: color.trim(), price: amount, stock });
        if (result.ok) {
          setSize("");
          setPrice("");
          setQuantity("");
          if (!sized) setColor("");
          (sized ? sizeRef : colorRef).current?.focus();
        }
        return result;
      },
      `${[dimensions, color.trim()].filter(Boolean).join(" · ")} ajouté à ${group.title}`,
    );
  };

  const label = "mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-500";
  if (!open)
    return (
      <button type="button" data-ajouter-taille onClick={() => setOpen(true)} className={`inline-flex shrink-0 items-center gap-1 rounded-md border border-dashed border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-slate-400 hover:bg-slate-50 max-lg:py-2 ${buttonClass}`}>
        <Plus size={14} /> Ajouter {what}
      </button>
    );
  return (
    <form data-nouvelle-taille onSubmit={submit} className="basis-full rounded-lg border border-slate-300 bg-white p-3 text-left font-normal shadow-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-900">Ajouter {what} à {group.title}</p>
        <button type="button" onClick={() => setOpen(false)} className="rounded-md p-1 text-slate-500 hover:bg-slate-100" aria-label="Fermer">
          <X size={16} />
        </button>
      </div>
      {proposed.length ? (
        <div data-tailles-proposees className="mb-2.5 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-500">En un clic :</span>
          {proposed.map((idea) => (
            <button key={idea} type="button" onClick={() => setSize(idea)} className={`tabular rounded-full border px-2.5 py-1 text-xs font-medium ${sizeText(size) === idea ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
              {idea}
            </button>
          ))}
        </div>
      ) : null}
      <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.7fr)_auto]">
        <label className={sized ? "" : "order-2 sm:order-none"}>
          <span className={label}>Taille{sized ? "" : " (facultatif)"}</span>
          <input ref={sizeRef} autoFocus={sized} className={inputClass} placeholder="ex. 140 × 190" value={size} onChange={(e) => setSize(e.target.value)} aria-label="Taille à ajouter" />
        </label>
        <label>
          <span className={label}>Couleur</span>
          <input ref={colorRef} autoFocus={!sized} className={inputClass} list={listId} placeholder={sized ? "comme le modèle" : "ex. Beige"} value={color} onChange={(e) => setColor(e.target.value)} aria-label="Couleur" />
          <datalist id={listId}>
            {colors.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label className={sized ? "" : "order-3 sm:order-none"}>
          <span className={label}>Prix de vente TTC</span>
          <input className={`${inputClass} text-right`} inputMode="decimal" placeholder="0,00 €" value={price} onChange={(e) => setPrice(e.target.value)} aria-label="Prix de vente TTC" />
        </label>
        <label className={sized ? "" : "order-4 sm:order-none"}>
          <span className={label}>En stock</span>
          <input className={`${inputClass} text-center`} inputMode="numeric" placeholder="0" value={quantity} onChange={(e) => setQuantity(e.target.value)} aria-label="Quantité en stock" />
        </label>
        <button type="submit" disabled={!ready || pending} className={`${buttonPrimary} col-span-2 justify-center sm:col-span-1 ${sized ? "" : "order-5 sm:order-none"}`}>
          {pending ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} Ajouter
        </button>
      </div>
      <p className="mt-2 text-xs text-slate-500">Le nom, la catégorie, le fournisseur et le dépôt sont repris de {group.title}. Le prix d&apos;achat se complète ensuite dans la fiche.</p>
    </form>
  );
}

/**
 * Le stock sur téléphone et tablette : une carte par modèle, une ligne par version. La quantité est en gros à droite,
 * le prix dessous ; l'entrée / sortie de stock et la fiche sont sous chaque ligne. Rien à faire défiler de côté.
 */
function ModelCards({ groups, editing, onEdit, categories, suppliers, transports, engine, proposals, photos, sizeIdeas }: Omit<ModelViewProps, "list"> & { groups: ReturnType<typeof groupModels<StockRow>> }) {
  const chip = "whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium";
  return (
    <div data-cartes-modeles className="divide-y divide-slate-200">
      {groups.map((group) => {
        const pieces = group.items.reduce((t, { row }) => t + row.stock, 0);
        return (
          <section key={group.key} data-modele={group.title}>
            <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-2 bg-slate-50 px-3 py-2">
              <h3 className="min-w-0 flex-1 break-words text-base font-semibold text-slate-900">{group.title}</h3>
              <span className="tabular shrink-0 text-xs text-slate-500">
                {group.items.length > 1 ? `${group.items.length} versions · ` : ""}
                <span className="font-medium text-slate-700">{pieces} pièce{pieces > 1 ? "s" : ""}</span>
              </span>
              <div className="flex basis-full flex-wrap">
                <AddSize group={group} ideas={sizeIdeas.get(normalize(group.items[0].row.category ?? "")) ?? []} />
              </div>
            </header>
            <ul className="divide-y divide-slate-100">
              {group.items.map(({ row: article, info }) => {
                const shown = Math.min(article.showroom, article.stock);
                return editing === article.id ? (
                  <li key={article.id}>
                    <ArticleForm article={article} categories={categories} suppliers={suppliers} transports={transports} engine={engine} onClose={() => onEdit(null)} />
                  </li>
                ) : (
                  <li key={article.id} data-carte-produit className="px-3 py-3">
                    <div className="flex items-start gap-3">
                      <ProductPhoto id={article.id} name={[article.name, article.dimensions, article.color].filter(Boolean).join(" ")} version={photos[article.id]} />
                      <div className="min-w-0 flex-1">
                        <div data-detail className="break-words text-sm font-medium text-slate-900">
                          {info.detail || "Standard"}
                          {article.color ? <span className="font-normal text-slate-600"> · {article.color}</span> : null}
                        </div>
                        <div className="mt-0.5 break-words text-xs text-slate-500">{article.supplier || "Fournisseur à renseigner"}</div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {article.location ? <span data-local className={`${chip} bg-sky-50 text-sky-800`}>{locationLabel(article.location)}</span> : null}
                          {shown ? <span className={`${chip} bg-slate-100 text-slate-700`}>Showroom {shown}</span> : null}
                          {article.reserved ? <span className={`${chip} bg-slate-900 text-white`}>Réservé clients {article.reserved}</span> : null}
                          {article.waiting ? <span className={`${chip} bg-amber-50 text-amber-800`}>En attente {article.waiting}</span> : null}
                          {article.orientation && article.orientation !== "AD" && article.orientation !== "AG" ? <span className={`${chip} bg-amber-50 text-amber-800`}>côté à vérifier</span> : null}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div data-en-stock className="tabular flex justify-end">
                          <QuickEdit
                            value={article.stock}
                            label={`Quantité disponible de ${article.name} ${article.dimensions} ${article.color}`}
                            done="Stock mis à jour"
                            save={(next) => setStock(article.id, next)}
                            display={article.stock === 0 ? <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">Épuisé</span> : <span className="text-2xl font-bold leading-none text-slate-900">{article.stock}</span>}
                          />
                        </div>
                        <div className="tabular mt-1 text-sm">
                          <SalePrice article={article} proposal={proposals.get(article.id)} />
                        </div>
                      </div>
                    </div>
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <StockEntry article={article} compact />
                      <button type="button" onClick={() => onEdit(article.id)} aria-label={`Modifier ${article.name} ${article.dimensions} ${article.color}`} className={`${buttonSecondary} px-2.5`}>
                        <Pencil size={14} /> Fiche
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function ModelView({ list, editing, onEdit, categories, suppliers, transports, engine, proposals, photos, narrow, showCosts, sizeIdeas }: ModelViewProps & { narrow: boolean; showCosts: boolean }) {
  // Un bloc par modèle (« Canapé Orion ») : angle, salon 3+2+1, pouf et coloris en sont les lignes de détail.
  const groups = useMemo(() => groupModels(list), [list]);
  if (narrow) return <ModelCards groups={groups} editing={editing} onEdit={onEdit} categories={categories} suppliers={suppliers} transports={transports} engine={engine} proposals={proposals} photos={photos} sizeIdeas={sizeIdeas} />;
  // Vue simple : 10 colonnes. Les 3 colonnes « achat, prix auto, prix plancher » s'ajoutent à la demande (13 colonnes serrées).
  const head = showCosts ? "px-1.5 py-2 font-medium" : "px-2.5 py-2.5 font-medium";
  const span = showCosts ? 13 : 10;
  return (
    <div className="max-h-[calc(100dvh-90px)] min-h-[420px] overflow-auto">
      <table data-tableau-modeles className={`w-full border-collapse text-sm ${showCosts ? "min-w-[1120px]" : "min-w-[900px]"}`}>
        <thead className="sticky top-0 z-10 bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500 shadow-[0_1px_0_#e2e8f0]">
          <tr>
            <th scope="col" className={head}>Détail</th>
            <th scope="col" className={head}>Tissu / couleur</th>
            <th scope="col" className={head}>Fournisseur</th>
            <th scope="col" className={`${head} text-right`} title="Pièces en stock, prêtes à être vendues">En stock</th>
            {showCosts ? (
              <>
            <th scope="col" className={`${head} text-right`} title="Prix d'achat HT d'une pièce (prix fournisseur)">Achat</th>
            <th scope="col" className={`${head} text-right`} title="Prix de vente proposé : prix d'achat × coefficient de vente">Prix auto{engine ? ` (× ${String(engine.pricing.saleCoefficient).replace(".", ",")})` : ""}</th>
            <th scope="col" className={`${head} text-right`} title="En dessous de ce prix, la vente ne paie plus le produit, son transport et sa part des frais du magasin">Prix plancher</th>
              </>
            ) : null}
            <th scope="col" className={`${head} text-right`}>Vente TTC</th>
            <th scope="col" className={`${head} text-right`}>Showroom</th>
            <th scope="col" className={`${head} text-right`}>Réserve</th>
            <th scope="col" className={`${head} text-right`} title="Pièces mises de côté pour des commandes en cours">Réservé clients</th>
            <th scope="col" className={`${head} text-right`} title="Pièces commandées par des clients mais pas encore en stock">En attente</th>
            <th scope="col" className={head}>Entrée / sortie</th>
          </tr>
        </thead>
        {groups.map((group) => {
          const pieces = group.items.reduce((t, { row }) => t + row.stock, 0);
          const shown = group.items.reduce((t, { row }) => t + Math.min(row.showroom, row.stock), 0);
          // Pièces par version : « Angle droit 12 · Angle gauche 9 · 3+2+1 4 ».
          const summary = configSummary(group, (row) => row.stock);
          return (
            <tbody key={group.key} data-modele={group.title} className="divide-y divide-slate-100 border-t border-slate-200">
              <tr className="bg-slate-50/80">
                <th scope="rowgroup" colSpan={span} className="px-3 py-2 text-left">
                  <div className="flex flex-wrap items-center gap-y-2">
                  <span className="text-[17px] font-semibold text-slate-900">{group.title}</span>
                  <span className="ml-2 text-xs font-normal text-slate-500">
                    {group.items.length} version{group.items.length > 1 ? "s" : ""} · <span className="tabular font-medium text-slate-700">{pieces} pièce{pieces > 1 ? "s" : ""}</span>
                    {shown ? ` dont ${shown} au showroom` : ""}
                  </span>
                  {summary.length > 1 ? (
                    <span data-resume-versions className="ml-3 inline-flex flex-wrap gap-1.5 align-middle">
                      {summary.map(([label, count]) => (
                        <span key={label} className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${count ? "border-slate-300 bg-white text-slate-800" : "border-slate-200 bg-white text-slate-400"}`}>
                          {label} <span className="tabular font-semibold">{count}</span>
                        </span>
                      ))}
                    </span>
                  ) : null}
                  <span className="ml-auto pl-3" />
                  <AddSize group={group} ideas={sizeIdeas.get(normalize(group.items[0].row.category ?? "")) ?? []} />
                  </div>
                </th>
              </tr>
              {group.items.map(({ row: article, info }) =>
                editing === article.id ? (
                  <tr key={article.id}>
                    <td colSpan={span} className="p-0">
                      <ArticleForm article={article} categories={categories} suppliers={suppliers} transports={transports} engine={engine} onClose={() => onEdit(null)} />
                    </td>
                  </tr>
                ) : (
                  <tr key={article.id} className="hover:bg-slate-50/70">
                    <td className="py-1.5 pl-4 pr-1.5">
                      <div className="flex max-w-[21rem] items-center gap-1">
                        <ProductPhoto id={article.id} name={[article.name, article.dimensions, article.color].filter(Boolean).join(" ")} version={photos[article.id]} />
                        <span data-detail className="ml-1 min-w-[8rem] text-slate-900" title={[article.name, article.category, article.reference].filter(Boolean).join(" · ")}>{info.detail || "Standard"}</span>
                        <button type="button" onClick={() => onEdit(article.id)} aria-label={`Modifier ${article.name} ${article.dimensions} ${article.color}`} className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                          <Pencil size={13} />
                        </button>
                        <DeleteArticle article={article} icon />
                        {article.orientation && article.orientation !== "AD" && article.orientation !== "AG" ? <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">côté à vérifier</span> : null}
                        {article.location ? <span data-local className="whitespace-nowrap rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800">{locationLabel(article.location)}</span> : null}
                      </div>
                    </td>
                    <td className="px-1.5 py-1.5 text-slate-700">
                      <div className="max-w-[11rem]">{article.color || <span className="text-slate-300">—</span>}</div>
                    </td>
                    <td className="max-w-[9rem] px-1.5 py-1.5 text-slate-700">{article.supplier || <span className="whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">à renseigner</span>}</td>
                    <td data-en-stock className="tabular px-1.5 py-1">
                      <div className="flex">
                        <QuickEdit
                          value={article.stock}
                          label={`Quantité disponible de ${article.name} ${article.dimensions} ${article.color}`}
                          done="Stock mis à jour"
                          save={(next) => setStock(article.id, next)}
                          display={article.stock === 0 ? <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">Épuisé</span> : <span className="text-2xl font-bold leading-none text-slate-900">{article.stock}</span>}
                        />
                      </div>
                    </td>
                    {showCosts ? (
                      <>
                    <td className="tabular whitespace-nowrap px-1.5 py-1">
                      <div className="flex">
                        <QuickEdit decimal value={article.cost} label={`Prix d'achat de ${article.name} ${article.dimensions} ${article.color}`} done="Prix d'achat enregistré" save={(next) => setArticleCost(article.id, "cost", next)} display={article.cost > 0 ? <span className="text-slate-900">{eur(article.cost)}</span> : <span className="text-slate-300">—</span>} />
                      </div>
                    </td>
                    <PriceCells article={article} proposal={proposals.get(article.id)} pad="px-1.5 py-1" />
                      </>
                    ) : null}
                    <td className="tabular whitespace-nowrap px-1.5 py-1">
                      <SalePrice article={article} proposal={proposals.get(article.id)} />
                    </td>
                    <td className={`tabular px-1.5 py-1.5 text-right ${article.showroom ? "text-slate-900" : "text-slate-300"}`}>{Math.min(article.showroom, article.stock) || "—"}</td>
                    <td className={`tabular px-1.5 py-1.5 text-right ${article.stock - Math.min(article.showroom, article.stock) ? "text-slate-900" : "text-slate-300"}`}>{article.stock - Math.min(article.showroom, article.stock) || "—"}</td>
                    <td className={`tabular px-1.5 py-1.5 text-right ${article.reserved ? "font-semibold text-slate-900" : "text-slate-300"}`}>{article.reserved || "—"}</td>
                    <td className={`tabular px-1.5 py-1.5 text-right ${article.waiting ? "font-semibold text-amber-700" : "text-slate-300"}`}>{article.waiting || "—"}</td>
                    <td className="px-1.5 py-1">
                      <StockEntry article={article} compact />
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

/** Tout le stock dans un seul grand tableau : recherche, filtres, tri, comptage, prix, ajout, import et export. */
// Valeur du filtre « sans catégorie » / « sans fournisseur » (aucun vrai nom ne peut valoir ça).
const NONE = "__aucun__";
// Informations facultatives d'une fiche, qu'on peut laisser vides à la création puis retrouver ici pour les compléter.
type MissingKey = "category" | "supplier" | "dimensions" | "color" | "fabric" | "colorCode" | "reference" | "location";
const MISSING: [MissingKey, string][] = [
  ["category", "Sans catégorie"],
  ["supplier", "Sans fournisseur"],
  ["dimensions", "Sans dimensions"],
  ["color", "Sans coloris"],
  ["fabric", "Sans tissu"],
  ["colorCode", "Sans code couleur"],
  ["reference", "Sans référence"],
  ["location", "Sans dépôt"],
];

const coef = (value: number) => value.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Rappel, au-dessus de la liste, du coefficient qui fait payer les frais du magasin à chaque vente. */
function FeesCoefficient({ engine }: { engine: PriceEngine }) {
  const { charges, pricing } = engine;
  if (charges.monthly <= 0) return null;
  const analysis = profitability(charges, pricing.grossMarginTarget);
  const link = (
    <Link href="/stock/charges" className="font-medium text-slate-900 underline underline-offset-2">
      Régler les frais et le coefficient
    </Link>
  );
  if (!analysis)
    return (
      <p data-coef-frais className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
        Les frais du magasin ne sont pas encore comptés dans les prix : il manque le chiffre d&apos;affaires du mois. {link}
      </p>
    );
  const auto = pricing.saleCoefficient;
  const covers = auto >= analysis.floorCoefficient;
  return (
    <p data-coef-frais className={`border-b px-4 py-2.5 text-sm ${covers ? "border-slate-200 bg-slate-50 text-slate-700" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
      <span className="font-semibold">Coefficient des frais du magasin : × {coef(analysis.floorCoefficient)}.</span> Prix minimum d&apos;un produit = son coût × {coef(analysis.floorCoefficient)} ({eur(charges.monthly)} de frais par mois pour {eur(charges.revenueHt)} HT de ventes). Il ne
      dépend pas du nombre d&apos;articles en stock. {covers ? `Votre prix auto (× ${coef(auto)}) est au-dessus : il paie les frais.` : `Votre prix auto (× ${coef(auto)}) est en dessous : il ne paie pas tous les frais.`} {link}
    </p>
  );
}

export default function StockGrid({ rows, costItems = [], transports = [], pricing, charges, photos = {}, feesNote = true, trash = [] }: {
  /** Articles supprimés (corbeille) : gardés, et remis dans le stock d'un clic. */
  trash?: TrashLine[]; /** Bandeau « Coefficient des frais du magasin » : affiché dans l'espace Stock, pas dans le stock des vendeurs (côté commandes). */ feesNote?: boolean; photos?: PhotoIndex; rows: StockRow[]; costItems?: CostItem[]; transports?: Transport[]; pricing?: PricingSettings; charges?: ChargeRate }) {
  // Réglages de prix transmis à la fiche produit (prix de vente automatique et prix plancher).
  const engine = pricing && charges ? { pricing, charges } : undefined;
  // Prix automatique et prix plancher de chaque produit, calculés une fois par le moteur.
  const proposals: Proposals = useMemo(() => new Map(rows.map((row) => [row.id, pricing && charges ? proposePrice(row, charges, pricing) : null])), [rows, pricing, charges]);
  const articleMargin = (article: StockRow) => productMargin(article, VAT_RATE, costItems);
  const unitCost = (article: StockRow) => landedCost(article, costItems);
  const [query, setQuery] = useState("");
  // Haut de page réduit : il ne reste que la recherche. Le choix est gardé sur cet appareil.
  const [compact, setCompact] = useState(false);
  // Petit écran (téléphone, tablette) : le stock s'affiche en cartes, sans tableau à faire défiler de côté.
  const [narrow, setNarrow] = useState(false);
  // Colonnes « achat, prix auto, prix plancher » de la vue par modèle : cachées au départ, le choix est gardé sur cet appareil.
  const [showCosts, setShowCosts] = useState(false);
  useEffect(() => {
    const saved = window.localStorage.getItem("stock-haut-reduit");
    // Sur téléphone, sans choix déjà fait : le haut est réduit, on arrive tout de suite sur la recherche et les produits.
    if (saved === "1" || (saved === null && window.matchMedia("(max-width: 639px)").matches)) setCompact(true);
    if (window.localStorage.getItem("stock-prix-achat") === "1") setShowCosts(true);
    const media = window.matchMedia("(max-width: 1023px)");
    const sync = () => setNarrow(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const toggleCosts = () => {
    const next = !showCosts;
    setShowCosts(next);
    window.localStorage.setItem("stock-prix-achat", next ? "1" : "0");
  };
  const toggleCompact = () => {
    const next = !compact;
    setCompact(next);
    window.localStorage.setItem("stock-haut-reduit", next ? "1" : "0");
  };
  const [category, setCategory] = useState("");
  const [only, setOnly] = useState<Only>("");
  const [supplier, setSupplier] = useState("");
  // Local de stockage : « portet », « mirail », ou « aucun » pour les produits pas encore rangés.
  const [place, setPlace] = useState("");
  const [fabric, setFabric] = useState("");
  // Information manquante recherchée (clé de MISSING), pour compléter les fiches plus tard.
  const [missing, setMissing] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "category", desc: false });
  const [panel, setPanel] = useState<"" | "create" | "import" | "audit" | "trash">("");
  // Nombre de points relevés par l'analyse du stock (pastille du bouton « Analyse »).
  const auditCount = useMemo(() => auditStock(rows).count, [rows]);
  const [editing, setEditing] = useState<string | null>(null);
  // « modele » : vue simple, regroupée par modèle, quantités seulement. « detail » : toutes les colonnes de prix et de coûts.
  const [view, setView] = useState<"modele" | "detail">("modele");

  const categories = useMemo(() => [...new Set(rows.map((a) => a.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [rows]);
  const suppliers = useMemo(() => [...new Set(rows.map((a) => a.supplier).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [rows]);
  // Tailles déjà utilisées dans chaque catégorie (les plus courantes d'abord) : proposées en un clic dans « Ajouter une taille ».
  const sizeIdeas = useMemo(() => {
    const counts = new Map<string, Map<string, number>>();
    for (const row of rows) {
      const size = (row.dimensions ?? "").trim();
      if (!PURE_SIZE.test(size)) continue;
      const key = normalize(row.category ?? "");
      const byCategory = counts.get(key) ?? new Map<string, number>();
      byCategory.set(size, (byCategory.get(size) ?? 0) + 1);
      counts.set(key, byCategory);
    }
    return new Map([...counts].map(([key, sizes]) => [key, [...sizes].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([size]) => size)] as const));
  }, [rows]);
  const fabrics = useMemo(() => [...new Set(rows.map((a) => a.fabric).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [rows]);
  // Modèle de chaque produit (« Canapé Orion » + son détail), calculé une fois.
  const models = useMemo(() => new Map(rows.map((row) => [row.id, modelOf(row)])), [rows]);
  const list = useMemo(() => {
    // Chaque mot saisi doit se retrouver dans le nom, le type de meuble, la catégorie, les dimensions, le coloris ou la référence.
    const words = normalize(query.trim()).split(/\s+/).filter(Boolean);
    const filtered = rows
      .filter((a) => !category || (category === NONE ? !a.category : matchesCategory(category, a.category)))
      .filter((a) => !supplier || (supplier === NONE ? !a.supplier : a.supplier === supplier))
      .filter((a) => !fabric || a.fabric === fabric)
      .filter((a) => !missing || !a[missing as MissingKey])
      // Un produit présent dans les deux locaux ressort dans l'un comme dans l'autre.
      .filter((a) => (!place ? true : place === "aucun" ? !a.location : a.location === place || a.location === "both"))
      .filter((a) => (only === "stock" ? a.stock > 0 : only === "rupture" ? a.stock === 0 : only === "attente" ? a.waiting > 0 : only === "prix" ? a.price === 0 : only === "achat" ? a.cost === 0 : true))
      .filter((a) => {
        const text = normalize(`${models.get(a.id)?.title ?? ""} ${a.name} ${a.category} ${a.dimensions} ${a.color} ${a.reference} ${a.supplier} ${a.fabric} ${a.colorCode} ${a.orientation} ${locationLabel(a.location)}`);
        return words.every((w) => text.includes(w));
      });
    const titleOf = (row: StockRow) => models.get(row.id)?.title ?? row.name;
    const byName = (a: StockRow, b: StockRow) => titleOf(a).localeCompare(titleOf(b), "fr") || a.dimensions.localeCompare(b.dimensions, "fr", { numeric: true }) || a.color.localeCompare(b.color, "fr");
    const compare = (a: StockRow, b: StockRow) => {
      if (sort.key === "name") return byName(a, b);
      if (sort.key === "category") return a.category.localeCompare(b.category, "fr") || byName(a, b);
      if (sort.key === "supplier") return a.supplier.localeCompare(b.supplier, "fr") || byName(a, b);
      // Bénéfice inconnu (prix manquant) : toujours en bas du classement.
      if (sort.key === "auto") return (proposals.get(a.id)?.autoTtc ?? -Infinity) - (proposals.get(b.id)?.autoTtc ?? -Infinity) || byName(a, b);
      if (sort.key === "floor") return (proposals.get(a.id)?.floorTtc ?? -Infinity) - (proposals.get(b.id)?.floorTtc ?? -Infinity) || byName(a, b);
      if (sort.key === "margin") return (articleMargin(a)?.amount ?? -Infinity) - (articleMargin(b)?.amount ?? -Infinity) || byName(a, b);
      return a[sort.key] - b[sort.key] || byName(a, b);
    };
    return filtered.sort((a, b) => (sort.desc ? -compare(a, b) : compare(a, b)));
  }, [rows, models, query, category, supplier, fabric, missing, place, only, sort, proposals]);

  // Pastilles de filtre (« En stock », « Rupture »…) : comptées sur tout le stock.
  const inStock = rows.filter((a) => a.stock > 0).length;
  const toRestock = rows.filter((a) => a.waiting > 0).length;
  const noPrice = rows.filter((a) => a.price === 0).length;
  const noCostAll = rows.filter((a) => unitCost(a) <= 0).length;
  // Tuiles : sur les produits affichés. Sans filtre ni recherche, c'est tout le stock ; avec un filtre (« Canapés (tous) »,
  // « Teddy »…), seulement ce qui est à l'écran. Elles suivent chaque changement de quantité dès qu'il est enregistré.
  const filtering = Boolean(category || supplier || fabric || missing || place || only || query.trim());
  const shown = filtering ? list : rows;
  const units = shown.reduce((t, a) => t + a.stock, 0);
  const reserved = shown.reduce((t, a) => t + a.reserved, 0);
  const restockShown = shown.filter((a) => a.waiting > 0).length;
  // Valeur = pour chaque produit, colonne « En stock » × colonne « Vente TTC », le tout additionné (3 chaises à 30 € = 90 € ;
  // 0 pièce = 0 €). Les pièces réservées à un client sont déjà vendues : elles n'y sont pas. Coût et bénéfice portent sur les mêmes pièces.
  const value = stockValue(shown);
  const pricedPieces = shown.reduce((t, a) => t + (a.price > 0 ? sellable(a) : 0), 0);
  const unpricedPieces = shown.reduce((t, a) => t + (a.price > 0 ? 0 : sellable(a)), 0);
  // Calculs sur les pièces en stock dont on connaît le prix de revient (achat + transport).
  const costed = shown.filter((a) => unitCost(a) > 0);
  const stockCost = costed.reduce((t, a) => t + unitCost(a) * sellable(a), 0);
  const profit = costed.reduce((t, a) => t + (articleMargin(a)?.amount ?? 0) * sellable(a), 0);
  const costedValue = costed.reduce((t, a) => t + (articleMargin(a)?.priceHt ?? 0) * sellable(a), 0);
  const noCost = shown.length - costed.length;
  const scope = filtering ? "Produits affichés seulement · " : "";
  const filters: [Only, string, number][] = [
    ["", "Tout", rows.length],
    ["stock", "En stock", inStock],
    ["rupture", "Rupture", rows.length - inStock],
    ["attente", "À réapprovisionner", toRestock],
    ["prix", "Sans prix de vente", noPrice],
    ["achat", "Sans prix d'achat", noCostAll],
  ];
  const toggleSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key !== "name" && key !== "category" }));
  const togglePanel = (next: "create" | "import" | "audit" | "trash") => {
    setPanel((current) => (current === next ? "" : next));
    setEditing(null);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([productsToCsv(list)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `Stock ${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Filtres choisis qui ne se voient plus quand le haut est réduit.
  const hidden = [category, supplier, fabric, missing, place, only].filter(Boolean).length;

  return (
    <>
      {compact ? null : (
      <div className="mb-3 grid grid-cols-2 gap-2 max-lg:[&>*:last-child]:col-span-2 lg:grid-cols-5">
        <Tile label="Produits" value={String(shown.length)} hint={filtering ? `affichés, sur ${rows.length} produits` : `${categories.length} catégorie${categories.length > 1 ? "s" : ""}${suppliers.length ? ` · ${suppliers.length} fournisseur${suppliers.length > 1 ? "s" : ""}` : ""}`} />
        <Tile label="Pièces" value={String(units + reserved)} hint={`${scope}${units} disponible${units > 1 ? "s" : ""} · ${reserved} réservée${reserved > 1 ? "s" : ""}${restockShown ? ` · ${restockShown} à réapprovisionner` : ""}`} />
        <Tile
          label={filtering ? "Valeur (sélection)" : "Valeur"}
          value={eur(value)}
          hint={`${scope}Quantité en stock × prix de vente TTC, pour chaque article : ${pricedPieces} pièce${pricedPieces > 1 ? "s" : ""} comptée${pricedPieces > 1 ? "s" : ""}${unpricedPieces ? ` · ${unpricedPieces} pièce${unpricedPieces > 1 ? "s" : ""} sans prix de vente, comptée${unpricedPieces > 1 ? "s" : ""} pour 0 €` : ""}${reserved ? ` · les ${reserved} réservée${reserved > 1 ? "s" : ""} aux clients ne sont pas comptées` : ""}`}
        />
        <Tile label="Coût" value={costed.length ? eur(stockCost) : "—"} hint={costed.length ? `${scope}coût de revient HT des pièces en stock` : "renseignez les prix d'achat"} />
        <Tile
          label="Bénéfice"
          value={costed.length ? eur(profit) : "—"}
          hint={costed.length ? `${costedValue > 0 ? `${Math.round((profit / costedValue) * 100)} % de marge` : "aucune pièce chiffrée en magasin"}${noCost ? ` · ${noCost} produit${noCost > 1 ? "s" : ""} sans prix d'achat` : ""}` : "vente HT − coût de revient"}
        />
      </div>
      )}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-3 py-3 md:px-4">
          <div className="relative min-w-[220px] flex-1 max-sm:basis-full">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher : canapé Teddy, lit 160, coloris, référence…" aria-label="Rechercher dans le stock" className={`${inputClass} pl-9`} />
          </div>
          <button type="button" data-reduire onClick={toggleCompact} aria-expanded={!compact} className={`${buttonSecondary} ${compact ? "" : "max-sm:basis-full max-sm:justify-center"}`} title={compact ? "Afficher les chiffres, les filtres et les boutons" : "Ne garder que la barre de recherche"}>
            {compact ? <ChevronDown size={16} /> : <ChevronUp size={16} />} {compact ? `Afficher les filtres${hidden ? ` (${hidden} actif${hidden > 1 ? "s" : ""})` : ""}` : "Réduire"}
          </button>
          {compact ? null : (
          <>
          {categories.length > 0 ? (
            <div className="w-[calc(50%-0.25rem)] sm:w-52">
              <select className={inputClass} aria-label="Filtrer par catégorie" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">Toutes les catégories</option>
                {categoryOptions(categories).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.sub ? "\u00a0\u00a0\u00a0↳ " : ""}
                    {o.label} ({rows.filter((a) => a.category && matchesCategory(o.value, a.category)).length})
                  </option>
                ))}
                {rows.some((a) => !a.category) ? <option value={NONE}>Sans catégorie ({rows.filter((a) => !a.category).length})</option> : null}
              </select>
            </div>
          ) : null}
          {suppliers.length > 0 ? (
            <div className="w-[calc(50%-0.25rem)] sm:w-52">
              <select className={inputClass} aria-label="Filtrer par fournisseur" value={supplier} onChange={(e) => setSupplier(e.target.value)}>
                <option value="">Tous les fournisseurs</option>
                {suppliers.map((name) => (
                  <option key={name} value={name}>
                    {name} ({rows.filter((a) => a.supplier === name).length})
                  </option>
                ))}
                {rows.some((a) => !a.supplier) ? <option value={NONE}>Sans fournisseur ({rows.filter((a) => !a.supplier).length})</option> : null}
              </select>
            </div>
          ) : null}
          {fabrics.length > 0 ? (
            <div className="w-[calc(50%-0.25rem)] sm:w-44">
              <select className={inputClass} aria-label="Filtrer par tissu" value={fabric} onChange={(e) => setFabric(e.target.value)}>
                <option value="">Tous les tissus</option>
                {fabrics.map((name) => (
                  <option key={name} value={name}>
                    {name} ({rows.filter((a) => a.fabric === name).length})
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="w-[calc(50%-0.25rem)] sm:w-44">
            <select className={inputClass} aria-label="Filtrer par dépôt" value={place} onChange={(e) => setPlace(e.target.value)}>
              <option value="">Tous les dépôts</option>
              {(["portet", "mirail"] as const).map((key) => (
                <option key={key} value={key}>
                  {LOCATIONS[key]} ({rows.filter((a) => a.location === key || a.location === "both").length})
                </option>
              ))}
              <option value="aucun">Dépôt non renseigné ({rows.filter((a) => !a.location).length})</option>
            </select>
          </div>
          <div className="w-[calc(50%-0.25rem)] sm:w-52">
            <select className={inputClass} aria-label="Fiches à compléter" value={missing} onChange={(e) => setMissing(e.target.value)}>
              <option value="">Fiches à compléter…</option>
              {MISSING.map(([key, label]) => (
                <option key={key} value={key}>
                  {label} ({rows.filter((a) => !a[key]).length})
                </option>
              ))}
            </select>
          </div>
          </>
          )}
          {category || supplier || fabric || missing || place || only || query ? (
            <button
              type="button"
              onClick={() => {
                setCategory("");
                setSupplier("");
                setFabric("");
                setMissing("");
                setPlace("");
                setOnly("");
                setQuery("");
              }}
              className={buttonSecondary}
            >
              <X size={16} /> Effacer les filtres
            </button>
          ) : null}
          {compact ? (
            <span className="tabular text-xs text-slate-500">
              {list.length} ligne{list.length > 1 ? "s" : ""} affichée{list.length > 1 ? "s" : ""}
            </span>
          ) : (
          <>
          <button type="button" onClick={() => togglePanel("create")} className={`${buttonPrimary} justify-center max-sm:basis-full`}>
            {panel === "create" ? <X size={16} /> : <Plus size={16} />} {panel === "create" ? "Fermer" : "Ajouter un produit"}
          </button>
          <button type="button" onClick={() => togglePanel("import")} className={`${buttonSecondary} justify-center max-sm:flex-1`}>
            {panel === "import" ? <X size={16} /> : <Upload size={16} />} {panel === "import" ? "Fermer" : "Importer"}
          </button>
          <button type="button" onClick={download} disabled={list.length === 0} className={`${buttonSecondary} justify-center max-sm:flex-1`} title="Télécharger les lignes affichées (CSV, lisible par Excel)">
            <Download size={16} /> Exporter
          </button>
          <button type="button" data-bouton-analyse aria-pressed={panel === "audit"} onClick={() => togglePanel("audit")} className={`${buttonSecondary} justify-center max-sm:flex-1`} title="Produits mal rangés, sans catégorie, chiffres à vérifier">
            {panel === "audit" ? <X size={16} /> : <ClipboardCheck size={16} />} {panel === "audit" ? "Fermer" : "Analyse"}
            {panel !== "audit" && auditCount > 0 ? <span data-analyse-pastille className="tabular rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">{auditCount}</span> : null}
          </button>
          {trash.length > 0 || panel === "trash" ? (
            <button type="button" data-bouton-corbeille aria-pressed={panel === "trash"} onClick={() => togglePanel("trash")} className={`${buttonSecondary} justify-center max-sm:flex-1`} title="Articles supprimés : ils sont gardés ici et peuvent être remis dans le stock">
              {panel === "trash" ? <X size={16} /> : <Trash2 size={16} />} {panel === "trash" ? "Fermer" : "Corbeille"}
              {panel !== "trash" ? <span className="tabular rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">{trash.length}</span> : null}
            </button>
          ) : null}
          {/* Téléphone : les raccourcis tiennent sur une seule ligne que l'on fait glisser. */}
          <div data-raccourcis-stock className="flex w-full items-center gap-2 max-sm:-mx-1 max-sm:overflow-x-auto max-sm:px-1 sm:flex-wrap">
            {filters.map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                aria-pressed={only === key}
                onClick={() => setOnly(key)}
                className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition ${only === key ? "border-black bg-black text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"}`}
              >
                {label} <span className={`tabular ${only === key ? "text-white/70" : "text-slate-400"}`}>{count}</span>
              </button>
            ))}
            {view === "modele" && !narrow ? (
              <button type="button" data-prix-achat aria-pressed={showCosts} onClick={toggleCosts} title="Afficher ou cacher les colonnes « achat », « prix auto » et « prix plancher »" className={`ml-auto shrink-0 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition ${showCosts ? "border-black bg-black text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>
                {showCosts ? "Cacher les prix d'achat" : "Voir les prix d'achat"}
              </button>
            ) : null}
            <span className={`${view === "modele" && !narrow ? "" : "ml-auto "}inline-flex shrink-0 overflow-hidden rounded-lg border border-slate-200 text-xs font-medium`} role="group" aria-label="Affichage du stock">
              {(
                [
                  ["modele", "Par modèle"],
                  ["detail", "Prix et coûts"],
                ] as const
              ).map(([key, label]) => (
                <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)} className={`whitespace-nowrap px-3 py-1.5 transition ${view === key ? "bg-black text-white" : "bg-white text-slate-700 hover:bg-slate-50"}`}>
                  {label}
                </button>
              ))}
            </span>
            <span className="tabular shrink-0 whitespace-nowrap text-xs text-slate-500">
              {list.length} ligne{list.length > 1 ? "s" : ""}
            </span>
          </div>
          </>
          )}
        </div>
        {panel === "create" ? <ArticleForm categories={categories} suppliers={suppliers} transports={transports} engine={engine} onClose={() => setPanel("")} /> : null}
        {panel === "import" ? <ImportPanel rows={rows} onClose={() => setPanel("")} /> : null}
        {panel === "trash" ? <StockTrash items={trash} onClose={() => setPanel("")} /> : null}
        {panel === "audit" ? (
          <StockAudit
            rows={rows}
            categories={categories}
            onClose={() => setPanel("")}
            onShow={(text) => {
              // « Voir » : le produit est affiché seul dans la liste, tous filtres retirés.
              setCategory("");
              setSupplier("");
              setFabric("");
              setMissing("");
              setPlace("");
              setOnly("");
              setQuery(text);
              setPanel("");
            }}
          />
        ) : null}
        {engine && feesNote && !compact ? <FeesCoefficient engine={engine} /> : null}

        {list.length === 0 ? (
          <p className="px-4 py-14 text-center text-sm text-slate-500">{rows.length === 0 ? "Aucun produit pour l'instant. Ajoutez-en un, ou importez votre fichier de produits." : "Aucun produit ne correspond."}</p>
        ) : view === "modele" ? (
          <ModelView
            narrow={narrow}
            showCosts={showCosts}
            photos={photos}
            proposals={proposals}
            transports={transports}
            engine={engine}
            list={list}
            sizeIdeas={sizeIdeas}
            editing={editing}
            onEdit={(id) => {
              setEditing(id);
              if (id) setPanel("");
            }}
            categories={categories}
            suppliers={suppliers}
          />
        ) : (
          <div className="max-h-[calc(100dvh-90px)] min-h-[420px] overflow-auto">
            <table className="w-full min-w-[1600px] border-collapse text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500 shadow-[0_1px_0_#e2e8f0]">
                <tr>
                  {COLUMNS.map((column) => (
                    <th key={column.key} scope="col" aria-sort={sort.key === column.key ? (sort.desc ? "descending" : "ascending") : "none"} className={`px-3 py-2.5 font-medium ${column.numeric ? "text-right" : ""}`}>
                      <button type="button" onClick={() => toggleSort(column.key)} className={`inline-flex items-center gap-1 uppercase tracking-wide hover:text-slate-900 ${sort.key === column.key ? "text-slate-900" : ""}`}>
                        {column.key === "auto" && pricing ? `Prix auto (× ${String(pricing.saleCoefficient).replace(".", ",")})` : column.label}
                        {sort.key === column.key ? sort.desc ? <ArrowDown size={12} /> : <ArrowUp size={12} /> : <ChevronsUpDown size={12} className="text-slate-300" />}
                      </button>
                    </th>
                  ))}
                  <th scope="col" className="px-3 py-2.5 font-medium">
                    Entrée / sortie
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {list.map((article) => {
                  const margin = articleMargin(article);
                  return editing === article.id ? (
                    <tr key={article.id}>
                      <td colSpan={COLUMNS.length + 1} className="p-0">
                        <ArticleForm article={article} categories={categories} suppliers={suppliers} transports={transports} engine={engine} onClose={() => setEditing(null)} />
                      </td>
                    </tr>
                  ) : (
                    <tr key={article.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          <span data-titre className="font-medium text-slate-900" title={article.name}>{models.get(article.id)?.title ?? article.name}</span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(article.id);
                              setPanel("");
                            }}
                            aria-label={`Modifier ${article.name}`}
                            className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          >
                            <Pencil size={13} />
                          </button>
                        </div>
                        {models.get(article.id)?.detail || article.color ? <div className="text-xs text-slate-600">{[models.get(article.id)?.detail, article.color].filter(Boolean).join(" · ")}</div> : null}
                        {article.location ? <div className="mt-0.5"><span data-local className="whitespace-nowrap rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-800">{locationLabel(article.location)}</span></div> : null}
                        {article.reference ? <div className="tabular max-w-[340px] truncate text-[11px] text-slate-400">{article.reference}</div> : null}
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">{article.category || <span className="text-slate-400">—</span>}</td>
                      <td className="px-3 py-2.5 text-slate-700">{article.supplier || <span className="text-slate-400">—</span>}</td>
                      {(["cost", "transport"] as const).map((field) => (
                        <td key={field} className="tabular whitespace-nowrap px-3 py-1.5">
                          <div className="flex">
                            <QuickEdit
                              decimal
                              value={field === "transport" ? transportPerUnit(article) : article[field]}
                              label={`${field === "cost" ? "Prix d'achat" : "Transport"} de ${article.name}`}
                              done={field === "cost" ? "Prix d'achat enregistré" : "Transport enregistré"}
                              save={(next) => setArticleCost(article.id, field, next)}
                              display={(field === "transport" ? transportPerUnit(article) : article[field]) > 0 ? <span className="text-slate-900">{eur(field === "transport" ? transportPerUnit(article) : article[field])}</span> : <span className="text-slate-300">—</span>}
                            />
                          </div>
                        </td>
                      ))}
                      <PriceCells article={article} proposal={proposals.get(article.id)} pad="px-3 py-1.5" />
                      <td className="tabular whitespace-nowrap px-3 py-1.5">
                        <SalePrice article={article} proposal={proposals.get(article.id)} />
                      </td>
                      <td className="tabular whitespace-nowrap px-3 py-2.5 text-right">
                        {margin ? (
                          <>
                            <div className={`font-semibold ${margin.amount < 0 ? "text-rose-700" : "text-emerald-700"}`}>{eur(margin.amount)}</div>
                            <div className="text-[11px] text-slate-500">{Math.round(margin.rate * 100)} % · revient {eur(margin.cost)}</div>
                          </>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="tabular px-3 py-1.5">
                        <div className="flex">
                          <QuickEdit
                            value={article.stock}
                            label={`Quantité disponible de ${article.name}`}
                            done="Stock mis à jour"
                            save={(next) => setStock(article.id, next)}
                            display={<span className={`text-base font-semibold ${article.stock === 0 ? "text-slate-400" : "text-slate-900"}`}>{article.stock}</span>}
                          />
                        </div>
                        {article.showroom > 0 ? <div className="pr-2 text-right text-[11px] text-slate-500">dont {Math.min(article.showroom, article.stock)} au showroom</div> : null}
                      </td>
                      <td className={`tabular px-3 py-2.5 text-right text-base font-semibold ${article.reserved === 0 ? "text-slate-400" : "text-slate-900"}`}>{article.reserved}</td>
                      <td className={`tabular px-3 py-2.5 text-right text-base font-semibold ${article.waiting ? "text-amber-700" : "text-slate-400"}`}>{article.waiting}</td>
                      <td className="px-3 py-2">
                        <StockEntry article={article} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
