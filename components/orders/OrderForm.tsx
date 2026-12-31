"use client";

import { AddressInput, PhoneInput, formatPhone } from "../ContactInputs";
import { emailKey, phoneKey, type KnownCustomer } from "@/lib/customers";
import Link from "next/link";
import { CalendarClock, Check, Gift, Hourglass, Loader2, Minus, PackageOpen, Plus, Search, ShoppingBag, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { createOrder } from "@/app/commandes/actions";
import { toast } from "@/lib/client";
import { eur } from "@/lib/format";
import { modelOf } from "@/lib/orders/models";
import { DELIVERY_MODES, FLOA_TIMES, PAYMENT_METHODS, addDays, articleLabel, dayLabel, hourLabel, orderTotals, parisToday, sortKey, timeLabel } from "@/lib/orders/logic";
import { DEFAULT_EVENT } from "@/lib/orders/events";
import type { Article, DeliveryMode, OrderInput, PaymentMethod, Slot } from "@/lib/orders/types";

/** Livraison ou retrait déjà au planning (pour voir la charge d'une journée avant de choisir). */
export interface AgendaItem {
  date: string;
  slot: Slot;
  time: string;
  name: string;
  mode: DeliveryMode;
  city: string;
}
import { Card, CardHeader, buttonPrimary } from "../ui";
import { ExpoButton, MomentSelect, inputClass, parseMoment } from "./bits";

interface FormLine {
  key: number;
  /** Article existant, ou null pour un article créé à la volée. */
  articleId: string | null;
  name: string;
  reference: string;
  price: string;
  /** Prix habituel de la fiche produit (0 pour un article créé à la volée) : sert à voir qu'on a changé le prix pour cette vente. */
  basePrice: number;
  stock: string;
  quantity: number;
  /** Article de l'inventaire sans prix : le vendeur le saisit ici, il est enregistré sur la fiche. */
  needsPrice?: boolean;
  /** Retrait d'une partie : pièces de cette ligne que le client emporte tout de suite. */
  now?: number;
  /** Promotion sur cet article : `listPrice` est le prix normal (imprimé barré), `price` le prix de la promotion. */
  promo?: boolean;
  listPrice?: string;
  /** Case « à commander au fournisseur » : la ligne ne prend pas dans le stock. */
  toOrder?: boolean;
  /** Modèle d'exposition : la vente n'enlève rien du stock. */
  expo?: boolean;
}

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const num = (s: string) => Number(String(s).replace(",", ".")) || 0;

function Field({ label, className = "", children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1.5 block text-xs font-medium text-slate-700">{label}</span>
      {children}
    </label>
  );
}

export default function OrderForm({ articles, agenda, today, mailReady, testMode, customers = [], initialCustomer, events = [], initialEvent = "" }: { articles: Article[]; agenda: AgendaItem[]; today: string; mailReady: boolean; testMode: boolean; customers?: KnownCustomer[]; initialCustomer?: KnownCustomer; events?: string[]; initialEvent?: string }) {
  // Bon pris sur un événement (salon, foire) : son nom le range dans « Événements ».
  const [onEvent, setOnEvent] = useState(Boolean(initialEvent));
  const [event, setEvent] = useState(initialEvent || events[0] || DEFAULT_EVENT);
  const [sendEmail, setSendEmail] = useState(true);
  // Date d'origine d'une ancienne fiche papier saisie après coup. Vide = le bon est daté d'aujourd'hui.
  const [bonDate, setBonDate] = useState("");
  // Facture générée en même temps que le bon de commande.
  const [withInvoice, setWithInvoice] = useState(false);
  // Réduction accordée mais pas imprimée : le bon montre les prix réduction déduite.
  const [hideDiscount, setHideDiscount] = useState(false);
  const router = useRouter();
  const fromKnown = (known: KnownCustomer) => ({ name: known.name, phone: formatPhone(known.phone), email: known.email, address: known.address, postalCode: known.postalCode, city: known.city, notes: known.notes });
  const [customer, setCustomer] = useState(initialCustomer ? fromKnown(initialCustomer) : { name: "", phone: "", email: "", address: "", postalCode: "", city: "", notes: "" });
  // Client déjà connu, choisi dans les propositions (ou arrivé depuis sa fiche).
  const [picked, setPicked] = useState<KnownCustomer | null>(initialCustomer ?? null);
  const [suggesting, setSuggesting] = useState(false);
  const flat = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  // Propositions pendant la saisie du nom : par nom, téléphone, e-mail ou ville.
  const suggestions = useMemo(() => {
    const words = flat(customer.name.trim()).split(/\s+/).filter(Boolean);
    if (picked || words.join("").length < 2) return [];
    return customers.filter((c) => words.every((word) => flat(`${c.name} ${c.phone} ${c.phone.replace(/\D/g, "")} ${c.email} ${c.city}`).includes(word))).slice(0, 6);
  }, [customers, customer.name, picked]);
  // Sans avoir choisi de proposition : le téléphone ou l'e-mail saisi est celui d'un client déjà connu.
  const recognised = useMemo(() => {
    if (picked) return null;
    const phone = phoneKey(customer.phone), email = emailKey(customer.email);
    if (!phone && !email) return null;
    return customers.find((c) => (phone && phoneKey(c.phone) === phone) || (email && emailKey(c.email) === email)) ?? null;
  }, [customers, customer.phone, customer.email, picked]);
  const pickCustomer = (known: KnownCustomer) => {
    setCustomer(fromKnown(known));
    setPicked(known);
    setSuggesting(false);
  };
  const [observations, setObservations] = useState("");
  const [deposit, setDeposit] = useState("");
  // Comment l'acompte est payé : espèces, carte ou virement (à choisir dès qu'un acompte est saisi).
  const [depositMethod, setDepositMethod] = useState<PaymentMethod>("");
  // Paiement en plusieurs fois avec Floa : activé, nombre de fois, montant financé (vide = tout le reste à payer).
  const [floa, setFloa] = useState(false);
  const [floaTimes, setFloaTimes] = useState(3);
  const [floaAmount, setFloaAmount] = useState("");
  const [lines, setLines] = useState<FormLine[]>([]);
  const [query, setQuery] = useState("");
  const [nextKey, setNextKey] = useState(1);
  const [discountType, setDiscountType] = useState<"percent" | "amount">("percent");
  const [discountValue, setDiscountValue] = useState("");
  const [mode, setMode] = useState<DeliveryMode>("porte");
  // Livraison : un supplément éventuel (distance), puis une promotion au choix (gratuite, remise en € ou en %).
  const [supplementValue, setSupplementValue] = useState("");
  const [deliveryPromo, setDeliveryPromo] = useState<"none" | "free" | "amount" | "percent">("none");
  const [deliveryPromoValue, setDeliveryPromoValue] = useState("");
  const [date, setDate] = useState("");
  const [moment, setMoment] = useState("");
  // Retrait sur place : le client repart avec tout (bon créé déjà « retiré »), avec une partie, ou revient plus tard.
  const [pickupChoice, setPickupChoice] = useState<"tout" | "partie" | "plus_tard">("plus_tard");
  const immediate = mode === "retrait" && pickupChoice === "tout";
  const partial = mode === "retrait" && pickupChoice === "partie";
  // Livraison : un article part tout de suite avec le client (retrait direct), le reste est livré.
  const [takeNow, setTakeNow] = useState(false);
  const [saving, setSaving] = useState(false);

  const byId = useMemo(() => new Map(articles.map((a) => [a.id, a])), [articles]);
  const matches = useMemo(() => {
    // Chaque mot saisi doit se retrouver dans le nom, la catégorie, les dimensions, le coloris ou la référence.
    const words = normalize(query.trim()).split(/\s+/).filter(Boolean);
    const used = new Set(lines.map((l) => l.articleId));
    return articles
      .filter((a) => !used.has(a.id) && words.every((w) => normalize(`${modelOf(a).title} ${a.name} ${a.category} ${a.dimensions} ${a.color} ${a.reference}`).includes(w)))
      .slice(0, 8);
  }, [articles, lines, query]);

  const addExisting = (article: Article) => {
    setLines((list) => [
      ...list,
      { key: nextKey, articleId: article.id, name: articleLabel(article), reference: article.reference, price: article.price > 0 ? String(article.price) : "", basePrice: article.price, stock: "", quantity: 1, needsPrice: article.price === 0 },
    ]);
    setNextKey((k) => k + 1);
    setQuery("");
  };
  const addNew = () => {
    setLines((list) => [...list, { key: nextKey, articleId: null, name: query.trim(), reference: "", price: "", basePrice: 0, stock: "0", quantity: 1 }]);
    setNextKey((k) => k + 1);
    setQuery("");
  };
  const update = (key: number, patch: Partial<FormLine>) =>
    setLines((list) => list.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const offered = mode !== "retrait" && deliveryPromo === "free";
  const deliveryBase = DELIVERY_MODES[mode].price;
  const supplement = mode === "retrait" ? 0 : Math.max(0, num(supplementValue));
  // La remise ne peut pas dépasser le prix de la livraison (supplément compris).
  const deliveryCut =
    mode === "retrait" || offered || deliveryPromo === "none"
      ? 0
      : Math.min(deliveryBase + supplement, Math.round((deliveryPromo === "percent" ? ((deliveryBase + supplement) * Math.min(100, Math.max(0, num(deliveryPromoValue)))) / 100 : Math.max(0, num(deliveryPromoValue))) * 100) / 100);
  const adjustment = Math.round((supplement - deliveryCut) * 100) / 100;
  const totals = orderTotals({
    lines: lines.map((l) => ({ id: "", articleId: "", name: "", reference: "", reserved: true, unitPrice: num(l.price), quantity: l.quantity })),
    discount: { type: discountType, value: num(discountValue) },
    delivery: { mode, basePrice: DELIVERY_MODES[mode].price, adjustment, offered },
  });

  /** Disponibilité d'une ligne au moment de la saisie. */
  const availability = (line: FormLine) => {
    const available = line.articleId ? (byId.get(line.articleId)?.stock ?? 0) : Math.floor(num(line.stock));
    return { available, enough: Boolean(line.expo) || available >= line.quantity };
  };
  const waiting = lines.filter((l) => !availability(l).enough || l.toOrder).length;
  /** Coche ou décoche la promotion d'une ligne : le prix barré part du prix habituel du produit. */
  const togglePromo = (line: FormLine) =>
    update(line.key, line.promo ? { promo: false, listPrice: "" } : { promo: true, listPrice: line.basePrice > 0 ? String(line.basePrice) : line.price });
  const dayAgenda = useMemo(() => agenda.filter((a) => a.date === date).sort((a, b) => sortKey(a).localeCompare(sortKey(b))), [agenda, date]);

  // Ce qui reste après l'acompte, et la part que Floa finance (tout le reste si le montant est laissé vide).
  const afterDeposit = Math.max(0, Math.round((totals.total - Math.min(num(deposit), totals.total)) * 100) / 100);
  const floaValue = floaAmount.trim() === "" ? afterDeposit : Math.min(num(floaAmount), afterDeposit);

  // Une partie part tout de suite (retrait d'une partie, ou retrait direct sur une livraison) : pièces emportées
  // maintenant, sur le total des pièces du bon. Le retrait direct n'a de sens qu'à partir de 2 pièces.
  const piecesTotal = lines.reduce((sum, l) => sum + l.quantity, 0);
  const direct = mode !== "retrait" && takeNow && piecesTotal >= 2;
  const picking = partial || direct;
  const nowOf = (l: FormLine) => (l.toOrder ? 0 : Math.min(l.quantity, l.now ?? 0));
  const takenNow = picking ? lines.reduce((sum, l) => sum + nowOf(l), 0) : 0;

  const submit = async (submitted: React.FormEvent) => {
    submitted.preventDefault();
    if (onEvent && !event.trim()) return toast("Indiquez le nom de l'événement.", "error");
    if (lines.length === 0) return toast("Ajoutez au moins un article.", "error");
    const unpriced = lines.find((l) => num(l.price) <= 0);
    if (unpriced) return toast(`Indiquez le prix de « ${unpriced.name || "l'article"} ».`, "error");
    if (bonDate && bonDate > parisToday()) return toast("La date du bon ne peut pas être dans le futur.", "error");
    const badPromo = lines.find((l) => l.promo && !(num(l.listPrice ?? "") > num(l.price)));
    if (badPromo) return toast(`Promotion sur « ${badPromo.name || "l'article"} » : le prix barré doit être plus haut que le prix de la promotion.`, "error");
    if (num(deposit) > 0 && !depositMethod) return toast("Indiquez comment l'acompte est payé : espèces, carte bancaire ou virement.", "error");
    if (direct && takenNow >= piecesTotal) return toast("Le client emporte toute sa commande : choisissez « Retrait sur place » dans la livraison, plutôt qu'une livraison.", "error");
    const input: OrderInput = {
      shop: "toulouse",
      observations,
      paid: Math.min(num(deposit), totals.total),
      paidMethod: num(deposit) > 0 ? depositMethod : "",
      floa: floa && floaValue > 0 ? { times: floaTimes, amount: floaValue } : null,
      customer,
      lines: lines.map((l) => {
        // Promotion : la fiche du produit garde le prix normal, le bon porte le prix de la promotion et le prix barré.
        const promo = l.promo ? { listPrice: num(l.listPrice ?? ""), unitPrice: num(l.price) } : null;
        const more = { ...(promo ?? {}), ...(l.toOrder ? { toOrder: true } : {}), ...(l.expo ? { expo: true } : {}) };
        return l.articleId
          ? { articleId: l.articleId, quantity: l.quantity, ...(l.needsPrice ? { price: promo ? promo.listPrice : num(l.price) } : num(l.price) !== l.basePrice ? { unitPrice: num(l.price) } : {}), ...more }
          : { newArticle: { name: l.name, reference: l.reference, price: promo ? promo.listPrice : num(l.price), stock: Math.floor(num(l.stock)) }, quantity: l.quantity, ...more };
      }),
      discount: { type: discountType, value: num(discountValue) },
      delivery: { mode, adjustment, offered },
      sendEmail: mailReady && sendEmail && Boolean(customer.email.trim()),
      invoice: withInvoice,
      bonDate: bonDate || undefined,
      event: onEvent ? event.trim() : undefined,
      hideDiscount: hideDiscount && num(discountValue) > 0,
      scheduledDate: immediate ? null : date || null,
      slot: immediate ? "" : parseMoment(moment).slot,
      time: immediate ? "" : parseMoment(moment).time,
      immediatePickup: immediate,
      pickedNow: picking ? lines.map((l, index) => ({ index, quantity: nowOf(l) })).filter((entry) => entry.quantity > 0) : undefined,
    };
    setSaving(true);
    const result = await createOrder(input);
    setSaving(false);
    if (!result.ok) return toast(result.error, "error");
    toast(
      `${withInvoice ? "Bon de commande et facture créés" : "Bon de commande créé"}${
        immediate ? " · retrait immédiat noté" : partial && takenNow > 0 ? ` · ${takenNow} pièce${takenNow > 1 ? "s" : ""} déjà retirée${takenNow > 1 ? "s" : ""}` : direct && takenNow > 0 ? ` · ${takenNow} pièce${takenNow > 1 ? "s" : ""} emportée${takenNow > 1 ? "s" : ""} tout de suite, le reste à livrer` : ""
      }`,
    );
    // « nouveau » : la page du bon rappelle alors de le faire signer au client.
    router.push(`/commandes/${result.data}?nouveau=1`);
  };

  const text = (key: keyof typeof customer, placeholder = "") => ({
    className: inputClass,
    placeholder,
    value: customer[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setCustomer((c) => ({ ...c, [key]: e.target.value })),
  });

  return (
    <form onSubmit={submit} className="grid grid-cols-1 gap-4 xl:grid-cols-3">
      <div className="flex flex-col gap-4 xl:col-span-2">
        <Card className="p-4 md:p-5">
          <label className="flex cursor-pointer items-center gap-3">
            <input type="checkbox" data-bon-evenement className="h-5 w-5 shrink-0 accent-black" checked={onEvent} onChange={(e) => setOnEvent(e.target.checked)} />
            <span className="text-sm">
              <span className="block font-medium text-slate-900">Bon pris sur un événement</span>
              <span className="block text-xs text-slate-500">Salon, foire, expo : le bon est rangé dans « Événements ».</span>
            </span>
          </label>
          {onEvent ? (
            <div className="mt-3">
              <input aria-label="Nom de l'événement" className={inputClass} list="evenements-connus" maxLength={60} placeholder="Nom de l'événement" value={event} onChange={(e) => setEvent(e.target.value)} />
              <datalist id="evenements-connus">
                {events.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>
          ) : null}
        </Card>

        <Card>
          <CardHeader title="Client" />
          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-6 md:p-5">
            <div className="sm:col-span-6">
              <label className="block">
                <span className="mb-1.5 block text-xs font-medium text-slate-700">Nom et prénom{customers.length ? " · tapez quelques lettres pour retrouver un client" : ""}</span>
                <input
                  {...text("name")}
                  required
                  autoComplete="off"
                  onChange={(e) => {
                    setCustomer((c) => ({ ...c, name: e.target.value }));
                    setPicked(null);
                    setSuggesting(true);
                  }}
                  onFocus={() => setSuggesting(true)}
                  onBlur={() => setTimeout(() => setSuggesting(false), 180)}
                />
              </label>
              {suggesting && suggestions.length > 0 ? (
                <ul className="mt-1 divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg" aria-label="Clients déjà connus">
                  {suggestions.map((known) => (
                    <li key={known.key}>
                      <button type="button" onMouseDown={(e) => { e.preventDefault(); pickCustomer(known); }} className="flex w-full flex-wrap items-baseline gap-x-3 gap-y-0.5 px-3 py-2 text-left text-sm hover:bg-slate-50">
                        <span className="font-medium text-slate-900">{known.name}</span>
                        <span className="tabular text-xs text-slate-500">{[known.phone, known.city].filter(Boolean).join(" · ")}</span>
                        <span className="ml-auto text-xs text-slate-500">
                          {known.orders} commande{known.orders > 1 ? "s" : ""} · dernière le {known.lastDate.split("-").reverse().join("/")}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              {picked ? (
                <p className="mt-2 flex flex-wrap items-center gap-x-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
                  Client déjà connu : {picked.orders} commande{picked.orders > 1 ? "s" : ""}, la dernière le {picked.lastDate.split("-").reverse().join("/")}. Ses coordonnées sont reprises, vérifiez-les.
                  <Link href={`/clients/${picked.key}`} target="_blank" className="font-medium underline underline-offset-2">
                    Voir sa fiche
                  </Link>
                </p>
              ) : recognised ? (
                <p className="mt-2 flex flex-wrap items-center gap-x-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  Ce {phoneKey(customer.phone) && phoneKey(recognised.phone) === phoneKey(customer.phone) ? "téléphone" : "e-mail"} est celui de {recognised.name} ({recognised.orders} commande{recognised.orders > 1 ? "s" : ""}).
                  <button type="button" onClick={() => pickCustomer(recognised)} className="font-medium underline underline-offset-2">
                    Reprendre ses coordonnées
                  </button>
                </p>
              ) : null}
            </div>
            <Field label="Téléphone" className="sm:col-span-3">
              <PhoneInput className={inputClass} value={customer.phone} onChange={(phone) => setCustomer((c) => ({ ...c, phone }))} />
            </Field>
            <Field label="E-mail (facultatif)" className="sm:col-span-3">
              <input {...text("email")} type="email" inputMode="email" />
              {customer.email.trim() ? (
                <label className="mt-2 flex cursor-pointer items-start gap-2 text-xs text-slate-600">
                  <input type="checkbox" className="mt-0.5 h-4 w-4 accent-black" checked={mailReady && sendEmail} disabled={!mailReady} onChange={(e) => setSendEmail(e.target.checked)} />
                  {mailReady ? "Envoyer le bon de commande (et la date de livraison si elle est fixée) à cette adresse dès la création" : testMode ? "Mode test : aucun e-mail ne part à la création" : "Envoi par e-mail non configuré (variables SMTP) : le bon ne sera pas envoyé"}
                </label>
              ) : null}
            </Field>
            <Field label={mode === "retrait" ? "Adresse (facultatif)" : "Adresse de livraison (facultatif)"} className="sm:col-span-6">
              <AddressInput className={inputClass} value={customer.address} onChange={(address) => setCustomer((c) => ({ ...c, address }))} onPick={(picked) => setCustomer((c) => ({ ...c, ...picked }))} />
            </Field>
            <Field label="Code postal" className="sm:col-span-2">
              <input {...text("postalCode")} inputMode="numeric" maxLength={5} pattern="\d{5}" title="5 chiffres" onChange={(e) => setCustomer((c) => ({ ...c, postalCode: e.target.value.replace(/\D/g, "").slice(0, 5) }))} />
            </Field>
            <Field label="Ville" className="sm:col-span-4">
              <input {...text("city")} />
            </Field>
            <Field label="Précisions pour la livraison (étage, code, ascenseur…)" className="sm:col-span-6">
              <textarea {...text("notes")} rows={2} />
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Articles" hint="Sélectionnez un produit du stock ou créez-en un nouveau" />
          <div className="p-4 md:p-5">
            <div className="relative">
              <Search size={16} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                placeholder="Rechercher un article ou saisir un nouveau nom…"
                aria-label="Rechercher ou créer un article"
                className={`${inputClass} pl-9`}
              />
              {query.trim() || (lines.length === 0 && articles.length > 0) ? (
                <ul className="mt-2 divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200">
                  {matches.map((article) => (
                    <li key={article.id}>
                      <button type="button" onClick={() => addExisting(article)} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm hover:bg-slate-50">
                        <span className="min-w-0">
                          <span data-titre className="block truncate font-medium text-slate-900">{modelOf(article).title}</span>
                          <span className="tabular block truncate text-xs text-slate-500">
                            {[modelOf(article).detail, article.color].filter(Boolean).join(" · ") || article.reference}
                            {" · "}
                            {article.stock > 0 ? `${article.stock} en stock` : "Hors stock · à commander"}
                          </span>
                        </span>
                        <span className="tabular shrink-0 font-semibold text-slate-900">{article.price > 0 ? eur(article.price) : <span className="text-xs font-medium text-amber-700">Prix à saisir</span>}</span>
                      </button>
                    </li>
                  ))}
                  {query.trim() ? (
                    <li>
                      <button type="button" onClick={addNew} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm font-medium text-slate-900 hover:bg-slate-50">
                        <Plus size={16} /> Créer l&apos;article « {query.trim()} »
                      </button>
                    </li>
                  ) : null}
                </ul>
              ) : null}
            </div>

            {lines.length === 0 ? (
              <p className="mt-4 rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">Aucun article pour l&apos;instant.</p>
            ) : (
              <ul className="mt-4 flex flex-col gap-3">
                {lines.map((line) => {
                  const { available, enough } = availability(line);
                  return (
                    <li key={line.key} className="rounded-lg border border-slate-200 p-3">
                      {line.articleId ? (
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium text-slate-900">{line.name}</div>
                            {line.reference ? <div className="tabular truncate text-xs text-slate-500">{line.reference}</div> : null}
                            {line.needsPrice ? (
                              <label className="mt-2 flex items-center gap-2 text-xs font-medium text-amber-800">
                                {line.promo ? "Prix de la promotion (€)" : "Prix TTC (€) à définir"}
                                <input className={`${inputClass} w-28`} inputMode="decimal" aria-label={`Prix de ${line.name}`} value={line.price} onChange={(e) => update(line.key, { price: e.target.value })} required />
                              </label>
                            ) : (
                              <div data-prix-unite className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                                <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                                  <span className="shrink-0 whitespace-nowrap">{line.promo ? "Prix de la promotion (€)" : "Prix à l'unité (€)"}</span>
                                  <input
                                    className={`${inputClass} max-w-28 ${num(line.price) !== line.basePrice ? "border-amber-400 bg-amber-50" : ""}`}
                                    inputMode="decimal"
                                    aria-label={`Prix à l'unité de ${line.name}`}
                                    value={line.price}
                                    onFocus={(e) => e.target.select()}
                                    onChange={(e) => update(line.key, { price: e.target.value })}
                                    required
                                  />
                                </label>
                                {num(line.price) !== line.basePrice && !line.promo ? (
                                  <span data-prix-modifie className="tabular flex flex-wrap items-center gap-x-2 text-xs text-amber-800">
                                    Prix habituel {eur(line.basePrice)}
                                    {num(line.price) > 0 ? ` (${num(line.price) < line.basePrice ? "−" : "+"}${eur(Math.abs(num(line.price) - line.basePrice))})` : ""}
                                    <button type="button" onClick={() => update(line.key, { price: String(line.basePrice) })} className="font-medium underline hover:text-amber-950">
                                      Remettre
                                    </button>
                                  </span>
                                ) : null}
                              </div>
                            )}
                          </div>
                          <div className="tabular shrink-0 text-sm font-semibold text-slate-900">{eur(num(line.price) * line.quantity)}</div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
                          <Field label="Nouvel article" className="col-span-2 sm:col-span-3">
                            <input className={inputClass} value={line.name} onChange={(e) => update(line.key, { name: e.target.value })} required />
                          </Field>
                          <Field label="Référence" className="col-span-2 sm:col-span-1">
                            <input className={inputClass} value={line.reference} onChange={(e) => update(line.key, { reference: e.target.value })} />
                          </Field>
                          <Field label={line.promo ? "Prix promo (€)" : "Prix TTC (€)"}>
                            <input className={inputClass} inputMode="decimal" value={line.price} onChange={(e) => update(line.key, { price: e.target.value })} required />
                          </Field>
                          <Field label="Stock actuel">
                            <input className={inputClass} inputMode="numeric" value={line.stock} onChange={(e) => update(line.key, { stock: e.target.value })} />
                          </Field>
                        </div>
                      )}
                      <div data-options-ligne className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
                        <label className="flex min-h-9 cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                          <input type="checkbox" data-case-promo className="h-4 w-4 accent-black" checked={Boolean(line.promo)} onChange={() => togglePromo(line)} />
                          En promotion
                        </label>
                        <ExpoButton on={Boolean(line.expo)} name={line.name || "Article"} onChange={(expo) => update(line.key, { expo, ...(expo ? { toOrder: false } : {}) })} />
                        {enough && !line.expo ? (
                          <label className="flex min-h-9 cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                            <input type="checkbox" data-case-commander className="h-4 w-4 accent-black" checked={Boolean(line.toOrder)} onChange={(e) => update(line.key, { toOrder: e.target.checked })} />
                            À commander au fournisseur
                          </label>
                        ) : null}
                      </div>
                      {line.promo ? (
                        <div data-promo-ligne className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2">
                          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                            <span className="shrink-0 whitespace-nowrap">Prix normal, barré sur le bon (€)</span>
                            <input className={`${inputClass} max-w-28`} inputMode="decimal" aria-label={`Prix normal de ${line.name || "l'article"}`} value={line.listPrice ?? ""} onFocus={(e) => e.target.select()} onChange={(e) => update(line.key, { listPrice: e.target.value })} />
                          </label>
                          {num(line.listPrice ?? "") > num(line.price) && num(line.price) > 0 ? (
                            <span data-apercu-promo className="tabular text-sm text-slate-900">
                              <span className="text-slate-500 line-through">{eur(num(line.listPrice ?? ""))}</span> <span className="font-semibold text-rose-700">{eur(num(line.price))}</span>
                              <span className="ml-2 text-xs text-rose-700">− {eur(num(line.listPrice ?? "") - num(line.price))}</span>
                            </span>
                          ) : (
                            <span className="text-xs text-rose-700">Écrivez le prix de la promotion dans la case du prix : il doit être plus bas que le prix normal.</span>
                          )}
                        </div>
                      ) : null}
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-1">
                          <span className="mr-1 text-xs font-medium text-slate-600">Quantité</span>
                          <button type="button" aria-label="Diminuer la quantité" onClick={() => update(line.key, { quantity: Math.max(1, line.quantity - 1) })} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
                            <Minus size={16} />
                          </button>
                          <input
                            data-quantite
                            aria-label={`Quantité de ${line.name || "l'article"}`}
                            inputMode="numeric"
                            value={line.quantity}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => update(line.key, { quantity: Math.min(999, Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1)) })}
                            className="tabular h-9 w-14 rounded-lg border border-slate-200 text-center text-sm font-semibold text-slate-900 focus:border-black focus:outline-none"
                          />
                          {line.quantity > 1 && num(line.price) > 0 ? (
                            <span data-detail-quantite className="tabular ml-2 text-xs text-slate-500">
                              {line.quantity} × {eur(num(line.price))} = <span className="font-semibold text-slate-900">{eur(num(line.price) * line.quantity)}</span>
                            </span>
                          ) : null}
                          <button type="button" aria-label="Augmenter la quantité" onClick={() => update(line.key, { quantity: line.quantity + 1 })} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
                            <Plus size={16} />
                          </button>
                        </div>
                        {line.expo ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-xs font-medium text-violet-800">
                            <Check size={12} strokeWidth={2.5} /> Stock pas touché ({available})
                          </span>
                        ) : enough && line.toOrder ? (
                          <span data-a-commander className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                            <Hourglass size={12} /> À commander ({available} en stock, pas touché)
                          </span>
                        ) : enough ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                            <Check size={12} strokeWidth={2.5} /> En stock ({available})
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                            <Hourglass size={12} /> En attente ({available} dispo)
                          </span>
                        )}
                        <button type="button" aria-label="Retirer l'article" onClick={() => setLines((list) => list.filter((l) => l.key !== line.key))} className="grid h-9 w-9 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="mt-4 grid grid-cols-2 gap-3 sm:max-w-sm">
              <Field label="Réduction">
                <select className={inputClass} value={discountType} onChange={(e) => setDiscountType(e.target.value as "percent" | "amount")}>
                  <option value="percent">En pourcentage (%)</option>
                  <option value="amount">En montant (€)</option>
                </select>
              </Field>
              <Field label={discountType === "percent" ? "Pourcentage" : "Montant (€)"}>
                <input className={inputClass} inputMode="decimal" placeholder="0" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} />
              </Field>
            </div>
            {num(discountValue) > 0 ? (
              <label className="mt-3 flex cursor-pointer items-start gap-2 text-xs text-slate-600">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-black" checked={hideDiscount} onChange={(e) => setHideDiscount(e.target.checked)} />
                Ne pas afficher la réduction sur le bon de commande : les prix des articles y seront montrés réduction déduite, le total reste le même
              </label>
            ) : null}
          </div>
        </Card>

        <Card>
          <CardHeader title="Livraison" hint="Ajoutée comme une ligne du bon de commande" />
          <div className="p-4 md:p-5">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(Object.keys(DELIVERY_MODES) as DeliveryMode[]).map((key) => {
                const option = DELIVERY_MODES[key];
                const active = mode === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setMode(key)}
                    className={`flex items-center justify-between gap-3 rounded-lg border px-3.5 py-3 text-left transition ${
                      active ? "border-black bg-black text-white" : "border-slate-200 bg-white text-slate-900 hover:border-slate-400"
                    }`}
                  >
                    <span>
                      <span className="block text-sm font-medium">{option.label}</span>
                      <span className={`text-xs ${active ? "text-neutral-300" : "text-slate-500"}`}>{option.hint}</span>
                    </span>
                    <span className="tabular shrink-0 text-sm font-semibold">{option.price ? eur(option.price) : "Gratuit"}</span>
                  </button>
                );
              })}
            </div>

            {mode !== "retrait" ? (
              <div className="mt-4 border-t border-slate-100 pt-4">
                <p className="mb-2 flex items-center gap-1.5 text-sm font-medium text-slate-900">
                  <Gift size={15} /> Promotion sur la livraison
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Promotion sur la livraison">
                  {(
                    [
                      ["none", "Aucune"],
                      ["free", "Livraison gratuite"],
                      ["amount", "Remise en €"],
                      ["percent", "Remise en %"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={deliveryPromo === key}
                      onClick={() => setDeliveryPromo(key)}
                      className={`rounded-lg border px-3 py-2.5 text-sm font-medium transition ${
                        deliveryPromo === key ? (key === "none" ? "border-black bg-black text-white" : "border-emerald-600 bg-emerald-50 text-emerald-800") : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-md">
                  {deliveryPromo === "amount" || deliveryPromo === "percent" ? (
                    <Field label={deliveryPromo === "percent" ? "Remise (%)" : "Remise (€)"}>
                      <input className={inputClass} inputMode="decimal" placeholder="0" aria-label="Remise sur la livraison" value={deliveryPromoValue} onChange={(e) => setDeliveryPromoValue(e.target.value)} />
                    </Field>
                  ) : null}
                  {offered ? null : (
                    <Field label="Supplément distance (€)">
                      <input className={inputClass} inputMode="decimal" placeholder="0" aria-label="Supplément de livraison" value={supplementValue} onChange={(e) => setSupplementValue(e.target.value)} />
                    </Field>
                  )}
                </div>
                <p className="tabular mt-3 text-sm text-slate-600" data-livraison>
                  Livraison facturée :{" "}
                  {offered || totals.delivery !== deliveryBase ? <span className="mr-1.5 text-slate-400 line-through">{eur(deliveryBase)}</span> : null}
                  <span className="font-semibold text-slate-900">{offered ? "Offerte" : eur(totals.delivery)}</span>
                  {deliveryCut > 0 ? <span className="ml-1.5 text-emerald-700">(remise de {eur(deliveryCut)})</span> : null}
                  {!offered && supplement > 0 ? <span className="ml-1.5 text-slate-500">(dont supplément {eur(supplement)})</span> : null}
                </p>
              </div>
            ) : null}
          </div>
        </Card>

        <Card>
          <CardHeader
            title={mode === "retrait" ? "Programmer le retrait" : "Programmer la livraison"}
            hint={mode === "retrait" ? "Le client repart avec toute sa commande, avec une partie, ou revient la chercher plus tard." : "Facultatif : vous pouvez aussi le faire plus tard depuis l'espace livraison. La date n'est pas imprimée sur le bon."}
          />
          <div className="p-4 md:p-5">
            {mode === "retrait" ? (
              <div data-choix-retrait className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(
                  [
                    ["tout", "immediat", "Retrait immédiat", "Il repart avec toute sa commande", ShoppingBag],
                    ["partie", "partie", "Une partie maintenant", "Le reste plus tard", PackageOpen],
                    ["plus_tard", "plus-tard", "Retrait plus tard", "Il revient la chercher", CalendarClock],
                  ] as const
                ).map(([value, slug, label, hint, Icon]) => {
                  const active = pickupChoice === value;
                  return (
                    <button
                      key={label}
                      type="button"
                      data-retrait={slug}
                      aria-pressed={active}
                      onClick={() => setPickupChoice(value)}
                      className={`flex items-center gap-3 rounded-lg border px-3.5 py-3 text-left transition ${active ? "border-black bg-black text-white" : "border-slate-200 bg-white text-slate-900 hover:border-slate-400"}`}
                    >
                      <Icon size={18} className="shrink-0" />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{label}</span>
                        <span className={`block text-xs ${active ? "text-neutral-300" : "text-slate-500"}`}>{hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
            {immediate ? (
              <p data-retrait-immediat-note className="flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
                <Check size={16} className="mt-0.5 shrink-0" strokeWidth={2.5} />
                <span>Le bon sera créé déjà marqué « Retirée », à la date d&apos;aujourd&apos;hui : rien à programmer ni à préparer.</span>
              </p>
            ) : (
              <>
            {mode !== "retrait" && piecesTotal >= 2 ? (
              <button
                type="button"
                role="switch"
                data-retrait-direct
                aria-checked={direct}
                onClick={() => setTakeNow((on) => !on)}
                className={`mb-4 flex w-full items-center gap-3 rounded-lg border px-3.5 py-3 text-left transition ${direct ? "border-black bg-black text-white" : "border-slate-200 bg-white text-slate-900 hover:border-slate-400"}`}
              >
                <ShoppingBag size={18} className="shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">Un article part tout de suite avec le client ?</span>
                  <span className={`block text-xs ${direct ? "text-neutral-300" : "text-slate-500"}`}>Retrait direct : il l&apos;emporte maintenant, le reste lui est livré</span>
                </span>
                <span aria-hidden className={`relative h-6 w-10 shrink-0 rounded-full transition ${direct ? "bg-emerald-500" : "bg-slate-300"}`}>
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${direct ? "left-[18px]" : "left-0.5"}`} />
                </span>
              </button>
            ) : null}
            {picking ? (
              <div data-retrait-partie={direct ? "livraison" : "retrait"} className="mb-4 rounded-lg border border-slate-200">
                <p className="flex items-center gap-2 border-b border-slate-100 px-3 py-2.5 text-sm font-semibold text-slate-900">
                  <PackageOpen size={16} className="shrink-0" /> Qu&apos;est-ce que le client emporte maintenant ?
                </p>
                {lines.length === 0 ? (
                  <p className="px-3 py-4 text-sm text-slate-500">Ajoutez d&apos;abord les articles du bon, plus haut.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {lines.map((line) => {
                      const take = nowOf(line);
                      return (
                        <li key={line.key} data-retrait-ligne className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5 ${take > 0 ? "bg-emerald-50/60" : ""}`}>
                          <div className="min-w-0 flex-1 basis-40">
                            <div className="break-words text-sm font-medium text-slate-900">{line.name || "Article"}</div>
                            <div className="text-xs text-slate-500">
                              {line.quantity} pièce{line.quantity > 1 ? "s" : ""} sur le bon
                            </div>
                          </div>
                          {line.toOrder ? (
                            // À commander chez le fournisseur : l'article n'est pas là, il ne peut pas partir maintenant.
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                              <Hourglass size={12} /> À commander
                            </span>
                          ) : line.quantity === 1 ? (
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={take === 1}
                              aria-label={`${line.name} : emporté maintenant`}
                              onClick={() => update(line.key, { now: take === 1 ? 0 : 1 })}
                              className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition ${take === 1 ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"}`}
                            >
                              <span className={`grid h-4 w-4 place-items-center rounded border ${take === 1 ? "border-white bg-white text-emerald-700" : "border-slate-400"}`}>{take === 1 ? <Check size={12} strokeWidth={3} /> : null}</span>
                              Emporté
                            </button>
                          ) : (
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button type="button" aria-label={`Moins de ${line.name}`} disabled={take === 0} onClick={() => update(line.key, { now: take - 1 })} className="grid h-10 w-10 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40">
                                <Minus size={16} />
                              </button>
                              <span className="tabular w-14 text-center text-sm font-semibold text-slate-900">
                                {take} <span className="font-normal text-slate-400">/ {line.quantity}</span>
                              </span>
                              <button type="button" aria-label={`Plus de ${line.name}`} disabled={take >= line.quantity} onClick={() => update(line.key, { now: take + 1 })} className="grid h-10 w-10 place-items-center rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40">
                                <Plus size={16} />
                              </button>
                              <button type="button" onClick={() => update(line.key, { now: line.quantity })} className="ml-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-700 underline underline-offset-2">
                                Tout
                              </button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                <p data-retrait-partie-bilan className={`border-t border-slate-100 px-3 py-2 text-xs ${direct && takenNow >= piecesTotal ? "font-medium text-rose-700" : "text-slate-600"}`}>
                  {direct
                    ? takenNow === 0
                      ? "Cochez ce que le client emporte maintenant : le reste lui sera livré."
                      : takenNow >= piecesTotal
                        ? "Le client emporte tout : choisissez plutôt « Retrait sur place » dans la livraison, plus haut."
                        : `${takenNow} pièce${takenNow > 1 ? "s" : ""} sur ${piecesTotal} ${takenNow > 1 ? "partent" : "part"} avec le client · reste ${piecesTotal - takenNow} à livrer. Programmez la livraison du reste ci-dessous.`
                    : takenNow === 0
                      ? "Cochez ce qui part aujourd'hui : le reste sera à retirer plus tard."
                      : takenNow >= piecesTotal
                        ? "Tout part aujourd'hui : le bon sera créé déjà marqué « Retirée »."
                        : `${takenNow} pièce${takenNow > 1 ? "s" : ""} sur ${piecesTotal} ${takenNow > 1 ? "partent" : "part"} aujourd'hui · reste ${piecesTotal - takenNow} à retirer plus tard. Vous pouvez programmer la date du reste ci-dessous.`}
                </p>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {[
                ["Aujourd'hui", today],
                ["Demain", addDays(today, 1)],
                ["Dans 1 semaine", addDays(today, 7)],
                ["Dans 2 semaines", addDays(today, 14)],
              ].map(([label, value]) => (
                <button
                  key={label}
                  type="button"
                  aria-pressed={date === value}
                  onClick={() => setDate(value)}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${date === value ? "bg-black text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}
                >
                  {label}
                </button>
              ))}
              {date ? (
                <button type="button" onClick={() => { setDate(""); setMoment(""); }} className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100">
                  <X size={13} /> Ne pas programmer
                </button>
              ) : null}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-sm">
              <Field label="Date">
                <input type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field label="Heure">
                <MomentSelect value={moment} onChange={setMoment} disabled={!date} />
              </Field>
            </div>

            {date ? (
              <div className="mt-4 rounded-lg border border-slate-200">
                <div className="flex items-center gap-2 border-b border-slate-100 px-3 py-2 text-xs font-medium text-slate-700">
                  <CalendarClock size={14} /> {dayLabel(date, today)} · {dayAgenda.length === 0 ? "rien de prévu" : `${dayAgenda.length} déjà prévu${dayAgenda.length > 1 ? "s" : ""}`}
                </div>
                {dayAgenda.length > 0 ? (
                  <ul className="divide-y divide-slate-100 text-sm">
                    {dayAgenda.map((item, index) => {
                      const clash = Boolean(item.time) && item.time === parseMoment(moment).time;
                      return (
                        <li key={index} className={`flex items-center gap-3 px-3 py-2 ${clash ? "bg-amber-50" : ""}`}>
                          <span className="tabular w-20 shrink-0 text-xs font-semibold text-slate-900">{timeLabel(item)}</span>
                          <span className="min-w-0 flex-1 truncate text-slate-700">
                            {item.name} · {DELIVERY_MODES[item.mode].short}
                            {item.city ? ` · ${item.city}` : ""}
                          </span>
                          {clash ? <span className="shrink-0 text-xs font-medium text-amber-800">même heure</span> : null}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
                <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500">
                  {parseMoment(moment).time ? `Cette commande sera placée à ${hourLabel(parseMoment(moment).time)}.` : "Choisissez une heure pour la placer dans le planning de la semaine."}
                  {waiting > 0 ? " Un article est en attente de stock : vérifiez qu'il sera arrivé à cette date." : ""}
                </p>
              </div>
            ) : (
              <p className="mt-3 text-xs text-slate-500">Sans date, la commande apparaîtra dans « À programmer » de l&apos;espace livraison.</p>
            )}
              </>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Observations et paiement" hint="Repris sur le bon de commande" />
          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-6 md:p-5">
            <Field label="Observations et délais" className="sm:col-span-4">
              <textarea className={inputClass} rows={2} placeholder="Ex. : délai 2 mois" value={observations} onChange={(e) => setObservations(e.target.value)} />
            </Field>
            <Field label="Acompte versé (€)" className="sm:col-span-2">
              <input className={inputClass} inputMode="decimal" placeholder="0" value={deposit} onChange={(e) => setDeposit(e.target.value)} />
              <button type="button" onClick={() => setDeposit(String(totals.total))} className="mt-0.5 inline-flex min-h-9 items-center text-xs font-medium text-slate-600 underline hover:text-slate-900">
                Payé en totalité
              </button>
            </Field>
            {num(deposit) > 0 ? (
              <div data-moyen-acompte className="sm:col-span-6">
                <span className="mb-1.5 block text-xs font-medium text-slate-700">Acompte payé en</span>
                <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Moyen de paiement de l'acompte">
                  {(Object.entries(PAYMENT_METHODS) as [PaymentMethod, string][]).map(([key, text]) => (
                    <button key={key} type="button" role="radio" aria-checked={depositMethod === key} data-moyen={key} onClick={() => setDepositMethod(key)} className={`min-h-11 flex-1 whitespace-nowrap rounded-lg border px-3 py-2 text-sm font-semibold transition ${depositMethod === key ? "border-black bg-black text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"}`}>
                      {text}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-xs text-slate-500">Pour un paiement en plusieurs fois, cochez Floa juste en dessous.</p>
              </div>
            ) : null}
            <div className="sm:col-span-6">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-900">
                <input type="checkbox" className="h-4 w-4 accent-black" checked={floa} onChange={(e) => setFloa(e.target.checked)} />
                Paiement en plusieurs fois avec Floa
              </label>
              {floa ? (
                <div className="mt-3 grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-slate-50 p-3 sm:grid-cols-6">
                  <div className="sm:col-span-3">
                    <span className="mb-1.5 block text-xs font-medium text-slate-700">Nombre de fois</span>
                    <div className="flex gap-2" role="radiogroup" aria-label="Nombre de fois Floa">
                      {FLOA_TIMES.map((times) => (
                        <button key={times} type="button" role="radio" aria-checked={floaTimes === times} onClick={() => setFloaTimes(times)} className={`flex-1 rounded-lg border px-3 py-2 text-sm font-semibold transition ${floaTimes === times ? "border-black bg-black text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"}`}>
                          {times} fois
                        </button>
                      ))}
                    </div>
                  </div>
                  <Field label="Montant financé par Floa (€)" className="sm:col-span-3">
                    <input className={inputClass} inputMode="decimal" placeholder={`Tout le reste : ${eur(afterDeposit)}`} value={floaAmount} onChange={(e) => setFloaAmount(e.target.value)} />
                  </Field>
                  <p className="text-xs text-slate-600 sm:col-span-6">
                    {floaValue > 0 ? `Le client règle ${eur(floaValue)} avec Floa en ${floaTimes} fois, soit environ ${eur(floaValue / floaTimes)} par échéance (hors frais Floa). Ce montant est compté comme réglé sur le bon.` : "Rien à financer : l'acompte couvre déjà le total."}
                  </p>
                </div>
              ) : null}
            </div>
          </div>
        </Card>
      </div>

      <div>
        <Card className="sticky top-6 p-5">
          <h2 className="text-sm font-semibold text-slate-900">Récapitulatif</h2>
          <dl className="tabular mt-4 flex flex-col gap-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-500">Articles ({lines.reduce((t, l) => t + l.quantity, 0)})</dt>
              <dd className="text-slate-900">{eur(totals.subtotal)}</dd>
            </div>
            {totals.discount > 0 ? (
              <div className="flex justify-between">
                <dt className="text-slate-500">Réduction{discountType === "percent" ? ` (${num(discountValue)} %)` : ""}</dt>
                <dd className="text-slate-900">− {eur(totals.discount)}</dd>
              </div>
            ) : null}
            <div className="flex justify-between">
              <dt className="text-slate-500">{DELIVERY_MODES[mode].short}</dt>
              <dd className="text-slate-900">{mode !== "retrait" && offered ? "Offerte" : totals.delivery ? eur(totals.delivery) : "Gratuit"}</dd>
            </div>
            <div className="mt-2 flex items-baseline justify-between border-t border-slate-200 pt-3">
              <dt className="font-semibold text-slate-900">Total TTC</dt>
              <dd className="text-xl font-semibold text-slate-900">{eur(totals.total)}</dd>
            </div>
            {num(deposit) > 0 ? (
              <>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Acompte{depositMethod ? ` (${PAYMENT_METHODS[depositMethod as keyof typeof PAYMENT_METHODS].toLowerCase()})` : ""}</dt>
                  <dd className="text-slate-900">{eur(Math.min(num(deposit), totals.total))}</dd>
                </div>
              </>
            ) : null}
            {floa && floaValue > 0 ? (
              <div className="flex justify-between">
                <dt className="text-slate-500">Floa en {floaTimes} fois</dt>
                <dd className="text-slate-900">{eur(floaValue)}</dd>
              </div>
            ) : null}
            {num(deposit) > 0 || (floa && floaValue > 0) ? (
              <div className="flex justify-between">
                <dt className="text-slate-500">Reste à payer</dt>
                <dd className="font-semibold text-slate-900">{eur(Math.max(0, afterDeposit - (floa ? floaValue : 0)))}</dd>
              </div>
            ) : null}
          </dl>
          {waiting > 0 ? (
            <p className="mt-4 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <Hourglass size={14} className="mt-0.5 shrink-0" />
              {waiting} article{waiting > 1 ? "s" : ""} hors stock pour l&apos;instant : la commande est enregistrée normalement. L&apos;article apparaîtra dans Stock › « À commander » pour le commander au fournisseur.
            </p>
          ) : null}
          <div data-date-bon className={`mt-4 rounded-lg border px-3 py-2.5 text-sm ${bonDate ? "border-amber-300 bg-amber-50" : "border-slate-200"}`}>
            <label className="block">
              <span className="font-medium text-slate-900">Date du bon</span>
              <span className="block text-xs text-slate-500">Laissez vide pour aujourd&apos;hui. Pour saisir une ancienne fiche, mettez sa vraie date.</span>
              <input
                type="date"
                aria-label="Date du bon"
                className={`${inputClass} mt-2`}
                value={bonDate}
                onChange={(e) => {
                  setBonDate(e.target.value);
                  // Une ancienne fiche : on n'écrit pas au client sans que ce soit voulu.
                  if (e.target.value) setSendEmail(false);
                }}
              />
            </label>
            {bonDate ? (
              <p className="mt-2 text-xs text-amber-900">
                Ancienne fiche : le bon{withInvoice ? " et la facture seront datés" : " sera daté"} du {bonDate.split("-").reverse().join("/")}. L&apos;e-mail au client est décoché.{" "}
                <button type="button" className="font-medium underline" onClick={() => setBonDate("")}>
                  Remettre aujourd&apos;hui
                </button>
              </p>
            ) : null}
          </div>
          <label className="mt-4 flex cursor-pointer items-start gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-700">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-black" checked={withInvoice} onChange={(e) => setWithInvoice(e.target.checked)} />
            <span>
              <span className="font-medium text-slate-900">Générer aussi la facture</span>
              <span className="block text-xs text-slate-500">Sinon, le bouton « Générer la facture » reste disponible sur la fiche de la commande.</span>
            </span>
          </label>
          <button type="submit" disabled={saving} className={`${buttonPrimary} mt-5 w-full justify-center py-2.5`}>
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
            Créer le bon de commande
          </button>
        </Card>
      </div>
    </form>
  );
}
