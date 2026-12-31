"use client";

import { Check, Hourglass, Loader2, Minus, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { updateOrder } from "@/app/commandes/actions";
import { toast } from "@/lib/client";
import { eur } from "@/lib/format";
import { DELIVERY_MODES, isPickup, orderTotals } from "@/lib/orders/logic";
import type { DeliveryMode, Order } from "@/lib/orders/types";
import { buttonPrimary, buttonSecondary } from "../ui";
import { ExpoButton, inputClass } from "./bits";

/** Article du stock qu'on peut ajouter au bon. */
export interface EditArticle {
  id: string;
  /** Désignation complète, comme sur le bon (« Canapé Orion · Angle droit · Soft 03 »). */
  label: string;
  reference: string;
  price: number;
  stock: number;
}

interface EditLine {
  key: string;
  /** Ligne déjà sur le bon (identifiant), sinon article ajouté. */
  lineId?: string;
  articleId: string;
  name: string;
  reference: string;
  price: string;
  quantity: number;
  /** Modèle d'exposition : la vente n'enlève rien du stock. */
  expo: boolean;
  /** Prix et quantité avant correction (ligne déjà sur le bon), pour montrer ce qui change. */
  was?: { price: number; quantity: number; expo: boolean };
}

const num = (s: string) => Number(String(s).replace(",", ".")) || 0;
const flat = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function Editor({ order, articles, onClose }: { order: Order; articles: EditArticle[]; onClose: () => void }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [lines, setLines] = useState<EditLine[]>(() =>
    order.lines.map((l) => ({ key: l.id, lineId: l.id, articleId: l.articleId, name: l.name, reference: l.reference, price: String(l.unitPrice), quantity: l.quantity, expo: Boolean(l.expo), was: { price: l.unitPrice, quantity: l.quantity, expo: Boolean(l.expo) } })),
  );
  const [query, setQuery] = useState("");
  const [discountType, setDiscountType] = useState<"percent" | "amount">(order.discount.type);
  const [discountValue, setDiscountValue] = useState(order.discount.value > 0 ? String(order.discount.value) : "");
  const [mode, setMode] = useState<DeliveryMode>(order.delivery.mode);
  const [offered, setOffered] = useState(order.delivery.offered);
  const [adjustment, setAdjustment] = useState(order.delivery.adjustment ? String(order.delivery.adjustment) : "");
  const [observations, setObservations] = useState(order.observations);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && !saving && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  const byId = useMemo(() => new Map(articles.map((a) => [a.id, a])), [articles]);
  const matches = useMemo(() => {
    const words = flat(query.trim()).split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const used = new Set(lines.map((l) => l.articleId));
    return articles.filter((a) => !used.has(a.id) && words.every((w) => flat(`${a.label} ${a.reference}`).includes(w))).slice(0, 8);
  }, [articles, lines, query]);

  const update = (key: string, patch: Partial<EditLine>) => setLines((list) => list.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const add = (article: EditArticle) => {
    setLines((list) => [...list, { key: `n-${article.id}`, articleId: article.id, name: article.label, reference: article.reference, price: article.price > 0 ? String(article.price) : "", quantity: 1, expo: false }]);
    setQuery("");
  };

  // Le tarif d'origine de la formule est gardé tant qu'elle ne change pas.
  const basePrice = mode === order.delivery.mode ? order.delivery.basePrice : DELIVERY_MODES[mode].price;
  const delivery = { mode, basePrice, adjustment: mode === "retrait" ? 0 : num(adjustment), offered: mode !== "retrait" && offered };
  const before = orderTotals(order);
  const after = orderTotals({
    lines: lines.map((l) => ({ id: "", articleId: "", name: "", reference: "", reserved: true, unitPrice: num(l.price), quantity: l.quantity })),
    discount: { type: discountType, value: num(discountValue) },
    delivery,
    extras: order.extras,
  });
  const gap = Math.round((after.total - before.total) * 100) / 100;
  const paid = Math.max(0, order.paid || 0);
  const removed = order.lines.filter((l) => !lines.some((e) => e.lineId === l.id));
  const noAddress = mode !== "retrait" && (!order.customer.address || !order.customer.city);

  const save = async () => {
    if (lines.length === 0) return toast("Gardez au moins un article. Pour tout retirer, annulez le bon.", "error");
    const unpriced = lines.find((l) => num(l.price) <= 0);
    if (unpriced) return toast(`Indiquez le prix de « ${unpriced.name} ».`, "error");
    setSaving(true);
    const result = await updateOrder(order.id, {
      lines: lines.map((l) => (l.lineId ? { id: l.lineId, unitPrice: num(l.price), quantity: l.quantity, expo: l.expo } : { articleId: l.articleId, unitPrice: num(l.price), quantity: l.quantity, expo: l.expo })),
      discount: { type: discountType, value: num(discountValue) },
      delivery: { mode, adjustment: delivery.adjustment, offered: delivery.offered },
      observations,
    });
    setSaving(false);
    if (!result.ok) return toast(result.error, "error");
    toast(result.data.changed ? "Bon modifié" : "Aucun changement à enregistrer", result.data.changed ? "success" : "info");
    onClose();
    router.refresh();
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-start justify-center overflow-y-auto bg-black/50 p-2 md:p-6" role="dialog" aria-modal="true" aria-label={`Modifier le bon ${order.number}`} onMouseDown={(event) => event.target === event.currentTarget && !saving && onClose()}>
      <div data-modifier-bon className="w-full max-w-3xl overflow-hidden rounded-2xl bg-slate-50 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-4 py-4 md:px-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-900 text-white">
              <Pencil size={18} />
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-slate-900">Modifier le bon {order.number}</h2>
              <p className="text-sm text-slate-500">{order.customer.name} · corrigez ce qui est faux, le bon et les totaux se mettent à jour.</p>
            </div>
          </div>
          <button type="button" aria-label="Fermer" onClick={onClose} disabled={saving} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>

        <div className="flex flex-col gap-4 p-3 md:p-5">
          {order.signature || order.invoice || order.status === "done" ? (
            <ul data-avertissements className="list-disc rounded-lg border border-amber-200 bg-amber-50 py-2.5 pl-8 pr-3 text-sm text-amber-900">
              {order.signature ? <li>Le client a déjà signé ce bon. S&apos;il change, faites-le signer à nouveau : l&apos;ancien bon signé reste consultable.</li> : null}
              {order.invoice ? <li>La facture {order.invoice.number} suivra les mêmes changements.</li> : null}
              {order.status === "done" ? <li>Ce bon est déjà marqué {isPickup(order) ? "retiré" : "livré"} : à corriger seulement en cas d&apos;erreur.</li> : null}
            </ul>
          ) : null}

          <section className="rounded-xl border border-slate-200 bg-white p-3 md:p-4">
            <h3 className="text-sm font-semibold text-slate-900">Articles</h3>
            <ul className="mt-3 flex flex-col gap-2.5">
              {lines.map((line) => {
                const price = num(line.price);
                const priceChanged = line.was ? price !== line.was.price : false;
                const qtyChanged = line.was ? line.quantity !== line.was.quantity : false;
                const article = byId.get(line.articleId);
                // Pièces à sortir du stock en plus : toute la quantité pour un ajout, seulement le surplus pour une ligne déjà là.
                const extra = line.expo ? 0 : line.was && !line.was.expo ? line.quantity - line.was.quantity : line.quantity;
                return (
                  <li key={line.key} data-ligne-bon className={`rounded-lg border p-3 ${line.was ? "border-slate-200" : "border-emerald-300 bg-emerald-50/40"}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-slate-900">{line.name}</div>
                        <div className="tabular truncate text-xs text-slate-500">
                          {line.reference}
                          {!line.was ? <span className="font-medium text-emerald-700">{line.reference ? " · " : ""}Ajouté</span> : null}
                        </div>
                      </div>
                      <div className="tabular shrink-0 text-sm font-semibold text-slate-900">{eur(price * line.quantity)}</div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
                      <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                        <span className="shrink-0 whitespace-nowrap">Prix à l&apos;unité (€)</span>
                        <input
                          className={`${inputClass} max-w-28 ${priceChanged ? "border-amber-400 bg-amber-50" : ""}`}
                          inputMode="decimal"
                          aria-label={`Prix à l'unité de ${line.name}`}
                          value={line.price}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => update(line.key, { price: e.target.value })}
                        />
                      </label>
                      <div className="flex items-center gap-1">
                        <span className="mr-1 text-xs font-medium text-slate-700">Quantité</span>
                        <button type="button" aria-label={`Diminuer la quantité de ${line.name}`} onClick={() => update(line.key, { quantity: Math.max(1, line.quantity - 1) })} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
                          <Minus size={16} />
                        </button>
                        <input
                          aria-label={`Quantité de ${line.name}`}
                          inputMode="numeric"
                          value={line.quantity}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => update(line.key, { quantity: Math.min(999, Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1)) })}
                          className={`tabular h-9 w-14 rounded-lg border text-center text-sm font-semibold text-slate-900 focus:border-black focus:outline-none ${qtyChanged ? "border-amber-400 bg-amber-50" : "border-slate-200"}`}
                        />
                        <button type="button" aria-label={`Augmenter la quantité de ${line.name}`} onClick={() => update(line.key, { quantity: Math.min(999, line.quantity + 1) })} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
                          <Plus size={16} />
                        </button>
                      </div>
                      <ExpoButton on={line.expo} name={line.name} onChange={(expo) => update(line.key, { expo })} />
                      <button type="button" aria-label={`Retirer ${line.name} du bon`} onClick={() => setLines((list) => list.filter((l) => l.key !== line.key))} className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50">
                        <Trash2 size={14} /> Retirer
                      </button>
                    </div>
                    {line.was && (priceChanged || qtyChanged) ? (
                      <div data-ligne-modifiee className="tabular mt-2 flex flex-wrap items-center gap-x-2 text-xs text-amber-800">
                        Avant : {line.was.quantity} × {eur(line.was.price)}
                        <button type="button" onClick={() => update(line.key, { price: String(line.was!.price), quantity: line.was!.quantity })} className="font-medium underline hover:text-amber-950">
                          Remettre
                        </button>
                      </div>
                    ) : null}
                    {article && extra > 0 ? (
                      article.stock >= extra ? (
                        <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                          <Check size={12} strokeWidth={2.5} /> {extra} pièce{extra > 1 ? "s" : ""} de plus à prendre : en stock ({article.stock})
                        </div>
                      ) : (
                        <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                          <Hourglass size={12} /> Pas assez en stock ({article.stock}) : cette ligne passera en attente
                        </div>
                      )
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {removed.length ? (
              <p data-retires className="mt-2.5 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-800">
                Retiré du bon : {removed.map((l) => `${l.quantity} × ${l.name}`).join(", ")}.{" "}
                <button type="button" onClick={() => setLines((list) => [...list, ...removed.map((l) => ({ key: l.id, lineId: l.id, articleId: l.articleId, name: l.name, reference: l.reference, price: String(l.unitPrice), quantity: l.quantity, expo: Boolean(l.expo), was: { price: l.unitPrice, quantity: l.quantity, expo: Boolean(l.expo) } }))])} className="font-medium underline hover:text-rose-950">
                  Remettre
                </button>
              </p>
            ) : null}
            <div className="relative mt-3">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input className={`${inputClass} pl-9`} aria-label="Ajouter un article au bon" placeholder="Ajouter un article : canapé, lit 160, coloris, référence…" value={query} onChange={(e) => setQuery(e.target.value)} />
              {query.trim() ? (
                <ul className="mt-1 divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
                  {matches.length === 0 ? <li className="px-3 py-2.5 text-sm text-slate-500">Aucun article du stock ne correspond.</li> : null}
                  {matches.map((article) => (
                    <li key={article.id}>
                      <button type="button" data-proposition onClick={() => add(article)} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-slate-50">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-slate-900">{article.label}</span>
                          <span className="tabular block truncate text-xs text-slate-500">
                            {article.reference ? `${article.reference} · ` : ""}
                            {article.stock > 0 ? `${article.stock} en stock` : "Hors stock"}
                          </span>
                        </span>
                        <span className="tabular shrink-0 text-sm font-semibold text-slate-900">{article.price > 0 ? eur(article.price) : <span className="text-xs font-medium text-amber-700">Prix à saisir</span>}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </section>

          <section className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2 md:p-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Réduction</h3>
              <div className="mt-2 flex gap-2">
                <select className={inputClass} aria-label="Type de réduction" value={discountType} onChange={(e) => setDiscountType(e.target.value === "amount" ? "amount" : "percent")}>
                  <option value="percent">En pourcentage (%)</option>
                  <option value="amount">En euros (€)</option>
                </select>
                <input className={`${inputClass} max-w-28`} inputMode="decimal" aria-label="Valeur de la réduction" placeholder="0" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} />
              </div>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Livraison</h3>
              <select className={`${inputClass} mt-2`} aria-label="Mode de livraison" value={mode} onChange={(e) => setMode(e.target.value as DeliveryMode)}>
                {(Object.keys(DELIVERY_MODES) as DeliveryMode[]).map((key) => (
                  <option key={key} value={key}>
                    {DELIVERY_MODES[key].label} · {key === "retrait" ? "gratuit" : eur(key === order.delivery.mode ? order.delivery.basePrice : DELIVERY_MODES[key].price)}
                  </option>
                ))}
              </select>
              {mode !== "retrait" ? (
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" className="h-4 w-4 accent-black" checked={offered} onChange={(e) => setOffered(e.target.checked)} />
                    Livraison offerte
                  </label>
                  {!offered ? (
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                      <span>Supplément (+) ou remise (−) en €</span>
                      <input className={`${inputClass} max-w-24`} inputMode="decimal" aria-label="Supplément ou remise sur la livraison" placeholder="0" value={adjustment} onChange={(e) => setAdjustment(e.target.value)} />
                    </label>
                  ) : null}
                </div>
              ) : null}
              {noAddress ? <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">Adresse du client pas encore complète : vous pouvez enregistrer, et la compléter avant la livraison.</p> : null}
            </div>
            <label className="block sm:col-span-2">
              <span className="mb-1.5 block text-sm font-semibold text-slate-900">Observations et délais</span>
              <textarea className={inputClass} rows={2} maxLength={500} aria-label="Observations et délais" placeholder="Ex. : délai 2 mois" value={observations} onChange={(e) => setObservations(e.target.value)} />
            </label>
          </section>
        </div>

        <div className="flex flex-col gap-3 border-t border-slate-200 bg-white px-4 py-4 md:px-5">
          <div data-bilan-modification className="tabular flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-sm">
            <span className="text-slate-500">
              Total avant : <span className="font-medium text-slate-900">{eur(before.total)}</span>
            </span>
            <span className="text-slate-900">
              Nouveau total : <span className="text-lg font-semibold">{eur(after.total)}</span>
              {gap !== 0 ? <span className={`ml-2 text-xs font-medium ${gap < 0 ? "text-rose-700" : "text-emerald-700"}`}>{gap > 0 ? "+" : "−"}{eur(Math.abs(gap))}</span> : null}
            </span>
          </div>
          {paid > after.total + 0.005 ? (
            <p data-trop-percu className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Le client a déjà réglé {eur(paid)} : {eur(Math.round((paid - after.total) * 100) / 100)} de plus que le nouveau total, à lui rendre.
            </p>
          ) : paid > 0 && after.total > paid ? (
            <p className="text-xs text-slate-500">
              Déjà réglé : {eur(paid)} · reste à payer après modification : {eur(Math.round((after.total - paid) * 100) / 100)}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={onClose} disabled={saving} className={buttonSecondary}>
              Annuler
            </button>
            <button type="button" data-enregistrer-bon onClick={save} disabled={saving} className={buttonPrimary}>
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Enregistrer les modifications
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Bouton « Modifier le bon » : ouvre la fenêtre de correction d'un bon déjà créé. */
export default function OrderEdit({ order, articles }: { order: Order; articles: EditArticle[] }) {
  const [open, setOpen] = useState(false);
  if (order.status === "cancelled") return null;
  return (
    <>
      <button type="button" data-ouvrir-modification onClick={() => setOpen(true)} className={buttonSecondary}>
        <Pencil size={16} /> Modifier le bon
      </button>
      {open ? <Editor order={order} articles={articles} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
