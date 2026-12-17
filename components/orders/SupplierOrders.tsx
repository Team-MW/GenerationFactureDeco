"use client";

import { CalendarPlus, Check, Copy, PackageCheck, Pencil, Plus, Search, Share2, Trash2, Undo2, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { adjustStock, cancelSupplierOrder, createArticle, orderFromSupplier, receiveTransport, saveTransport, setArrivalItem } from "@/app/commandes/actions";
import type { Transport } from "@/lib/orders/pricing";
import { toast } from "@/lib/client";
import { toOrder, type StockRow, type Waiter } from "@/lib/orders/stock";
import { Card, CardHeader, buttonPrimary, buttonSecondary } from "../ui";
import { confirmDialog } from "../ConfirmDialog";
import { useAction } from "./OrderActions";
import { inputClass } from "./bits";

const frDate = (date: string) => date.split("-").reverse().join("/");
const SIDES: Record<string, string> = { AD: "Angle droit", AG: "Angle gauche" };

/** Tout ce qui permet au fournisseur d'identifier la pièce, dans l'ordre où on le lui dicte. */
function specs(row: StockRow): [string, string][] {
  return (
    [
      ["Réf.", row.reference],
      ["Dimensions", row.dimensions],
      ["Coloris", row.color],
      ["Tissu", row.fabric],
      ["Code couleur", row.colorCode],
      ["Côté", SIDES[row.orientation] ?? row.orientation],
    ] as [string, string][]
  ).filter(([, value]) => value);
}

/** Texte de la commande, à coller dans un message ou un e-mail au fournisseur. */
function orderText(companyName: string, today: string, lines: { row: StockRow; quantity: number }[]): string {
  return [
    `Bonjour,`,
    ``,
    `Commande ${companyName} du ${frDate(today)} :`,
    ``,
    ...lines.map(({ row, quantity }) => `- ${quantity} × ${row.name}${specs(row).length ? ` — ${specs(row).map(([label, value]) => `${label} ${value}`).join(" — ")}` : ""}`),
    ``,
    `Merci de confirmer la disponibilité et le délai.`,
  ].join("\n");
}

const NEW = "__nouveau__";

/** Un produit du stock, en version courte : de quoi le reconnaître dans une liste. */
export interface CatalogItem {
  id: string;
  name: string;
  dimensions: string;
  color: string;
  supplier: string;
  reference: string;
  category?: string;
}
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const itemLabel = (item: CatalogItem) => [item.name, item.dimensions, item.color].filter(Boolean).join(" · ");

const amount = (text: string) => Number(text.replace(/\s/g, "").replace(",", ".")) || 0;
const unique = (values: (string | undefined)[]) => [...new Set(values.filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b, "fr"));

/**
 * Produit qui n'existe pas encore : quelques informations suffisent. Il est créé tout de suite dans le stock,
 * avec 0 pièce ; ses pièces y entreront à l'arrivée du camion.
 */
function NewProductForm({ catalog, initialName, onCreated, onCancel }: { catalog: CatalogItem[]; initialName: string; onCreated: (item: CatalogItem) => void; onCancel: () => void }) {
  const { pending, run } = useAction();
  const [form, setForm] = useState({ name: initialName, category: "", dimensions: "", color: "", supplier: "", cost: "", price: "" });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((all) => ({ ...all, [key]: e.target.value }));
  const suppliers = useMemo(() => unique(catalog.map((item) => item.supplier)), [catalog]);
  const categories = useMemo(() => unique(catalog.map((item) => item.category)), [catalog]);
  const field = (key: keyof typeof form, label: string, extra: { placeholder?: string; list?: string; decimal?: boolean; wide?: boolean } = {}) => (
    <label className={extra.wide ? "col-span-2" : ""}>
      <span className="mb-1 block text-xs font-medium text-slate-700">{label}</span>
      <input className={inputClass} aria-label={`Nouveau produit : ${label}`} placeholder={extra.placeholder} list={extra.list} inputMode={extra.decimal ? "decimal" : undefined} value={form[key]} onChange={set(key)} />
    </label>
  );
  const name = form.name.trim();
  return (
    <div data-nouveau-produit className="mt-1 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <p className="mb-2 text-sm font-semibold text-slate-900">Nouveau produit</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {field("name", "Nom", { wide: true })}
        {field("category", "Catégorie", { placeholder: "Canapés, lits…", list: "nouveau-produit-categories" })}
        {field("supplier", "Fournisseur", { list: "nouveau-produit-fournisseurs" })}
        {field("dimensions", "Dimensions / modèle", { placeholder: "Angle droit, 160 × 200…" })}
        {field("color", "Tissu / couleur", { placeholder: "Cremona 06, beige…" })}
        {field("cost", "Prix d'achat (€ HT)", { decimal: true, placeholder: "Facultatif" })}
        {field("price", "Prix de vente (€ TTC)", { decimal: true, placeholder: "Vide = calculé" })}
      </div>
      <datalist id="nouveau-produit-categories">
        {categories.map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>
      <datalist id="nouveau-produit-fournisseurs">
        {suppliers.map((value) => (
          <option key={value} value={value} />
        ))}
      </datalist>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-xs text-slate-600">Il sera ajouté au stock avec 0 pièce, puis rempli à l&apos;arrivée du camion.</p>
        <button type="button" onClick={onCancel} className={buttonSecondary}>
          Annuler
        </button>
        <button
          type="button"
          disabled={pending || !name}
          onClick={() =>
            run(async () => {
              const item = { name, category: form.category.trim(), dimensions: form.dimensions.trim(), color: form.color.trim(), supplier: form.supplier.trim(), reference: "" };
              const result = await createArticle({ ...item, cost: amount(form.cost), price: amount(form.price), stock: 0 });
              if (result.ok) onCreated({ ...item, id: result.data.id });
              return result;
            }, `${name} ajouté au stock`)
          }
          className={buttonPrimary}
        >
          <Plus size={16} /> Créer et ajouter
        </button>
      </div>
    </div>
  );
}

/** Recherche d'un produit du stock : on tape quelques lettres, on clique sur la bonne ligne. */
function ProductPicker({ catalog, exclude, onPick }: { catalog: CatalogItem[]; exclude: Set<string>; onPick: (item: CatalogItem) => void }) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState<string | null>(null);
  const found = useMemo(() => {
    const words = plain(query.trim()).split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    return catalog.filter((item) => !exclude.has(item.id) && words.every((word) => plain(`${item.name} ${item.dimensions} ${item.color} ${item.supplier} ${item.reference}`).includes(word))).slice(0, 8);
  }, [catalog, exclude, query]);
  if (creating !== null)
    return (
      <div data-choix-produit>
        <NewProductForm
          catalog={catalog}
          initialName={creating}
          onCancel={() => setCreating(null)}
          onCreated={(item) => {
            onPick(item);
            setCreating(null);
            setQuery("");
          }}
        />
      </div>
    );
  return (
    <div data-choix-produit>
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input className={`${inputClass} pl-9`} aria-label="Chercher un produit à ajouter" placeholder="Chercher un produit, ou taper le nom d'un nouveau…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {query.trim() ? (
        <ul className="mt-1 divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white">
          {found.length === 0 ? <li className="px-3 py-2 text-xs text-slate-500">Aucun produit trouvé dans le stock.</li> : null}
          {found.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(item);
                  setQuery("");
                }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50"
              >
                <Plus size={14} className="shrink-0 text-slate-400" />
                <span className="min-w-0 flex-1 truncate font-medium text-slate-900">{itemLabel(item)}</span>
                <span className="shrink-0 text-xs text-slate-500">{item.supplier || "sans fournisseur"}</span>
              </button>
            </li>
          ))}
          <li>
            <button type="button" data-creer-produit onClick={() => setCreating(query.trim().slice(0, 120))} className="flex w-full items-center gap-2 bg-slate-50 px-3 py-2 text-left text-sm font-medium text-slate-900 hover:bg-slate-100">
              <Plus size={14} className="shrink-0" />
              <span className="min-w-0 flex-1 truncate">Il n&apos;existe pas encore : créer « {query.trim()} »</span>
            </button>
          </li>
        </ul>
      ) : null}
    </div>
  );
}

/** Noter un prochain arrivage : sa date, ses produits et, si on le connaît déjà, le prix du camion. */
function ArrivalForm({ catalog, onClose }: { catalog: CatalogItem[]; onClose: () => void }) {
  const { pending, run } = useAction();
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [cost, setCost] = useState("");
  const [lines, setLines] = useState<{ item: CatalogItem; qty: string }[]>([]);
  const number = name.trim() || (date ? `Arrivage ${frDate(date).slice(0, 5)}` : "");
  const items = lines.map((line) => ({ articleId: line.item.id, qty: Math.max(1, Math.floor(Number(line.qty) || 1)) }));
  const pieces = items.reduce((total, item) => total + item.qty, 0);
  const ready = /^\d{4}-\d{2}-\d{2}$/.test(date) && lines.length > 0;
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Noter un prochain arrivage" hint="Les pièces n'entrent pas en stock tout de suite : elles y entreront quand vous cliquerez sur « Arrivé »" />
      <div className="grid grid-cols-2 gap-3 px-4 py-3 sm:grid-cols-6">
        <label className="col-span-1 sm:col-span-2">
          <span className="mb-1 block text-xs font-medium text-slate-700">Arrivée prévue le</span>
          <input type="date" className={inputClass} aria-label="Date prévue du nouvel arrivage" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="col-span-1 sm:col-span-2">
          <span className="mb-1 block text-xs font-medium text-slate-700">Nom (facultatif)</span>
          <input className={inputClass} aria-label="Nom du nouvel arrivage" placeholder={number || "Ex. : Arrivage 15/12 Mirail"} value={name} onChange={(e) => setName(e.target.value.slice(0, 40))} />
        </label>
        <label className="col-span-2">
          <span className="mb-1 block text-xs font-medium text-slate-700">Prix global du camion (€ HT)</span>
          <input className={inputClass} inputMode="decimal" aria-label="Prix global du nouveau camion" placeholder="Plus tard si inconnu" value={cost} onChange={(e) => setCost(e.target.value)} />
        </label>
        <div className="col-span-2 sm:col-span-6">
          <span className="mb-1 block text-xs font-medium text-slate-700">Produits du camion</span>
          <ProductPicker catalog={catalog} exclude={new Set(lines.map((line) => line.item.id))} onPick={(item) => setLines((all) => [...all, { item, qty: "1" }])} />
        </div>
      </div>
      {lines.length ? (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {lines.map((line, index) => (
            <li key={line.item.id} className="flex items-center gap-3 px-4 py-2">
              <div className="w-20 shrink-0">
                <input className={`${inputClass} tabular text-center`} inputMode="numeric" aria-label={`Quantité de ${itemLabel(line.item)}`} value={line.qty} onChange={(e) => setLines((all) => all.map((l, i) => (i === index ? { ...l, qty: e.target.value.replace(/\D/g, "").slice(0, 4) } : l)))} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900">{itemLabel(line.item)}</p>
                <p className="truncate text-xs text-slate-500">{line.item.supplier || "Fournisseur non renseigné"}</p>
              </div>
              <button type="button" onClick={() => setLines((all) => all.filter((_, i) => i !== index))} aria-label={`Enlever ${itemLabel(line.item)}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-rose-700">
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3">
        <p className="min-w-0 flex-1 text-xs text-slate-600">{!date ? "Indiquez la date prévue." : lines.length === 0 ? "Ajoutez au moins un produit." : `${number} · ${lines.length} produit${lines.length > 1 ? "s" : ""} · ${pieces} pièce${pieces > 1 ? "s" : ""}`}</p>
        <button type="button" onClick={onClose} className={buttonSecondary}>
          Annuler
        </button>
        <button
          type="button"
          disabled={pending || !ready}
          onClick={() =>
            run(async () => {
              const result = await saveTransport({ number, date, cost: Number(cost.replace(/\s/g, "").replace(",", ".")) || 0, expected: true, items });
              if (result.ok) onClose();
              return result;
            }, `${number} noté : ${pieces} pièce${pieces > 1 ? "s" : ""} à venir`)
          }
          className={buttonPrimary}
        >
          <Check size={16} /> Enregistrer l&apos;arrivage
        </button>
      </div>
    </Card>
  );
}

export default function SupplierOrders({ rows, waiters, companyName, today, arrivals = [], catalog = [] }: { rows: StockRow[]; waiters: Record<string, Waiter[]>; companyName: string; today: string; arrivals?: Transport[]; catalog?: CatalogItem[] }) {
  // Formulaire « noter un arrivage » ouvert ou non, et arrivage auquel on est en train d'ajouter un produit.
  const [creating, setCreating] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  // Arrivage choisi par fournisseur : "" = sans date, identifiant d'un arrivage à venir, ou NEW (date + prix du camion à saisir).
  const [dock, setDock] = useState<Record<string, string>>({});
  const [arrival, setArrival] = useState<Record<string, { choice: string; date: string; cost: string }>>({});
  const { pending, run } = useAction();
  // Quantités corrigées à la main (identifiant d'article → saisie) ; sinon, ce que les clients attendent.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const quantityOf = (row: StockRow) => (typed[row.id] === undefined ? toOrder(row) : Math.max(0, Math.floor(Number(typed[row.id]) || 0)));

  const todo = rows.filter((row) => toOrder(row) > 0);
  const ordered = rows.filter((row) => row.onOrder > 0);
  // Arrivages à venir, du plus proche au plus lointain, avec leurs produits (un produit peut être dans plusieurs camions).
  const incomingArrivals = arrivals
    .map((transport) => ({ transport, list: (transport.items ?? []).flatMap((item) => rows.filter((row) => row.id === item.articleId).map((row) => ({ row, qty: item.qty }))) }))
    .filter((entry) => entry.list.length > 0)
    .sort((a, b) => (a.transport.date || "9999").localeCompare(b.transport.date || "9999"));
  const incoming = incomingArrivals;
  const suppliers = [...new Set(todo.map((row) => row.supplier))].sort((a, b) => (!a ? 1 : !b ? -1 : a.localeCompare(b, "fr")));

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast("Commande copiée : collez-la dans votre message au fournisseur");
    } catch {
      toast("Copie impossible sur cet appareil.", "error");
    }
  };

  return (
    <div className="space-y-6">
      {creating ? (
        <div data-nouvel-arrivage>
          <ArrivalForm catalog={catalog} onClose={() => setCreating(false)} />
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setCreating(true)} className={buttonPrimary} data-noter-arrivage>
            <CalendarPlus size={16} /> Noter un prochain arrivage
          </button>
          <p className="text-xs text-slate-500">Un camion est annoncé ? Notez sa date et ce qu&apos;il contient. Le jour où il arrive, un clic et tout entre en stock.</p>
        </div>
      )}
      {todo.length === 0 ? (
        <Card>
          <p className="px-4 py-12 text-center text-sm text-slate-500">Rien à commander : tous les articles vendus sont en stock{ordered.length || incoming.length ? " ou déjà commandés" : ""}.</p>
        </Card>
      ) : null}

      {suppliers.map((supplier) => {
        const list = todo.filter((row) => row.supplier === supplier);
        const lines = list.map((row) => ({ row, quantity: quantityOf(row) })).filter((line) => line.quantity > 0);
        const text = orderText(companyName, today, lines);
        const pieces = lines.reduce((total, line) => total + line.quantity, 0);
        const plan = arrival[supplier] ?? { choice: "", date: "", cost: "" };
        const setPlan = (change: Partial<typeof plan>) => setArrival((all) => ({ ...all, [supplier]: { ...plan, ...change } }));
        const planReady = plan.choice !== NEW || /^\d{4}-\d{2}-\d{2}$/.test(plan.date);
        return (
          <Card key={supplier || "sans"} className="overflow-hidden">
            <CardHeader title={supplier || "Fournisseur non renseigné"} hint={`${list.length} article${list.length > 1 ? "s" : ""} · ${pieces} pièce${pieces > 1 ? "s" : ""} à commander`} />
            <ul className="divide-y divide-slate-100" data-fournisseur={supplier || "sans"}>
              {list.map((row) => (
                <li key={row.id} className="flex flex-wrap items-start gap-3 px-4 py-3" data-article={row.name}>
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="font-medium text-slate-900">{row.name}</p>
                    {specs(row).length ? (
                      <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-700">
                        {specs(row).map(([label, value]) => (
                          <div key={label} className="flex gap-1">
                            <dt className="text-slate-500">{label}</dt>
                            <dd className="font-medium">{value}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : null}
                    {!row.reference || !row.supplier ? (
                      <p className="mt-1 text-xs text-amber-800">
                        {!row.reference && !row.supplier ? "Référence et fournisseur" : !row.reference ? "Référence" : "Fournisseur"} à renseigner dans la fiche du produit (Stock › crayon).
                      </p>
                    ) : null}
                    <p className="mt-1 text-xs text-slate-500">
                      Pour{" "}
                      {(waiters[row.id] ?? []).map((waiter, index) => (
                        <span key={waiter.orderId}>
                          {index ? ", " : ""}
                          <Link href={`/commandes/${waiter.orderId}`} className="underline decoration-slate-300 underline-offset-2 hover:text-slate-900">
                            {waiter.customer} ({waiter.number})
                          </Link>
                          {waiter.quantity > 1 ? ` × ${waiter.quantity}` : ""}
                        </span>
                      ))}
                      {row.onOrder > 0 ? ` · ${row.onOrder} déjà commandé${row.onOrder > 1 ? "s" : ""}` : ""}
                    </p>
                  </div>
                  <label className="w-24">
                    <span className="mb-1 block text-xs font-medium text-slate-700">Quantité</span>
                    <input className={`${inputClass} tabular text-center`} inputMode="numeric" aria-label={`Quantité à commander pour ${row.name}`} value={typed[row.id] ?? String(toOrder(row))} onChange={(e) => setTyped((all) => ({ ...all, [row.id]: e.target.value.replace(/\D/g, "").slice(0, 4) }))} />
                  </label>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-end gap-3 border-t border-slate-100 px-4 py-3">
              <label className="w-full sm:w-64">
                <span className="mb-1 block text-xs font-medium text-slate-700">Arrivage</span>
                <select className={inputClass} aria-label={`Arrivage pour ${supplier || "fournisseur non renseigné"}`} value={plan.choice} onChange={(e) => setPlan({ choice: e.target.value })}>
                  <option value="">Date d&apos;arrivage pas encore connue</option>
                  {arrivals.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.number}
                      {t.date && !t.number.includes(frDate(t.date)) ? ` · prévu le ${frDate(t.date)}` : ""}
                    </option>
                  ))}
                  <option value={NEW}>+ Nouvel arrivage…</option>
                </select>
              </label>
              {plan.choice === NEW ? (
                <>
                  <label className="w-40">
                    <span className="mb-1 block text-xs font-medium text-slate-700">Arrivée prévue le</span>
                    <input type="date" className={inputClass} aria-label="Date prévue de l'arrivage" value={plan.date} onChange={(e) => setPlan({ date: e.target.value })} />
                  </label>
                  <label className="w-44">
                    <span className="mb-1 block text-xs font-medium text-slate-700">Prix global du camion (€ HT)</span>
                    <input className={inputClass} inputMode="decimal" aria-label="Prix global du camion" placeholder="Plus tard si inconnu" value={plan.cost} onChange={(e) => setPlan({ cost: e.target.value })} />
                  </label>
                </>
              ) : null}
              {plan.choice ? <p className="w-full text-xs text-slate-600">À l&apos;arrivée du camion, un clic sur « Arrivé » fait entrer toutes ses pièces en stock, et son prix est divisé entre elles pour le calcul des coûts.</p> : null}
            </div>
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3">
              <button type="button" disabled={lines.length === 0} onClick={() => copy(text)} className={buttonSecondary}>
                <Copy size={16} /> Copier la commande
              </button>
              <button
                type="button"
                disabled={lines.length === 0}
                onClick={async () => {
                  // Partage du téléphone (WhatsApp, e-mail, SMS…) quand il existe, sinon simple copie.
                  if (navigator.share) await navigator.share({ text }).catch(() => {});
                  else await copy(text);
                }}
                className={buttonSecondary}
              >
                <Share2 size={16} /> Envoyer
              </button>
              <button
                type="button"
                disabled={pending || lines.length === 0 || !planReady}
                title={planReady ? undefined : "Indiquez la date prévue de l'arrivage"}
                onClick={() =>
                  run(
                    () =>
                      orderFromSupplier(
                        lines.map((line) => ({ articleId: line.row.id, quantity: line.quantity })),
                        plan.choice === NEW ? { date: plan.date, name: [supplier || "Arrivage", frDate(plan.date)].join(" · "), cost: Number(plan.cost.replace(/\s/g, "").replace(",", ".")) || 0 } : plan.choice ? { transportId: plan.choice } : undefined,
                      ),
                    `Commande notée : ${pieces} pièce${pieces > 1 ? "s" : ""} en attente d'arrivée`,
                  )
                }
                className={`${buttonPrimary} sm:ml-auto`}
              >
                <Check size={16} /> Marquer comme commandé
              </button>
            </div>
          </Card>
        );
      })}

      {incomingArrivals.map(({ transport, list }) => {
        const pieces = list.reduce((total, line) => total + line.qty, 0);
        return (
          <Card key={transport.id} className="overflow-hidden">
            <CardHeader title={`Arrivage ${transport.number.replace(/^Arrivage\s+/i, "")}`} hint={`${transport.date ? `Prévu le ${frDate(transport.date)}` : "Date non renseignée"} · ${pieces} pièce${pieces > 1 ? "s" : ""}${transport.cost > 0 ? "" : " · prix du camion à renseigner dans Transports"}`} />
            <ul className="divide-y divide-slate-100" data-arrivage={transport.number}>
              {list.map(({ row, qty }) => (
                <li key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-3" data-article={row.name}>
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="font-medium text-slate-900">
                      <span className="tabular">{qty} ×</span> {row.name}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">{[row.supplier || "Fournisseur non renseigné", ...specs(row).map(([label, value]) => `${label} ${value}`)].join(" · ")}</p>
                    {(waiters[row.id] ?? []).length ? <p className="mt-0.5 text-xs text-slate-500">Pour {(waiters[row.id] ?? []).map((waiter) => waiter.customer).join(", ")}</p> : null}
                  </div>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={async () => {
                      if (await confirmDialog({ title: "Retirer de cet arrivage ?", message: `${row.name} reviendra dans la liste « à commander » si des clients l'attendent encore.`, confirmLabel: "Retirer" })) run(() => setArrivalItem(transport.id, row.id, 0), "Retiré de l'arrivage");
                    }}
                    className={buttonSecondary}
                  >
                    <Undo2 size={16} /> Retirer
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50 px-4 py-3">
              <div className="min-w-0 flex-1 basis-64">
                {adding === transport.id ? (
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <ProductPicker catalog={catalog} exclude={new Set(list.map((line) => line.row.id))} onPick={(item) => run(() => setArrivalItem(transport.id, item.id, 1), `${item.name} ajouté à ${transport.number} (quantité à corriger dans Transports si besoin)`)} />
                    </div>
                    <button type="button" onClick={() => setAdding(null)} aria-label="Fermer la recherche" className="grid h-10 w-10 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                      <X size={16} />
                    </button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setAdding(transport.id)} className={buttonSecondary}>
                    <Plus size={16} /> Ajouter un produit
                  </button>
                )}
              </div>
              <div className="w-36 shrink-0"><select className={inputClass} aria-label={`Dépôt d'arrivée de ${transport.number}`} value={dock[transport.id] ?? ""} onChange={(e) => setDock((all) => ({ ...all, [transport.id]: e.target.value }))}>
                <option value="">Arrive à…</option>
                <option value="portet">Portet</option>
                <option value="mirail">Mirail</option>
              </select></div>
              <button
                type="button"
                disabled={pending}
                onClick={async () => {
                  if (await confirmDialog({ title: `${transport.number} est arrivé ?`, message: `Les ${pieces} pièce${pieces > 1 ? "s" : ""} affichées ici, et les autres produits de ce camion s'il y en a, vont entrer en stock. Celles attendues par des clients leur seront réservées.`, confirmLabel: "Entrer en stock" })) run(() => receiveTransport(transport.id, dock[transport.id] ?? ""), "Arrivage entré en stock");
                }}
                className={buttonPrimary}
              >
                <PackageCheck size={16} /> Arrivé : entrer en stock
              </button>
            </div>
          </Card>
        );
      })}

      {ordered.length > 0 ? (
        <Card className="overflow-hidden">
          <CardHeader title="Commandé, date d'arrivée pas encore connue" hint="À l'arrivée, cliquez sur « Reçu » : les pièces entrent en stock et sont réservées aux clients qui les attendent" />
          <ul className="divide-y divide-slate-100" data-en-attente>
            {ordered.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-3" data-article={row.name}>
                <div className="min-w-0 flex-1 basis-64">
                  <p className="font-medium text-slate-900">
                    <span className="tabular">{row.onOrder} ×</span> {row.name}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {[row.supplier || "Fournisseur non renseigné", ...specs(row).map(([label, value]) => `${label} ${value}`)].join(" · ")}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Commandé le {frDate(row.onOrderAt)}
                    {(waiters[row.id] ?? []).length ? ` · pour ${(waiters[row.id] ?? []).map((waiter) => waiter.customer).join(", ")}` : ""}
                  </p>
                </div>
                <button type="button" disabled={pending} onClick={() => run(() => adjustStock(row.id, row.onOrder), `${row.onOrder} × ${row.name} entré${row.onOrder > 1 ? "s" : ""} en stock`)} className={buttonPrimary}>
                  <PackageCheck size={16} /> Reçu
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={async () => {
                    if (await confirmDialog({ title: "Annuler cette commande fournisseur ?", message: `${row.name} reviendra dans la liste « à commander » si des clients l'attendent encore.`, confirmLabel: "Annuler la commande" })) run(() => cancelSupplierOrder(row.id), "Commande fournisseur annulée");
                  }}
                  className={buttonSecondary}
                >
                  <Undo2 size={16} /> Annuler
                </button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <p className="flex items-start gap-2 text-xs text-slate-500">
        <Pencil size={13} className="mt-0.5 shrink-0" />
        Un article arrive ici dès qu&apos;un bon de commande contient un produit hors stock. Pour corriger une référence, un tissu ou un fournisseur, ouvrez la fiche du produit dans Stock.
      </p>
    </div>
  );
}
