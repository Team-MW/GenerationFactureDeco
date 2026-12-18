"use client";

import { modelOf, modelTitle } from "@/lib/orders/models";
import { ChevronDown, ChevronRight, ClipboardCheck, Loader2, Plus, Save, Search, Trash2, Truck, Undo2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { deleteTransport, saveTransport, setArrivalItem, setArticleTransport, undoTransportArrival } from "@/app/commandes/actions";
import { toast } from "@/lib/client";
import { dateFr, eur } from "@/lib/format";
import { arrivalStatus } from "@/lib/orders/arrivals";
import { parseProducts } from "@/lib/orders/csv";
import { transportTotals, type PricingSettings, type Transport } from "@/lib/orders/pricing";
import type { StockRow } from "@/lib/orders/stock";
import { Card, buttonPrimary, buttonSecondary } from "../ui";
import { confirmDialog } from "../ConfirmDialog";
import { ArrivalBadge, ArrivalCheckModal } from "./ArrivalCheck";
import { useAction } from "./OrderActions";
import { QuickEdit } from "./StockGrid";
import { inputClass } from "./bits";

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const num = (s: string) => Number(String(s).replace(/\s/g, "").replace(",", ".")) || 0;

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="px-4 py-3">
      <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="tabular mt-1 text-xl font-semibold text-slate-900">{value}</div>
      {hint ? <div className="mt-0.5 text-xs text-slate-500">{hint}</div> : null}
    </Card>
  );
}

/** Formulaire d'un transport : numéro, date, coût, note. */
function TransportForm({ transport, suggestion, rows = [], onClose }: { transport?: Transport; suggestion: string; rows?: StockRow[]; onClose: () => void }) {
  const { pending, run } = useAction();
  const [number, setNumber] = useState(transport?.number ?? "");
  const [date, setDate] = useState(transport?.date ?? "");
  const [cost, setCost] = useState(transport ? String(transport.cost).replace(".", ",") : "");
  const [note, setNote] = useState(transport?.note ?? "");
  // Nouveau transport : arrivage à venir par défaut (les pièces entrent en stock au clic sur « Arrivé »).
  const [expected, setExpected] = useState(true);
  // Liste de l'arrivage lue dans un fichier (colonnes « reference » et « quantite ») : produits rattachés à la création.
  const [items, setItems] = useState<{ articleId: string; qty: number; name: string }[]>([]);
  const readList = async (file: File | undefined) => {
    if (!file) return;
    try {
      const { lines } = parseProducts(await file.text());
      const byReference = new Map(rows.filter((row) => row.reference).map((row) => [row.reference.toLowerCase(), row]));
      const unknown = lines.filter((line) => !byReference.has(line.reference.toLowerCase()));
      // Une seule référence inconnue et rien n'est pris : un arrivage incomplet fausserait la part de transport de chaque pièce.
      if (unknown.length) return void toast(`${unknown.length} produit${unknown.length > 1 ? "s" : ""} du fichier introuvable${unknown.length > 1 ? "s" : ""} dans le stock : ${unknown.slice(0, 3).map((line) => line.name).join(", ")}${unknown.length > 3 ? "…" : ""}`, "error");
      setItems(lines.map((line) => ({ articleId: byReference.get(line.reference.toLowerCase())!.id, qty: Math.max(1, Math.floor(line.stock ?? 1)), name: line.name })));
    } catch (error) {
      toast(error instanceof Error ? error.message : "Fichier illisible.", "error");
    }
  };
  return (
    <form
      className="flex flex-wrap items-end gap-3 border-b border-slate-100 bg-slate-50 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        run(async () => {
          const result = await saveTransport({ id: transport?.id, number: number.trim() || suggestion, date, cost: num(cost), note, ...(transport ? {} : { expected, ...(items.length ? { items: items.map(({ articleId, qty }) => ({ articleId, qty })) } : {}) }) });
          if (result.ok) onClose();
          return result;
        }, transport ? "Transport modifié" : "Transport créé");
      }}
    >
      <label>
        <span className="mb-1 block text-xs font-medium text-slate-700">Numéro du transport</span>
        <input className={`${inputClass} w-44`} aria-label="Numéro du transport" placeholder={suggestion} value={number} onChange={(e) => setNumber(e.target.value)} autoFocus />
      </label>
      <label>
        <span className="mb-1 block text-xs font-medium text-slate-700">Date d&apos;arrivée</span>
        <input type="date" className={`${inputClass} w-44`} aria-label="Date d'arrivée du transport" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label>
        <span className="mb-1 block text-xs font-medium text-slate-700">Coût total (€ HT)</span>
        <input className={`${inputClass} w-40`} inputMode="decimal" aria-label="Coût total du transport" placeholder={transport ? "Ex. : 2 400" : "Plus tard si inconnu"} value={cost} onChange={(e) => setCost(e.target.value)} />
      </label>
      <label className="min-w-[200px] flex-1">
        <span className="mb-1 block text-xs font-medium text-slate-700">Note (facultatif)</span>
        <input className={inputClass} aria-label="Note du transport" placeholder="Transporteur, provenance…" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      {transport ? null : (
        <div className="flex w-full flex-wrap items-center gap-3 text-sm text-slate-700">
          <label className={`${buttonSecondary} cursor-pointer`}>
            <Plus size={16} /> Liste de l&apos;arrivage (fichier)
            <input type="file" accept=".csv,text/csv" className="hidden" aria-label="Fichier de l'arrivage" onChange={(e) => readList(e.target.files?.[0])} />
          </label>
          <span className="min-w-0 flex-1 text-xs text-slate-500" data-liste-arrivage>
            {items.length
              ? `${items.length} produit${items.length > 1 ? "s" : ""}, ${items.reduce((total, item) => total + item.qty, 0)} pièces : ${items.map((item) => `${item.qty} × ${item.name}`).join(" · ")}`
              : "Facultatif : un fichier avec les colonnes « reference », « nom » et « quantite ». Sinon, ajoutez les produits un par un après la création."}
          </span>
        </div>
      )}
      {transport ? null : (
        <label className="flex w-full cursor-pointer items-start gap-2 text-sm text-slate-700">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-black" checked={expected} onChange={(e) => setExpected(e.target.checked)} />
          <span>
            Arrivage à venir : les pièces entreront en stock après le contrôle de l&apos;arrivage.
            <span className="block text-xs text-slate-500">Décochez si la marchandise est déjà en stock (le transport ne sert alors qu&apos;au calcul des coûts).</span>
          </span>
        </label>
      )}
      <button type="submit" disabled={pending} className={buttonPrimary}>
        {pending ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} {transport ? "Enregistrer" : "Créer le transport"}
      </button>
      <button type="button" onClick={onClose} className={buttonSecondary}>
        Annuler
      </button>
    </form>
  );
}

/** Ajout d'un produit à un transport : recherche parmi les produits qui n'y sont pas encore. */
function AddProduct({ transport, rows, onClose }: { transport: Transport; rows: StockRow[]; onClose: () => void }) {
  const { pending, run } = useAction();
  const [query, setQuery] = useState("");
  const [qty, setQty] = useState("1");
  const matches = useMemo(() => {
    const words = normalize(query.trim()).split(/\s+/).filter(Boolean);
    const inside = new Set((transport.items ?? []).map((item) => item.articleId));
    return rows.filter((row) => (transport.expected ? !inside.has(row.id) : row.truckId !== transport.id) && words.every((w) => normalize(`${row.name} ${row.category} ${row.dimensions} ${row.color} ${row.reference} ${row.supplier} ${row.fabric} ${row.colorCode} ${row.orientation}`).includes(w))).slice(0, 8);
  }, [rows, query, transport]);
  return (
    <div className="border-t border-slate-100 bg-slate-50 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className={`${inputClass} pl-9`} aria-label={`Produit à ajouter à ${transport.number}`} placeholder="Rechercher : teddy ag 06, orion soft 03…" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          Pièces
          <input className={`${inputClass} w-20 text-center`} inputMode="numeric" aria-label="Nombre de pièces à ajouter" value={qty} onChange={(e) => setQty(e.target.value)} />
        </label>
        <button type="button" onClick={onClose} className={buttonSecondary}>
          <X size={16} /> Fermer
        </button>
      </div>
      {query.trim() ? (
        <ul className="mt-2 divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white">
          {matches.length === 0 ? <li className="px-3 py-2.5 text-sm text-slate-500">Aucun produit ne correspond.</li> : null}
          {matches.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => setArticleTransport(row.id, transport.id, Math.max(1, Math.floor(num(qty)))), `${row.name} ajouté à ${transport.number}`)}
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50 disabled:opacity-50"
              >
                <span className="min-w-0">
                  <span className="font-medium text-slate-900">{modelTitle(row)}</span>
                  <span className="ml-2 text-xs text-slate-500">{[modelOf(row).detail, row.color].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="shrink-0 text-xs text-slate-500">{row.truckId && !transport.expected ? "déjà dans un autre transport : sera déplacé" : "ajouter"}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Liste des transports (camions, conteneurs) avec leur contenu et la part de coût de chaque article. */
export default function TransportsBoard({ rows, pricing, today }: { rows: StockRow[]; pricing: PricingSettings; today: string }) {
  const { pending, run } = useAction();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  // Arrivage en cours de contrôle (ce qui est arrivé, ce qui manque).
  const [checking, setChecking] = useState<string | null>(null);
  // Lignes dont on a changé l'état à la main. Sans y toucher : les arrivages à venir sont dépliés, les camions arrivés repliés.
  const [toggled, setOpen] = useState<Set<string>>(() => new Set());
  const totals = useMemo(() => transportTotals(rows, pricing.transports), [rows, pricing.transports]);
  // D'abord les arrivages à venir (le plus proche en premier), puis les camions arrivés (le plus récent en premier).
  const transports = useMemo(
    () =>
      [...pricing.transports].sort(
        (a, b) =>
          Number(Boolean(b.expected)) - Number(Boolean(a.expected)) ||
          (a.expected ? (a.date || "9999").localeCompare(b.date || "9999") : (b.date || "").localeCompare(a.date || "")) ||
          a.number.localeCompare(b.number, "fr", { numeric: true }),
      ),
    [pricing.transports],
  );
  const awaited = transports.filter((t) => t.expected);
  const toCheck = awaited.filter((t) => (t.items?.length ?? 0) > 0 && arrivalStatus(t, today).due).length;
  const awaitedUnits = awaited.reduce((t, transport) => t + (totals.get(transport.id)?.units ?? 0), 0);
  const open = checking ? pricing.transports.find((t) => t.id === checking && t.expected) : undefined;
  const suggestion = useMemo(() => {
    const used = pricing.transports.map((t) => Number((t.number.match(/(\d+)\s*$/) || [])[1]) || 0);
    return `CAM-${String(Math.max(0, ...used) + 1).padStart(3, "0")}`;
  }, [pricing.transports]);

  const totalCost = pricing.transports.reduce((t, transport) => t + transport.cost, 0);
  // Coût moyen : sur les pièces vraiment arrivées, pas sur celles encore attendues.
  const totalUnits = [...totals.values()].reduce((t, entry) => t + (entry.transport.expected ? 0 : entry.units), 0);
  const linkedProducts = rows.filter((row) => row.truckId && totals.has(row.truckId)).length;
  const toggle = (id: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="À contrôler" value={String(toCheck)} hint={toCheck ? `arrivage${toCheck > 1 ? "s" : ""} dont la date est passée` : "aucun arrivage en attente de contrôle"} />
        <Tile label="Pièces attendues" value={String(awaitedUnits)} hint={`dans ${awaited.length} arrivage${awaited.length > 1 ? "s" : ""} à venir`} />
        <Tile label="Coût des transports" value={eur(totalCost)} hint={`${pricing.transports.length} camion${pricing.transports.length > 1 ? "s" : ""} et conteneur${pricing.transports.length > 1 ? "s" : ""} · hors taxes`} />
        <Tile label="Coût moyen par article" value={totalUnits > 0 ? eur(totalCost / totalUnits) : "—"} hint={`${totalUnits} pièce${totalUnits > 1 ? "s" : ""} arrivée${totalUnits > 1 ? "s" : ""} · ${linkedProducts} produit${linkedProducts > 1 ? "s" : ""}`} />
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
          <p className="min-w-0 flex-1 text-sm text-slate-600">Quand un camion arrive, cliquez sur « Contrôler l&apos;arrivage » : vous notez ce qui est arrivé et ce qui manque, puis le stock se met à jour. Le coût du transport est ensuite divisé entre ses pièces.</p>
          <button
            type="button"
            onClick={() => {
              setCreating((v) => !v);
              setEditing(null);
            }}
            className={buttonPrimary}
          >
            {creating ? <X size={16} /> : <Plus size={16} />} {creating ? "Fermer" : "Nouveau transport"}
          </button>
        </div>
        {creating ? <TransportForm suggestion={suggestion} rows={rows} onClose={() => setCreating(false)} /> : null}

        {transports.length === 0 ? (
          <p className="px-4 py-14 text-center text-sm text-slate-500">Aucun transport pour l&apos;instant. Créez-en un ici, ou cochez des produits dans « Coûts & marges » puis « Nouveau transport ».</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {transports.map((transport, index) => {
              const entry = totals.get(transport.id)!;
              // Titre de partie : « Arrivages attendus », puis « Camions arrivés ».
              const heading = index === 0 || Boolean(transports[index - 1].expected) !== Boolean(transport.expected) ? (transport.expected ? `Arrivages attendus · ${awaited.length}` : `Camions arrivés · ${transports.length - awaited.length}`) : "";
              const showCost = !transport.expected || transport.cost > 0;
              // Arrivage à venir : sa propre liste. Transport arrivé : les produits qui lui sont rattachés.
              const items = (
                transport.expected
                  ? (transport.items ?? []).flatMap((item) => rows.filter((row) => row.id === item.articleId).map((row) => ({ row, qty: item.qty })))
                  : rows.filter((row) => row.truckId === transport.id).map((row) => ({ row, qty: Math.max(1, row.truckQty) }))
              ).sort((a, b) => a.row.name.localeCompare(b.row.name, "fr"));
              const expanded = toggled.has(transport.id) !== Boolean(transport.expected);
              return (
                <li key={transport.id} data-transport={transport.number}>
                  {heading ? <h2 className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-[11px] font-semibold uppercase tracking-wide text-slate-600">{heading}</h2> : null}
                  {editing === transport.id ? (
                    <TransportForm transport={transport} suggestion={suggestion} onClose={() => setEditing(null)} />
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
                      <button type="button" onClick={() => toggle(transport.id)} aria-expanded={expanded} aria-label={`${expanded ? "Replier" : "Déplier"} ${transport.number}`} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                        {expanded ? <ChevronDown size={18} className="shrink-0 text-slate-400" /> : <ChevronRight size={18} className="shrink-0 text-slate-400" />}
                        <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${transport.expected ? (arrivalStatus(transport, today).due ? "bg-amber-100 text-amber-800" : "bg-sky-100 text-sky-800") : "bg-emerald-100 text-emerald-800"}`}>
                          <Truck size={18} />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-base font-semibold text-slate-900">{transport.number}</span>
                          <span className="block truncate text-xs text-slate-500">{[transport.expected ? (transport.date ? `arrivage prévu le ${dateFr(transport.date)}` : "arrivage à venir") : transport.date ? `arrivé le ${dateFr(transport.date)}` : "date non renseignée", transport.note].filter(Boolean).join(" · ")}</span>
                          {transport.expected ? (
                            <span className="mt-1 block">
                              <ArrivalBadge transport={transport} today={today} />
                            </span>
                          ) : null}
                        </span>
                      </button>
                      <dl className="tabular flex gap-5 text-right text-sm">
                        <div>
                          <dt className="text-[11px] uppercase tracking-wide text-slate-500">Coût</dt>
                          <dd className="font-semibold text-slate-900">{eur(transport.cost)}</dd>
                        </div>
                        <div>
                          <dt className="text-[11px] uppercase tracking-wide text-slate-500">{transport.expected ? "Pièces attendues" : "Pièces"}</dt>
                          <dd className="font-semibold text-slate-900">{entry.units}</dd>
                        </div>
                        <div>
                          <dt className="text-[11px] uppercase tracking-wide text-slate-500">Par article</dt>
                          <dd className="font-semibold text-slate-900">{entry.units > 0 ? eur(entry.perUnit) : "—"}</dd>
                        </div>
                      </dl>
                      <div className="flex flex-wrap gap-2">
                        {transport.expected ? (
                          <button type="button" disabled={entry.units === 0} title={entry.units === 0 ? "Ajoutez d'abord les produits de cet arrivage" : "Noter ce qui est arrivé et ce qui manque"} onClick={() => setChecking(transport.id)} className={buttonPrimary}>
                            <ClipboardCheck size={16} /> Contrôler l&apos;arrivage
                          </button>
                        ) : null}
                        {!transport.expected && entry.units > 0 ? (
                          <button
                            type="button"
                            disabled={pending}
                            title="Arrivée validée par erreur : les pièces ressortent du stock"
                            onClick={() =>
                              void confirmDialog({
                                title: `Annuler l'arrivée de ${transport.number} ?`,
                                message: `Ses ${entry.units} pièce${entry.units > 1 ? "s" : ""} ressortent du stock et l'arrivage redevient « à venir ». À faire seulement si ce camion n'est pas vraiment arrivé.`,
                                confirmLabel: "Annuler l'arrivée",
                                tone: "danger",
                              }).then(
                                (ok) =>
                                  ok &&
                                  run(async () => {
                                    const result = await undoTransportArrival(transport.id);
                                    if (result.ok) {
                                      const { pieces, short } = result.data as { pieces: number; short: number };
                                      toast(`${pieces} pièce${pieces > 1 ? "s" : ""} ressortie${pieces > 1 ? "s" : ""} du stock : l'arrivage est de nouveau à venir${short ? ` · attention, ${short} pièce${short > 1 ? "s" : ""} n'étai${short > 1 ? "ent" : "t"} plus en stock` : ""}`, short ? "error" : "success");
                                    }
                                    return result;
                                  }),
                              )
                            }
                            className={buttonSecondary}
                          >
                            <Undo2 size={16} /> Annuler l&apos;arrivée
                          </button>
                        ) : null}
                        <button type="button" onClick={() => setEditing(transport.id)} className={buttonSecondary}>
                          Modifier
                        </button>
                        <button
                          type="button"
                          disabled={pending}
                          aria-label={`Supprimer ${transport.number}`}
                          onClick={() =>
                            void confirmDialog({ title: `Supprimer le transport ${transport.number} ?`, message: `Ses ${entry.products} produit${entry.products > 1 ? "s" : ""} seront détachés et ne porteront plus de part de transport. Les produits eux-mêmes ne sont pas supprimés.`, confirmLabel: "Supprimer", tone: "danger" }).then(
                              (ok) => ok && run(() => deleteTransport(transport.id), "Transport supprimé"),
                            )
                          }
                          className="grid h-9 w-9 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  )}

                  {expanded ? (
                    <div className="border-t border-slate-100 bg-white">
                      {items.length === 0 ? (
                        <p className="px-4 py-4 text-sm text-slate-500">Aucun produit rattaché : tant qu&apos;il est vide, son coût n&apos;est réparti nulle part.</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[640px] border-collapse text-sm">
                            <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500">
                              <tr>
                                <th className="px-4 py-2 font-medium">Produit</th>
                                <th className="px-3 py-2 font-medium">Fournisseur</th>
                                <th className="px-3 py-2 text-right font-medium">{transport.expected ? "Pièces attendues" : "Pièces"}</th>
                                {transport.expected ? <th className="px-3 py-2 text-right font-medium">Attendues par des clients</th> : null}
                                {showCost ? <th className="px-3 py-2 text-right font-medium">Part par pièce</th> : null}
                                {showCost ? <th className="px-3 py-2 text-right font-medium">Part du produit</th> : null}
                                <th className="w-10 px-2 py-2" />
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {items.map(({ row, qty }) => {
                                return (
                                  <tr key={row.id}>
                                    <td className="px-4 py-2">
                                      <div className="font-medium text-slate-900">{modelTitle(row)}</div>
                                      <div className="text-xs text-slate-500">{[modelOf(row).detail, row.color].filter(Boolean).join(" · ")}</div>
                                    </td>
                                    <td className="px-3 py-2 text-slate-700">{row.supplier || <span className="text-slate-300">—</span>}</td>
                                    <td className="tabular px-3 py-1">
                                      <div className="flex">
                                        <QuickEdit value={qty} label={`Pièces de ${row.name} dans ${transport.number}`} done="Quantité mise à jour" save={(next) => (transport.expected ? setArrivalItem(transport.id, row.id, Math.max(1, next)) : setArticleTransport(row.id, transport.id, next))} display={<span className="font-semibold text-slate-900">{qty}</span>} />
                                      </div>
                                    </td>
                                    {transport.expected ? <td className="tabular px-3 py-2 text-right">{row.waiting > 0 ? <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-800">{row.waiting}</span> : <span className="text-slate-300">—</span>}</td> : null}
                                    {showCost ? <td className="tabular whitespace-nowrap px-3 py-2 text-right text-slate-700">{eur(entry.perUnit)}</td> : null}
                                    {showCost ? <td className="tabular whitespace-nowrap px-3 py-2 text-right font-medium text-slate-900">{eur(entry.perUnit * qty)}</td> : null}
                                    <td className="px-2 py-1">
                                      <button type="button" disabled={pending} aria-label={`Retirer ${row.name} de ${transport.number}`} title="Retirer du transport" onClick={() => run(() => (transport.expected ? setArrivalItem(transport.id, row.id, 0) : setArticleTransport(row.id, "", 0)), `${row.name} retiré de ${transport.number}`)} className="grid h-8 w-8 place-items-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                                        <X size={15} />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                            <tfoot className="bg-slate-50 font-semibold text-slate-900">
                              <tr>
                                <td colSpan={2} className="px-4 py-2 text-right text-xs font-medium uppercase tracking-wide text-slate-500">
                                  {entry.products} produit{entry.products > 1 ? "s" : ""}
                                </td>
                                <td className="tabular px-3 py-2 text-right">{entry.units}</td>
                                {transport.expected ? <td /> : null}
                                {showCost ? <td /> : null}
                                {showCost ? <td className="tabular whitespace-nowrap px-3 py-2 text-right">{eur(transport.cost)}</td> : null}
                                <td />
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      )}
                      {adding === transport.id ? (
                        <AddProduct transport={transport} rows={rows} onClose={() => setAdding(null)} />
                      ) : (
                        <div className="border-t border-slate-100 px-4 py-2.5">
                          <button type="button" onClick={() => setAdding(transport.id)} className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 underline-offset-2 hover:underline">
                            <Plus size={15} /> Ajouter un produit à ce transport
                          </button>
                        </div>
                      )}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      {open ? <ArrivalCheckModal key={open.id} transport={open} rows={rows} today={today} onClose={() => setChecking(null)} /> : null}
    </>
  );
}
