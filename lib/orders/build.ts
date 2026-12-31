import { randomUUID } from "node:crypto";
import { actorName } from "../actor";
import { ANGLE_SIDES, DELIVERY_MODES, LOCATIONS, PAYMENT_METHODS, articleLabel, cleanTime, dimensionsWithSide, handedOf, methodLabel, orderTotals, parisToday, sizeText, slotOfTime, unitCost, cleanFloaTimes } from "./logic";
import { costBreakdown, transportTotals, type CostItem, type Transport } from "./pricing";
import { eventName } from "./events";
import type { Article, Db, Order, OrderEditInput, OrderInput, PaymentMethod, VariantInput } from "./types";

/** Briques communes à la création d'articles et de commandes (utilisées par les actions et par la simulation). */

export const id = () => randomUUID().replace(/-/g, "").slice(0, 12);
/** Jeton impossible à deviner pour le lien de signature. */
export const signToken = () => randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "").slice(0, 8);
export const now = () => new Date().toISOString();
export const round2 = (n: number) => Math.round(n * 100) / 100;
export const clean = (value: unknown, max = 200) => String(value ?? "").trim().slice(0, max);
export const frDate = (date: string) => date.split("-").reverse().join("/");
/** Date AAAA-MM-JJ qui existe vraiment (pas de 31 février). */
export const isDate = (value: unknown): value is string => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T12:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
};
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;

export const euros = (n: number) => `${n.toFixed(2).replace(".", ",")} €`;

export class UserError extends Error {}

/** Ajoute une ligne à l'historique du bon, avec le nom de la personne connectée quand l'action vient d'un compte. */
export function log(order: Order, text: string) {
  const by = actorName();
  order.history.push(by ? { at: now(), text, by } : { at: now(), text });
}

export function parsePrice(value: unknown, label: string): number {
  const n = round2(Number(value));
  if (!Number.isFinite(n) || n < 0) throw new UserError(`${label} invalide.`);
  return n;
}

export function parseQuantity(value: unknown): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 1 || n > 9999) throw new UserError("Quantité invalide.");
  return n;
}

/** Champs descriptifs d'un article, nettoyés. La référence, si elle est renseignée, doit être unique. */
export function articleFields(db: Db, input: { name: unknown; reference: unknown; price: unknown; cost?: unknown; transport?: unknown; truckCost?: unknown; truckUnits?: unknown; truckId?: unknown; truckQty?: unknown; customsRate?: unknown; customsFixed?: unknown; fees?: unknown; extras?: unknown; supplier?: unknown; fabric?: unknown; colorCode?: unknown; orientation?: unknown; showroom?: unknown; location?: unknown; category?: unknown; dimensions?: unknown; color?: unknown }, selfId?: string) {
  const name = clean(input.name, 120);
  if (!name) throw new UserError("Le nom de l'article est obligatoire.");
  const reference = clean(input.reference, 120);
  if (reference && db.articles.some((a) => a.id !== selfId && a.reference.toLowerCase() === reference.toLowerCase())) {
    throw new UserError(`La référence « ${reference} » est déjà utilisée par un autre article.`);
  }
  return { name, reference, category: clean(input.category, 60), dimensions: clean(input.dimensions, 80), color: clean(input.color, 80), price: parsePrice(input.price, "Prix"), cost: parsePrice(input.cost ?? 0, "Prix d'achat"), transport: parsePrice(input.transport ?? 0, "Frais de transport"), supplier: clean(input.supplier, 80), fabric: clean(input.fabric, 40), colorCode: clean(input.colorCode, 20), orientation: clean(input.orientation, 12).toUpperCase(), showroom: Math.min(99999, Math.max(0, Math.floor(Number(input.showroom ?? 0) || 0))), location: LOCATIONS[String(input.location ?? "")] ? String(input.location) : "", ...costFields(input) };
}

/** Camion, douane et autres frais : montants positifs, 0 par défaut. */
export function costFields(input: { truckCost?: unknown; truckUnits?: unknown; truckId?: unknown; truckQty?: unknown; customsRate?: unknown; customsFixed?: unknown; fees?: unknown; extras?: unknown }) {
  // Postes de coût propres au produit : identifiant → valeur positive. Tout le reste est écarté.
  const extras: Record<string, number> = {};
  if (input.extras && typeof input.extras === "object") {
    for (const [key, value] of Object.entries(input.extras as Record<string, unknown>).slice(0, 60)) {
      const n = Number(value);
      if (/^[A-Za-z0-9_-]{1,24}$/.test(key) && Number.isFinite(n) && n >= 0 && n <= 1_000_000) extras[key] = round2(n);
    }
  }
  const customsRate = Number(input.customsRate ?? 0) || 0;
  if (customsRate < 0 || customsRate > 100) throw new UserError("Le taux de douane doit être compris entre 0 et 100 %.");
  return {
    truckCost: parsePrice(input.truckCost ?? 0, "Coût du camion"),
    truckUnits: Math.min(999999, Math.max(0, Math.floor(Number(input.truckUnits ?? 0) || 0))),
    truckId: /^[A-Za-z0-9_-]{1,24}$/.test(String(input.truckId ?? "")) ? String(input.truckId) : "",
    truckQty: Math.min(999999, Math.max(0, Math.floor(Number(input.truckQty ?? 0) || 0))),
    customsRate: round2(customsRate),
    customsFixed: parsePrice(input.customsFixed ?? 0, "Frais de douane"),
    fees: parsePrice(input.fees ?? 0, "Autres frais"),
    extras,
  };
}

export function makeArticle(db: Db, input: { name: unknown; reference: unknown; price: unknown; cost?: unknown; transport?: unknown; truckCost?: unknown; truckUnits?: unknown; truckId?: unknown; truckQty?: unknown; customsRate?: unknown; customsFixed?: unknown; fees?: unknown; extras?: unknown; supplier?: unknown; fabric?: unknown; colorCode?: unknown; orientation?: unknown; showroom?: unknown; location?: unknown; stock: unknown; category?: unknown; dimensions?: unknown; color?: unknown }): Article {
  const fields = articleFields(db, input);
  const stock = Math.max(0, Math.floor(Number(input.stock) || 0));
  const article: Article = {
    id: id(),
    ...fields,
    onOrder: 0,
    onOrderAt: "",
    stock,
    createdAt: now(),
  };
  db.articles.push(article);
  return article;
}


const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const slug = (s: string) => plain(s).replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").toUpperCase();

/** Référence d'une nouvelle version, bâtie comme celles du catalogue ; vide si le produit de départ n'en a pas. */
function versionReference(db: Db, base: Article, dimensions: string, color: string): string {
  if (!base.reference) return "";
  const root = `DS-${slug([base.category, base.name, dimensions, color].filter(Boolean).join(" "))}`.slice(0, 110);
  let reference = root;
  for (let n = 2; db.articles.some((a) => a.reference.toLowerCase() === reference.toLowerCase()); n++) reference = `${root}-${n}`;
  return reference;
}

/**
 * Ajoute une taille (ou une couleur) à un modèle, à partir d'une de ses versions : nom, catégorie, fournisseur, tissu
 * et dépôt sont repris. Le prix de vente est celui saisi ; le prix d'achat n'est pas repris (il change avec la taille)
 * et reste à renseigner.
 */
export function makeSize(db: Db, base: Article, input: { dimensions: unknown; color: unknown; price: unknown; stock: unknown }): Article {
  const dimensions = sizeText(clean(input.dimensions, 80));
  const color = clean(input.color, 80) || base.color;
  if (!dimensions && plain(color) === plain(base.color)) throw new UserError("Indiquez la taille à ajouter.");
  const same = (a: Article) => [a.name, a.category, a.dimensions, a.color].map(plain).join("|") === [base.name, base.category, dimensions, color].map(plain).join("|") && plain(a.supplier) === plain(base.supplier);
  if (db.articles.some(same)) throw new UserError(`« ${articleLabel({ name: base.name, category: base.category, dimensions, color })} » existe déjà dans le stock.`);
  const sameColor = plain(color) === plain(base.color);
  const keepsFabric = sameColor || !plain(base.color).includes(plain(base.fabric)) || plain(color).includes(plain(base.fabric));
  const stock = Math.floor(Number(input.stock));
  if (!Number.isFinite(stock) || stock < 0 || stock > 99999) throw new UserError("Quantité invalide.");
  return makeArticle(db, {
    name: base.name,
    reference: versionReference(db, base, dimensions, color),
    category: base.category,
    dimensions,
    color,
    price: input.price,
    supplier: base.supplier,
    fabric: keepsFabric ? base.fabric : "",
    colorCode: sameColor ? base.colorCode : "",
    location: base.location,
    stock,
  });
}

/**
 * Ajoute d'autres versions d'un produit (autre couleur, autre côté), chacune avec sa propre quantité.
 * Nom, catégorie, prix, coûts, fournisseur et dépôt sont repris du produit ; son camion et ses pièces en showroom ne le sont pas.
 */
export function makeVariants(db: Db, base: Article, variants: VariantInput[]): Article[] {
  return (Array.isArray(variants) ? variants : []).slice(0, 30).map((variant) => {
    const color = clean(variant.color, 80) || base.color;
    const orientation = ANGLE_SIDES[variant.orientation] ? variant.orientation : "";
    const dimensions = dimensionsWithSide(base.dimensions, orientation);
    const same = (a: Article) => [a.name, a.category, a.dimensions, a.color].map(plain).join("|") === [base.name, base.category, dimensions, color].map(plain).join("|") && plain(a.supplier) === plain(base.supplier);
    if (db.articles.some(same)) throw new UserError(`« ${articleLabel({ name: base.name, category: base.category, dimensions, color })} » existe déjà : choisissez une autre couleur ou un autre côté, ou changez sa quantité dans le stock.`);
    const sameColor = plain(color) === plain(base.color);
    // Le tissu n'est repris que s'il va avec la nouvelle couleur (« Cremona 06 » → « Cremona 02 », mais pas « Soft 03 »).
    const keepsFabric = sameColor || !plain(base.color).includes(plain(base.fabric)) || plain(color).includes(plain(base.fabric));
    const reference = versionReference(db, base, dimensions, color);
    const stock = Math.floor(Number(variant.stock));
    if (!Number.isFinite(stock) || stock < 0 || stock > 99999) throw new UserError("Quantité invalide.");
    return makeArticle(db, { ...base, reference, dimensions, color, orientation, fabric: keepsFabric ? base.fabric : "", colorCode: sameColor ? base.colorCode : "", showroom: 0, truckId: "", truckQty: 0, stock });
  });
}

/** Ajoute une commande à la base en mémoire : contrôle les données, réserve le stock, attribue le numéro. */
export function insertOrder(db: Db, input: OrderInput, prefix: string, costItems: CostItem[] = [], transports: Transport[] = []): Order {
  // Part de transport de chaque article, d'après les camions enregistrés (calculée une fois pour toute la commande).
  const trucks = transportTotals(db.articles, transports);
  const resolved = (article: Article): Article => {
    const entry = article.truckId ? trucks.get(article.truckId) : undefined;
    return entry && entry.units > 0 ? { ...article, truckCost: entry.transport.cost, truckUnits: entry.units } : article;
  };
  const name = clean(input.customer?.name, 120);
  if (!name) throw new UserError("Le nom du client est obligatoire.");
  const mode = input.delivery?.mode;
  if (!mode || !(mode in DELIVERY_MODES)) throw new UserError("Choisissez un mode de livraison.");
  const customer = {
    name,
    phone: clean(input.customer.phone, 30),
    email: clean(input.customer.email, 120),
    address: clean(input.customer.address),
    postalCode: clean(input.customer.postalCode, 10),
    city: clean(input.customer.city, 80),
    notes: clean(input.customer.notes, 500),
  };
  if (customer.email && !EMAIL.test(customer.email)) throw new UserError("L'adresse e-mail du client est invalide.");
  // L'adresse est facultative, même pour une livraison : elle peut être complétée plus tard sur la fiche du bon.
  if (!Array.isArray(input.lines) || input.lines.length === 0) throw new UserError("Ajoutez au moins un article.");

  // Prix changés à la vente, gardés dans l'historique du bon.
  const priceNotes: string[] = [];
  const promoNotes: string[] = [];
  const lines: Order["lines"] = input.lines.map((line) => {
    const quantity = parseQuantity(line.quantity);
    const article = line.newArticle
      ? makeArticle(db, line.newArticle)
      : db.articles.find((a) => a.id === line.articleId);
    if (!article) throw new UserError("Un article sélectionné n'existe plus.");
    // Article de l'inventaire encore sans prix : celui saisi sur le bon est enregistré sur sa fiche.
    if (article.price === 0 && line.price !== undefined) article.price = parsePrice(line.price, `Prix de « ${article.name} »`);
    if (article.price <= 0) throw new UserError(`Indiquez le prix de « ${articleLabel(article)} ».`);
    // Prix à l'unité accordé pour cette vente : il ne va que sur le bon, la fiche produit garde son prix.
    let unitPrice = article.price;
    // (Pour un article créé sur le bon, seul un prix de promotion peut différer du prix de sa fiche.)
    if (line.unitPrice !== undefined && (!line.newArticle || line.listPrice !== undefined)) {
      const custom = parsePrice(line.unitPrice, `Prix de « ${articleLabel(article)} »`);
      if (custom <= 0) throw new UserError(`Indiquez le prix de « ${articleLabel(article)} ».`);
      if (custom !== article.price) {
        if (line.listPrice === undefined) priceNotes.push(`${articleLabel(article)} vendu ${euros(custom)} l'unité au lieu de ${euros(article.price)}`);
        unitPrice = custom;
      }
    }
    // Promotion sur cet article : le prix normal est gardé pour être imprimé barré à côté du prix vendu.
    const listPrice = round2(Number(line.listPrice));
    if (line.listPrice !== undefined && !(Number.isFinite(listPrice) && listPrice > unitPrice)) throw new UserError(`Promotion sur « ${articleLabel(article)} » : le prix barré doit être plus haut que le prix vendu.`);
    if (line.listPrice !== undefined) promoNotes.push(`${articleLabel(article)} à ${euros(unitPrice)} au lieu de ${euros(listPrice)}`);
    // Le stock est réservé tout de suite s'il suffit ; sinon la ligne passe « en attente ».
    // Case « à commander au fournisseur » : la ligne ne prend pas dans le stock, même s'il y en a.
    // Modèle d'exposition : la ligne est servie, mais rien ne sort du stock.
    const expo = Boolean(line.expo);
    const toOrder = !expo && Boolean(line.toOrder) && article.stock >= quantity;
    const reserved = expo || (!toOrder && article.stock >= quantity);
    if (reserved && !expo) article.stock -= quantity;
    return {
      id: id(),
      articleId: article.id,
      name: articleLabel(article),
      reference: article.reference,
      unitPrice,
      unitCost: unitCost(resolved(article), costItems),
      salesRate: costBreakdown(article, costItems).salesRate,
      quantity,
      reserved,
      ...(line.listPrice !== undefined ? { listPrice } : {}),
      ...(toOrder ? { toOrder: true } : {}),
      ...(expo ? { expo: true } : {}),
    };
  });

  const year = Number(parisToday().slice(0, 4));
  const sequence = (db.counters[`${prefix}-${year}`] ?? 0) + 1;
  db.counters[`${prefix}-${year}`] = sequence;

  const discountType = input.discount?.type === "amount" ? "amount" : "percent";
  const scheduledDate = isDate(input.scheduledDate) ? input.scheduledDate : null;
  const time = scheduledDate ? cleanTime(input.time) : "";
  const order: Order = {
    id: id(),
    number: `${prefix}-${year}-${String(sequence).padStart(4, "0")}`,
    createdAt: now(),
    shop: input.shop === "paris" ? "paris" : "toulouse",
    observations: clean(input.observations, 500),
    paid: 0,
    payments: [],
    extras: [],
    customer,
    lines,
    discount: { type: discountType, value: Math.max(0, round2(Number(input.discount?.value) || 0)) },
    delivery: {
      mode,
      basePrice: DELIVERY_MODES[mode].price,
      adjustment: mode === "retrait" ? 0 : round2(Number(input.delivery.adjustment) || 0),
      offered: mode !== "retrait" && Boolean(input.delivery.offered),
    },
    scheduledDate,
    slot: time ? slotOfTime(time) : scheduledDate && (input.slot === "matin" || input.slot === "apres-midi") ? input.slot : "",
    time,
    prepared: false,
    preparedAt: null,
    reminded: false,
    status: "active",
    doneAt: null,
    geo: null,
    emails: [],
    history: [],
    signToken: signToken(),
    signature: null,
    hideDiscount: Boolean(input.hideDiscount),
  };
  const event = eventName(db.orders, input.event);
  if (event) order.event = event;
  const { total } = orderTotals(order);
  order.paid = Math.min(total, Math.max(0, round2(Number(input.paid) || 0)));
  // Moyen de paiement de l'acompte : espèces, carte ou virement (Floa a sa propre ligne, plus bas).
  const depositMethod: PaymentMethod = input.paidMethod && input.paidMethod in PAYMENT_METHODS ? input.paidMethod : "";
  if (order.paid > 0) order.payments.push({ at: now(), amount: order.paid, method: depositMethod, by: "magasin" });
  const deposit = order.paid;
  const paidHow = depositMethod ? ` (${methodLabel({ method: depositMethod }).toLowerCase()})` : "";
  // Paiement en plusieurs fois avec Floa : le montant financé s'ajoute à l'acompte, sans dépasser le total.
  const floaAmount = input.floa ? Math.min(round2(total - deposit), Math.max(0, round2(Number(input.floa.amount) || 0))) : 0;
  if (floaAmount > 0) {
    const times = cleanFloaTimes(input.floa?.times);
    order.payments.push({ at: now(), amount: floaAmount, method: "floa", by: "magasin", times });
    order.paid = round2(order.paid + floaAmount);
  }
  log(order, "Bon de commande créé");
  if (priceNotes.length) log(order, `Prix modifié à la vente : ${priceNotes.join(" ; ")}`);
  if (promoNotes.length) log(order, `Promotion : ${promoNotes.join(" ; ")}`);
  if (floaAmount > 0) log(order, `Paiement Floa en ${cleanFloaTimes(input.floa?.times)} fois : ${floaAmount.toFixed(2).replace(".", ",")} € financés`);
  if (deposit > 0) log(order, order.paid >= total ? `Commande réglée en totalité${floaAmount > 0 ? "" : paidHow}` : `Acompte de ${deposit.toFixed(2).replace(".", ",")} € reçu${paidHow}`);
  const expos = lines.filter((l) => l.expo);
  if (expos.length) log(order, `Modèle d'expo, stock inchangé : ${expos.map((l) => `${l.quantity} × ${l.name}`).join(", ")}`);
  const missing = lines.filter((l) => !l.reserved);
  if (missing.length) log(order, `En attente de stock : ${missing.map((l) => `${l.quantity} × ${l.name}${l.toOrder ? " (à commander au fournisseur)" : ""}`).join(", ")}`);
  if (scheduledDate) log(order, `${mode === "retrait" ? "Retrait planifié" : "Livraison programmée"} le ${frDate(scheduledDate)}`);
  db.orders.push(order);
  return order;
}

/**
 * Corrige un bon déjà créé (articles, prix, quantités, réduction, livraison, observations) et rend la liste de ce qui a changé.
 * Le stock suit : une pièce retirée du bon y revient, une pièce ajoutée en sort si elle est disponible, sinon la ligne passe
 * « en attente ». Les encaissements ne sont jamais touchés. Liste vide = rien n'a changé.
 */
export function editOrder(db: Db, order: Order, input: OrderEditInput, costItems: CostItem[] = [], transports: Transport[] = []): string[] {
  if (order.status === "cancelled") throw new UserError("Ce bon est annulé : il ne peut plus être modifié.");
  if (!Array.isArray(input?.lines) || input.lines.length === 0) throw new UserError("Gardez au moins un article sur le bon. Pour tout retirer, annulez le bon.");
  if (input.lines.length > 60) throw new UserError("Trop d'articles sur ce bon.");
  const before = orderTotals(order).total;
  const changes: string[] = [];
  let stockChanged = false;
  const articleOf = (articleId: string) => db.articles.find((a) => a.id === articleId);
  const trucks = transportTotals(db.articles, transports);
  const resolved = (article: Article): Article => {
    const entry = article.truckId ? trucks.get(article.truckId) : undefined;
    return entry && entry.units > 0 ? { ...article, truckCost: entry.transport.cost, truckUnits: entry.units } : article;
  };

  const kept = new Set<string>();
  const next: Order["lines"] = input.lines.map((entry) => {
    const quantity = parseQuantity(entry.quantity);
    if (entry.id) {
      const line = order.lines.find((l) => l.id === entry.id);
      if (!line || kept.has(line.id)) throw new UserError("Ce bon a changé entre-temps : rechargez la page et recommencez.");
      kept.add(line.id);
      const unitPrice = parsePrice(entry.unitPrice, `Prix de « ${line.name} »`);
      if (unitPrice <= 0) throw new UserError(`Indiquez le prix de « ${line.name} ».`);
      if (unitPrice !== line.unitPrice) {
        changes.push(`prix de ${line.name} : ${euros(line.unitPrice)} → ${euros(unitPrice)}`);
        line.unitPrice = unitPrice;
        // Le prix barré n'a plus de sens s'il n'est plus au-dessus du prix vendu.
        if (line.listPrice !== undefined && line.listPrice <= unitPrice) delete line.listPrice;
      }
      if (entry.expo !== undefined && Boolean(entry.expo) !== Boolean(line.expo)) {
        const article = articleOf(line.articleId);
        if (entry.expo) {
          // Devient un modèle d'exposition : les pièces déjà sorties reviennent en stock.
          if (line.reserved && article) article.stock += line.quantity;
          line.reserved = true;
          line.expo = true;
          delete line.toOrder;
        } else {
          // Redevient une vente normale : les pièces sortent du stock, ou la ligne passe en attente.
          delete line.expo;
          line.reserved = Boolean(article && article.stock >= line.quantity);
          if (line.reserved && article) article.stock -= line.quantity;
        }
        stockChanged = true;
        changes.push(entry.expo ? `${line.name} : modèle d'expo, stock inchangé` : `${line.name} : n'est plus un modèle d'expo, sorti du stock`);
      }
      if (quantity !== line.quantity) {
        if (quantity < handedOf(line)) throw new UserError(`${handedOf(line)} × ${line.name} ${handedOf(line) > 1 ? "ont déjà été remis" : "a déjà été remis"} au client : la quantité ne peut pas descendre en dessous.`);
        changes.push(`quantité de ${line.name} : ${line.quantity} → ${quantity}`);
        stockChanged = true;
        if (line.reserved && !line.expo) {
          const article = articleOf(line.articleId);
          const more = quantity - line.quantity;
          if (more < 0) {
            if (article) article.stock += -more;
          } else if (article && article.stock >= more) {
            article.stock -= more;
          } else {
            // Pas assez de pièces pour la nouvelle quantité : la ligne rend les siennes et repasse en attente.
            if (article) article.stock += line.quantity;
            line.reserved = false;
          }
        }
        line.quantity = quantity;
      }
      return line;
    }
    const article = articleOf(String(entry.articleId ?? ""));
    if (!article) throw new UserError("Un article ajouté n'existe plus dans le stock.");
    const unitPrice = parsePrice(entry.unitPrice, `Prix de « ${articleLabel(article)} »`);
    if (unitPrice <= 0) throw new UserError(`Indiquez le prix de « ${articleLabel(article)} ».`);
    const expo = Boolean(entry.expo);
    const reserved = expo || article.stock >= quantity;
    if (reserved && !expo) article.stock -= quantity;
    stockChanged = true;
    changes.push(`ajout de ${quantity} × ${articleLabel(article)} à ${euros(unitPrice)}${expo ? " (modèle d'expo, stock inchangé)" : ""}`);
    return {
      id: id(),
      articleId: article.id,
      name: articleLabel(article),
      reference: article.reference,
      unitPrice,
      unitCost: unitCost(resolved(article), costItems),
      salesRate: costBreakdown(article, costItems).salesRate,
      quantity,
      reserved,
      ...(expo ? { expo: true } : {}),
    };
  });
  for (const line of order.lines) {
    if (kept.has(line.id)) continue;
    if (order.status === "active" && handedOf(line) > 0) throw new UserError(`« ${line.name} » a déjà été remis au client : cette ligne ne peut pas être retirée du bon.`);
    if (line.reserved && !line.expo) {
      const article = articleOf(line.articleId);
      if (article) article.stock += line.quantity;
    }
    stockChanged = true;
    changes.push(`retrait de ${line.quantity} × ${line.name}`);
  }
  order.lines = next;

  const discount = { type: input.discount?.type === "amount" ? ("amount" as const) : ("percent" as const), value: Math.max(0, round2(Number(input.discount?.value) || 0)) };
  const discountText = (d: Order["discount"]) => (d.value > 0 ? (d.type === "percent" ? `${d.value} %` : euros(d.value)) : "aucune");
  if (discountText(discount) !== discountText(order.discount)) {
    changes.push(`réduction : ${discountText(order.discount)} → ${discountText(discount)}`);
    order.discount = discount;
  }

  const mode = input.delivery?.mode;
  if (!mode || !(mode in DELIVERY_MODES)) throw new UserError("Choisissez un mode de livraison.");
  const delivery = {
    mode,
    // Le tarif d'origine est gardé tant que la formule ne change pas.
    basePrice: mode === order.delivery.mode ? order.delivery.basePrice : DELIVERY_MODES[mode].price,
    adjustment: mode === "retrait" ? 0 : round2(Number(input.delivery.adjustment) || 0),
    offered: mode !== "retrait" && Boolean(input.delivery.offered),
  };
  const deliveryText = (d: Order["delivery"]) => `${DELIVERY_MODES[d.mode].label}${d.mode === "retrait" ? "" : d.offered ? " offerte" : ` à ${euros(Math.max(0, d.basePrice + d.adjustment))}`}`;
  if (JSON.stringify(delivery) !== JSON.stringify({ mode: order.delivery.mode, basePrice: order.delivery.basePrice, adjustment: order.delivery.adjustment, offered: order.delivery.offered })) {
    changes.push(`livraison : ${deliveryText(order.delivery)} → ${deliveryText(delivery)}`);
    // Un retrait devenu livraison : ce que le client a déjà retiré, il l'a emporté lui-même au magasin (retrait direct).
    if (order.delivery.mode === "retrait" && mode !== "retrait") for (const line of order.lines) if (handedOf(line) > 0) line.takenAway = handedOf(line);
    order.delivery = { ...order.delivery, ...delivery };
  }

  const observations = clean(input.observations, 500);
  if (observations !== order.observations) {
    changes.push("observations modifiées");
    order.observations = observations;
  }
  if (changes.length === 0) return changes;

  const after = orderTotals(order).total;
  log(order, `Bon modifié : ${changes.join(" ; ")}${after !== before ? `. Total ${euros(before)} → ${euros(after)}` : ""}`);
  if (stockChanged && order.status === "active" && order.prepared) {
    order.prepared = false;
    order.preparedAt = null;
    log(order, "Articles modifiés : la commande est à préparer de nouveau");
  }
  if (order.paid > after + 0.005) log(order, `Le client a déjà réglé ${euros(order.paid)}, soit ${euros(round2(order.paid - after))} de plus que le nouveau total`);
  return changes;
}

/**
 * Attribue à une commande son numéro de facture (FA-2026-0001, suite sans trou par année), une seule fois :
 * une commande déjà facturée garde son numéro et sa date.
 */
export function issueInvoice(db: Db, order: Order, prefix: string): NonNullable<Order["invoice"]> {
  if (order.invoice) return order.invoice;
  if (order.status === "cancelled") throw new UserError("Cette commande est annulée : pas de facture.");
  const year = Number(parisToday().slice(0, 4));
  const sequence = (db.counters[`${prefix}-${year}`] ?? 0) + 1;
  db.counters[`${prefix}-${year}`] = sequence;
  // La facture part avec le même choix que le bon pour la réduction ; il se change ensuite séparément.
  order.invoice = { number: `${prefix}-${year}-${String(sequence).padStart(4, "0")}`, at: now(), hideDiscount: Boolean(order.hideDiscount) };
  log(order, `Facture ${order.invoice.number} générée`);
  return order.invoice;
}
