"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { GeocodeDown, findAddress, geocode } from "@/lib/orders/geocode";
import { DELIVERY_MODES, LOCATIONS, PAYMENT_METHODS, cleanFloaTimes, cleanTime, fullAddress, handedOf, handover, hourLabel, isPickup, isStockComplete, methodLabel, orderTotals, parisToday, slotOfTime, takenAwayOf } from "@/lib/orders/logic";
import { UserError, articleFields, clean, costFields, editOrder, euros, id, insertOrder, isDate, issueInvoice, frDate, log, makeArticle, makeSize, makeVariants, now, parsePrice, round2, signToken } from "@/lib/orders/build";
import { eventName, sameEvent } from "@/lib/orders/events";
import { signUrl } from "@/lib/orders/signature";
import { StoreError, currentScope, loadDb, mutate, removeArticle } from "@/lib/orders/store";
import type { Article, ArticleInput, Db, Order, OrderEditInput, OrderInput, PaymentMethod, Result, Slot, VariantInput } from "@/lib/orders/types";
import { DEFAULT_SETTINGS, getSettings } from "@/lib/settings";
import { getPricing, savePricing } from "@/lib/orders/charges";
import { landedCost, priceAfterCost, withTransports } from "@/lib/orders/pricing";
import { matchInventory, type InventoryLine } from "@/lib/orders/inventory";
import { MAIL_CONFIGURED, MailError, isEmail, sendMail } from "@/lib/mail";
import { EMAIL_KINDS, buildEmail, isEmailKind, type EmailKind } from "@/lib/orders/emails";
import { renderDeliveryNote, renderInvoice } from "@/lib/orders/pdf";
import { ACCESS_COOKIE, accessPassword, accessToken } from "@/lib/access";
import { removePhoto, savePhoto } from "@/lib/orders/photos";
import { addToTrash, removeFromTrash, trashed } from "@/lib/orders/trash";
import { actorName, note as journalNote } from "@/lib/actor";
import { tracked } from "@/lib/journal";


/** Exécute une action et renvoie toujours un résultat lisible par l'interface. */
async function run<T>(work: () => Promise<T>): Promise<Result<T>> {
  try {
    // Deuxième verrou, en plus du contrôle à l'entrée du site : aucune action sans le code d'accès.
    const password = accessPassword();
    if (password && (await cookies()).get(ACCESS_COOKIE)?.value !== (await accessToken(password))) {
      return { ok: false, error: "Session expirée : reconnectez-vous." };
    }
    // L'action est faite au nom du compte connecté : son nom va dans l'historique des bons et dans le journal.
    const data = await tracked(work);
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof UserError || error instanceof StoreError || error instanceof MailError) return { ok: false, error: error.message };
    console.error("[commandes]", error);
    return { ok: false, error: "Une erreur est survenue. Réessayez." };
  }
}


/** Nom complet d'un produit pour le journal : « Lit Aristo · 140 × 190 · Beige ». */
const tag = (article: Pick<Article, "name" | "dimensions" | "color">) => [article.name, article.dimensions, article.color].filter(Boolean).join(" · ");

function findOrder(db: Db, orderId: string): Order {
  const order = db.orders.find((o) => o.id === orderId);
  if (!order) throw new UserError("Commande introuvable.");
  return order;
}

/**
 * Attribue le stock disponible aux lignes en attente, de la commande la plus ancienne à la plus récente.
 * Appelé après chaque entrée de stock ou annulation.
 * Une ligne « à commander au fournisseur » (case cochée sur le bon) ne prend pas dans le stock déjà là : elle n'est
 * servie que lorsque des pièces de ce produit viennent d'entrer (`arrived` = produits qui viennent d'être reçus).
 */
function allocate(db: Db, arrived: Iterable<string> = []) {
  const justIn = new Set(arrived);
  const waiting = db.orders
    .filter((o) => o.status === "active")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const order of waiting) {
    const wasComplete = isStockComplete(order);
    for (const line of order.lines) {
      if (line.reserved) continue;
      if (line.toOrder && !justIn.has(line.articleId)) continue;
      const article = db.articles.find((a) => a.id === line.articleId);
      if (article && article.stock >= line.quantity) {
        article.stock -= line.quantity;
        line.reserved = true;
        delete line.toOrder;
        log(order, `Stock disponible : ${line.quantity} × ${line.name} réservé`);
      }
    }
    if (!wasComplete && isStockComplete(order)) log(order, "Tous les articles sont en stock");
  }
}

/* ───────────────────────── Articles & stock ───────────────────────── */

/** Crée un produit et, au besoin, ses autres versions (couleur, côté) : tout est enregistré, ou rien. */
export async function createArticle(input: ArticleInput & { stock: number }, variants: VariantInput[] = []) {
  return run(async () => {
    const { saleCoefficient } = await getPricing();
    return mutate((db) => {
      const article = makeArticle(db, input);
      // Prix de vente laissé vide : il est calculé d'office (prix d'achat × coefficient de vente).
      article.price = priceAfterCost(article.price, 0, article.cost, saleCoefficient);
      const others = makeVariants(db, article, variants);
      allocate(db);
      journalNote(`Produit créé : ${article.stock} en stock, vendu ${euros(article.price)}${others.length ? `, avec ${others.length} autre${others.length > 1 ? "s" : ""} version${others.length > 1 ? "s" : ""}` : ""}`, tag(article), "/stock");
      return { id: article.id, variants: others.map((a) => a.id) };
    });
  });
}

/**
 * Supprime un article du stock (doublon, produit qui n'existe plus). Les bons de commande déjà faits gardent sa
 * désignation et son prix. Refusé tant qu'un bon en cours attend encore cet article : il resterait bloqué.
 */
export async function deleteArticle(articleId: string) {
  return run(async () => {
    const pricing = await getPricing();
    // La fiche est mise à la corbeille AVANT d'être retirée du stock : une coupure entre les deux ne perd rien.
    const before = (await loadDb()).articles.find((a) => a.id === articleId);
    if (!before) throw new UserError("Cet article n'existe plus : il a déjà été supprimé.");
    await addToTrash(structuredClone(before), actorName());
    const removed = await mutate((db) => {
      const article = db.articles.find((a) => a.id === articleId);
      if (!article) throw new UserError("Cet article n'existe plus : il a déjà été supprimé.");
      const open = db.orders.filter((o) => o.status === "active" && o.lines.some((l) => l.articleId === articleId && handedOf(l) < l.quantity));
      if (open.length > 0) {
        const numbers = open.slice(0, 4).map((o) => o.number).join(", ");
        throw new UserError(`Cet article est sur ${open.length} bon${open.length > 1 ? "s" : ""} en cours (${numbers}${open.length > 4 ? "…" : ""}). Terminez, annulez ou modifiez ${open.length > 1 ? "ces bons" : "ce bon"} avant de le supprimer.`);
      }
      const label = [article.name, article.dimensions, article.color].filter(Boolean).join(" · ");
      // Sa fiche complète est gardée : elle part dans la corbeille, d'où on peut la remettre telle quelle.
      const kept = structuredClone(article);
      removeArticle(db, articleId);
      return { label, stock: article.stock, kept };
    }).catch(async (error) => {
      // Suppression refusée (article sur un bon en cours…) : il n'a rien à faire dans la corbeille.
      await removeFromTrash(String(articleId)).catch(() => undefined);
      throw error;
    });
    // La fiche telle qu'elle était à l'instant du retrait (une vente a pu passer entre-temps).
    await addToTrash(removed.kept, actorName());
    // Il sort aussi des arrivages à venir : on n'attend plus un produit qui n'existe plus.
    const arrivals = pricing.transports.filter((t) => t.expected && (t.items ?? []).some((item) => item.articleId === articleId));
    if (arrivals.length > 0) await savePricing({ ...pricing, transports: pricing.transports.map((t) => (t.expected ? { ...t, items: (t.items ?? []).filter((item) => item.articleId !== articleId) } : t)) });
    // Sa photo est gardée elle aussi : elle revient avec lui s'il est remis dans le stock.
    journalNote(`Produit retiré du stock et mis à la corbeille (il en restait ${removed.stock} en stock)`, removed.label, "/stock");
    return { label: removed.label, stock: removed.stock, arrivals: arrivals.map((t) => t.number) };
  });
}

/** Remet dans le stock un article de la corbeille, tel qu'il était (même fiche, même quantité, même photo). */
export async function restoreArticle(articleId: string) {
  return run(async () => {
    const article = await trashed(String(articleId));
    if (!article) throw new UserError("Cet article n'est plus dans la corbeille.");
    const label = await mutate((db) => {
      if (db.articles.some((a) => a.id === article.id)) return tag(article);
      const twin = article.reference ? db.articles.find((a) => a.reference.toLowerCase() === article.reference.toLowerCase()) : undefined;
      if (twin) throw new UserError(`Un autre produit du stock porte déjà la référence ${article.reference} (« ${twin.name} »). Changez sa référence ou supprimez-le avant de remettre celui-ci.`);
      db.articles.push(structuredClone(article));
      allocate(db, [article.id]);
      journalNote(`Produit remis dans le stock depuis la corbeille (${article.stock} en stock)`, tag(article), "/stock");
      return tag(article);
    });
    await removeFromTrash(article.id);
    return { label };
  });
}

/** Ajoute une taille (ou une couleur) à un modèle, à partir d'une de ses versions déjà en stock. */
export async function addSize(articleId: string, input: { dimensions: string; color: string; price: number; stock: number }) {
  return run(() =>
    mutate((db) => {
      const base = db.articles.find((a) => a.id === articleId);
      if (!base) throw new UserError("Article introuvable.");
      const article = makeSize(db, base, input);
      allocate(db);
      journalNote(`Taille ou couleur ajoutée : ${article.stock} en stock, vendue ${euros(article.price)}`, tag(article), "/stock");
      return { id: article.id };
    }),
  );
}

export async function updateArticle(articleId: string, input: ArticleInput, variants: VariantInput[] = []) {
  return run(async () => {
    const { saleCoefficient } = await getPricing();
    return mutate((db) => {
      const article = db.articles.find((a) => a.id === articleId);
      if (!article) throw new UserError("Article introuvable.");
      const before = { price: article.price, cost: article.cost };
      // Les bons déjà émis gardent la désignation et le prix du jour de la commande.
      // Seuls les champs envoyés sont modifiés : un formulaire qui ne connaît pas la douane, le transport numéroté
      // ou les postes de coût ne doit pas les remettre à zéro.
      Object.assign(article, articleFields(db, { ...article, ...input }, articleId));
      // Le prix de vente suit le prix d'achat tant qu'il n'a pas été fixé à la main (dans ce formulaire ou avant).
      if (article.price === before.price || article.price <= 0) article.price = priceAfterCost(article.price, before.cost, article.cost, saleCoefficient);
      const added = makeVariants(db, article, variants);
      journalNote(`Fiche produit modifiée${article.price !== before.price ? ` · prix de vente ${euros(before.price)} → ${euros(article.price)}` : ""}${article.cost !== before.cost ? ` · prix d'achat ${euros(before.cost)} → ${euros(article.cost)}` : ""}${added.length ? ` · ${added.length} version${added.length > 1 ? "s" : ""} ajoutée${added.length > 1 ? "s" : ""}` : ""}`, tag(article), "/stock");
      return { id: article.id, variants: added.map((a) => a.id) };
    });
  });
}

/** Des pièces arrivent : elles soldent d'autant la commande en cours chez le fournisseur. */
function received(article: Article, quantity: number) {
  if (!article.onOrder) return;
  article.onOrder = Math.max(0, article.onOrder - quantity);
  if (!article.onOrder) article.onOrderAt = "";
}

/**
 * Note que ces pièces ont été commandées au fournisseur : elles sortent de la liste « à commander » jusqu'à leur arrivée.
 * Avec `arrival`, elles sont rangées dans un arrivage à venir (existant, ou créé d'après sa date) : c'est sa réception
 * qui les fera entrer en stock, et son coût sera réparti entre elles.
 */
export async function orderFromSupplier(items: { articleId: string; quantity: number }[], arrival?: { transportId?: string; date?: string; name?: string; cost?: number }) {
  return run(async () => {
    if (!Array.isArray(items) || items.length === 0 || items.length > 500) throw new UserError("Aucun article à commander.");
    const db = await loadDb();
    const wanted = items.map((item) => {
      const article = db.articles.find((a) => a.id === item.articleId);
      if (!article) throw new UserError("Article introuvable.");
      const quantity = Math.trunc(Number(item.quantity));
      if (!Number.isFinite(quantity) || quantity < 1 || quantity > 9999) throw new UserError(`Quantité invalide pour ${article.name}.`);
      return { articleId: article.id, quantity };
    });
    if (arrival) {
      const pricing = await getPricing();
      let target = arrival.transportId ? pricing.transports.find((t) => t.id === arrival.transportId && t.expected) : undefined;
      if (arrival.transportId && !target) throw new UserError("Cet arrivage n'existe plus ou est déjà arrivé.");
      if (!target) {
        if (!isDate(arrival.date)) throw new UserError("Indiquez la date prévue de l'arrivage.");
        const number = clean(arrival.name, 40) || `Arrivage ${frDate(arrival.date)}`;
        // Même nom = même arrivage : on complète celui qui est déjà prévu plutôt que d'en créer un deuxième.
        const same = pricing.transports.find((t) => t.number.toLowerCase() === number.toLowerCase());
        if (same && !same.expected) throw new UserError(`« ${number} » est déjà arrivé : donnez un autre nom à cet arrivage.`);
        target = same ?? { id: `t${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, number, date: arrival.date, cost: parsePrice(arrival.cost ?? 0, "Coût du transport"), note: "", expected: true, items: [] };
      }
      // Les pièces s'ajoutent à celles déjà prévues dans ce camion pour le même produit.
      const list = [...(target.items ?? [])];
      for (const item of wanted) {
        const line = list.find((l) => l.articleId === item.articleId);
        if (line) line.qty += item.quantity;
        else list.push({ articleId: item.articleId, qty: item.quantity });
      }
      const updated = { ...target, items: list };
      await savePricing({ ...pricing, transports: [...pricing.transports.filter((t) => t.id !== updated.id), updated] });
      journalNote(`Commande au fournisseur : ${wanted.reduce((t, item) => t + item.quantity, 0)} pièce(s) rangée(s) dans cet arrivage`, updated.number, "/stock/transports");
      return undefined;
    }
    return mutate((live) => {
      for (const item of wanted) {
        const article = live.articles.find((a) => a.id === item.articleId);
        if (!article) continue;
        article.onOrder = (article.onOrder || 0) + item.quantity;
        article.onOrderAt = parisToday();
        journalNote(`Noté « commandé au fournisseur » : ${item.quantity} pièce${item.quantity > 1 ? "s" : ""}`, tag(article), "/stock/commander");
      }
      return undefined;
    });
  });
}

/** Annule la commande en cours chez le fournisseur : l'article revient dans la liste « à commander » si des clients l'attendent. */
export async function cancelSupplierOrder(articleId: string) {
  return run(() =>
    mutate((db) => {
      const article = db.articles.find((a) => a.id === articleId);
      if (!article) throw new UserError("Article introuvable.");
      article.onOrder = 0;
      article.onOrderAt = "";
      journalNote("Commande au fournisseur annulée", tag(article), "/stock/commander");
      return undefined;
    }),
  );
}

/** Entrée (quantité positive) ou correction (quantité négative) de stock. */
export async function adjustStock(articleId: string, delta: number) {
  return run(() =>
    mutate((db) => {
      const article = db.articles.find((a) => a.id === articleId);
      if (!article) throw new UserError("Article introuvable.");
      const change = Math.trunc(Number(delta));
      if (!Number.isFinite(change) || change === 0) throw new UserError("Quantité invalide.");
      if (article.stock + change < 0) throw new UserError(`Stock insuffisant : il reste ${article.stock} en disponible.`);
      journalNote(`${change > 0 ? "Entrée" : "Sortie"} de stock : ${change > 0 ? "+" : "−"}${Math.abs(change)} (stock ${article.stock} → ${article.stock + change})`, tag(article), "/stock");
      article.stock += change;
      if (change > 0) {
        received(article, change);
        allocate(db, [article.id]);
      }
      return undefined;
    }),
  );
}

/** Photo d'un produit : `dataUrl` est l'image réduite par le navigateur ; vide = retirer la photo. */
export async function setArticlePhoto(articleId: string, dataUrl: string) {
  return run(async () => {
    try {
      if (dataUrl) await savePhoto(String(articleId), dataUrl);
      else await removePhoto(String(articleId));
    } catch (error) {
      if (error instanceof StoreError) throw error;
      throw new UserError("Photo illisible ou trop lourde. Essayez avec une autre image.");
    }
  });
}

/** Inventaire : fixe la quantité réellement disponible d'un article (comptage en magasin). */
export async function setStock(articleId: string, quantity: number) {
  return run(() =>
    mutate((db) => {
      const article = db.articles.find((a) => a.id === articleId);
      if (!article) throw new UserError("Article introuvable.");
      const value = Math.trunc(Number(quantity));
      if (!Number.isFinite(value) || value < 0 || value > 99999) throw new UserError("Quantité invalide.");
      if (value !== article.stock) journalNote(`Stock corrigé : ${article.stock} → ${value}`, tag(article), "/stock");
      const added = value > article.stock;
      if (added) received(article, value - article.stock);
      article.stock = value;
      // Ce qui vient d'être compté en plus sert d'abord les commandes en attente.
      if (added) allocate(db, [article.id]);
      return article.stock;
    }),
  );
}

/** Fixe le prix de vente d'un article (saisie rapide dans le tableau du stock). */
export async function setArticlePrice(articleId: string, price: number) {
  return run(() =>
    mutate((db) => {
      const article = db.articles.find((a) => a.id === articleId);
      if (!article) throw new UserError("Article introuvable.");
      const before = article.price;
      article.price = parsePrice(price, "Prix");
      if (article.price !== before) journalNote(`Prix de vente : ${euros(before)} → ${euros(article.price)}`, tag(article), "/stock");
      return undefined;
    }),
  );
}

/** Champs de coût modifiables un par un dans les tableaux. */
const COST_FIELDS = ["cost", "transport", "truckCost", "truckUnits", "customsRate", "customsFixed", "fees"] as const;
export type CostField = (typeof COST_FIELDS)[number];
/** Nom de chaque champ de coût, pour le journal. */
const COST_LABELS: Record<CostField, string> = { cost: "Prix d'achat", transport: "Frais de transport", truckCost: "Coût du camion", truckUnits: "Nombre d'articles du camion", customsRate: "Taux de douane", customsFixed: "Douane (montant fixe)", fees: "Frais" };

/** Fixe un élément du coût d'un article (0 = non renseigné) : achat, transport, camion, douane ou frais. */
export async function setArticleCost(articleId: string, field: CostField, amount: number) {
  return run(async () => {
    const { saleCoefficient } = await getPricing();
    return mutate((db) => {
      const article = db.articles.find((a) => a.id === articleId);
      if (!article) throw new UserError("Article introuvable.");
      if (!COST_FIELDS.includes(field)) throw new UserError("Champ inconnu.");
      if (field === "cost") {
        const oldCost = article.cost;
        article.cost = parsePrice(amount, "Prix d'achat");
        article.price = priceAfterCost(article.price, oldCost, article.cost, saleCoefficient);
      } else if (field === "transport") {
        // Un transport saisi à la main remplace la répartition d'un camion.
        article.transport = parsePrice(amount, "Frais de transport");
        article.truckCost = 0;
        article.truckUnits = 0;
        // Le produit sort aussi de son transport numéroté : sinon la part du camion continuerait de s'appliquer
        // et le montant saisi ici resterait sans effet.
        article.truckId = "";
        article.truckQty = 0;
      } else Object.assign(article, costFields({ ...article, [field]: amount }));
      journalNote(`${COST_LABELS[field]} mis à ${String(Number(amount) || 0).replace(".", ",")}`, tag(article), "/stock");
      return undefined;
    });
  });
}

export interface TransportInput {
  /** Absent = nouveau transport. */
  id?: string;
  number: string;
  date?: string;
  cost: number;
  note?: string;
  /** Produits livrés par ce transport, avec le nombre de pièces de chacun. */
  items?: { articleId: string; qty: number }[];
  /** true = `items` est la liste complète (les autres produits sont détachés) ; false = on ajoute à l'existant. */
  replace?: boolean;
  /** true = arrivage à venir (pas encore en stock). Absent = inchangé pour un transport existant, déjà arrivé pour un nouveau. */
  expected?: boolean;
}

/**
 * Crée ou modifie un transport (camion, conteneur) et y rattache des produits.
 * Son coût est ensuite réparti entre tous les articles qu'il contient : coût ÷ nombre total d'articles.
 */
export async function saveTransport(input: TransportInput) {
  return run(async () => {
    const pricing = await getPricing();
    const number = clean(input.number, 40);
    if (!number) throw new UserError("Donnez un numéro ou un nom à ce transport.");
    const cost = parsePrice(input.cost, "Coût du transport");
    const id = input.id && pricing.transports.some((t) => t.id === input.id) ? input.id : `t${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
    if (pricing.transports.some((t) => t.id !== id && t.number.toLowerCase() === number.toLowerCase())) throw new UserError(`Le numéro « ${number} » est déjà utilisé par un autre transport.`);
    const expected = input.expected ?? pricing.transports.find((t) => t.id === id)?.expected ?? false;
    const wantedItems = (input.items ?? []).filter((item) => item && typeof item.articleId === "string").map((item) => ({ articleId: item.articleId, qty: Math.min(999999, Math.max(1, Math.floor(Number(item.qty) || 1))) }));
    // Arrivage à venir : la liste des produits reste sur le transport (un produit peut être attendu dans plusieurs camions).
    const kept = input.replace ? [] : (pricing.transports.find((t) => t.id === id)?.items ?? []).filter((item) => !wantedItems.some((w) => w.articleId === item.articleId));
    const transport = { id, number, date: isDate(input.date) ? input.date : "", cost, note: clean(input.note, 200), ...(expected ? { expected: true, items: [...kept, ...wantedItems] } : {}) };
    await savePricing({ ...pricing, transports: [...pricing.transports.filter((t) => t.id !== id), transport] });
    if (input.items && !expected) {
      const wanted = new Map(input.items.filter((item) => item && typeof item.articleId === "string").map((item) => [item.articleId, Math.min(999999, Math.max(1, Math.floor(Number(item.qty) || 1)))]));
      await mutate((db) => {
        for (const article of db.articles) {
          const qty = wanted.get(article.id);
          if (qty !== undefined) {
            article.truckId = id;
            article.truckQty = qty;
          } else if (input.replace && article.truckId === id) {
            article.truckId = "";
            article.truckQty = 0;
          }
        }
      });
    }
    return id;
  });
}

/**
 * L'arrivage est là : chaque pièce qu'il contient entre en stock (et sert d'abord les commandes clients en attente),
 * puis le transport devient un transport arrivé comme les autres. Son coût reste réparti de la même façon.
 * `location` (« portet » ou « mirail ») : local où la marchandise est déchargée, noté sur chaque produit.
 */
export async function receiveTransport(transportId: string, location = "") {
  return run(async () => {
    const pricing = await getPricing();
    const transport = pricing.transports.find((t) => t.id === transportId);
    if (!transport) throw new UserError("Transport introuvable.");
    if (!transport.expected) throw new UserError("Cet arrivage a déjà été entré en stock.");
    const items = transport.items ?? [];
    if (items.length === 0) throw new UserError("Cet arrivage est vide : ajoutez d'abord ses produits.");
    const pieces = await mutate((db) => {
      let total = 0;
      for (const item of items) {
        const article = db.articles.find((a) => a.id === item.articleId);
        if (!article) continue;
        const quantity = Math.max(1, item.qty);
        article.stock += quantity;
        received(article, quantity);
        // Le produit est maintenant rattaché à ce camion : c'est lui qui porte sa part de transport.
        article.truckId = transportId;
        article.truckQty = quantity;
        // Local d'arrivée : un produit déjà rangé dans l'autre local est maintenant présent dans les deux.
        if (location === "portet" || location === "mirail") article.location = !article.location || article.location === location ? location : "both";
        total += quantity;
      }
      if (total > 0) allocate(db, items.map((item) => item.articleId));
      return total;
    });
    await savePricing({ ...pricing, transports: pricing.transports.map((t) => (t.id === transportId ? { id: t.id, number: t.number, date: t.date || parisToday(), cost: t.cost, note: t.note } : t)) });
    journalNote(`Arrivage entré en stock : ${pieces} pièce${pieces > 1 ? "s" : ""}`, transport.number, "/stock/transports");
    return pieces;
  });
}

export interface ArrivalCheck {
  /** Pièces réellement reçues, produit par produit. Un produit absent de la liste n'est pas arrivé. */
  received: { articleId: string; qty: number }[];
  /** Local où la marchandise est déchargée : « portet » ou « mirail » (facultatif). */
  location?: string;
  /** Pièces manquantes : « keep » = elles restent attendues dans un nouvel arrivage, « drop » = on ne les attend plus. */
  missing?: "keep" | "drop";
  /** Nouvelle date prévue pour les pièces manquantes (facultative). */
  missingDate?: string;
}

/**
 * Contrôle d'un arrivage : on entre en stock ce qui est vraiment arrivé, produit par produit (les commandes clients en
 * attente sont servies d'abord). Ce qui manque reste attendu dans un nouvel arrivage « … · reste », ou n'est plus attendu.
 * Le transport lui-même devient un transport arrivé : son coût est réparti sur les pièces reçues.
 */
export async function checkInTransport(transportId: string, check: ArrivalCheck) {
  return run(async () => {
    const pricing = await getPricing();
    const transport = pricing.transports.find((t) => t.id === transportId);
    if (!transport) throw new UserError("Transport introuvable.");
    if (!transport.expected) throw new UserError("Cet arrivage a déjà été entré en stock.");
    const items = transport.items ?? [];
    if (items.length === 0) throw new UserError("Cet arrivage est vide : ajoutez d'abord ses produits.");
    const got = new Map<string, number>();
    for (const line of Array.isArray(check?.received) ? check.received : []) {
      if (!line || typeof line.articleId !== "string") continue;
      const qty = Math.floor(Number(line.qty));
      if (!Number.isFinite(qty) || qty < 0 || qty > 9999) throw new UserError("Quantité reçue invalide.");
      got.set(line.articleId, qty);
    }
    const location = check.location === "portet" || check.location === "mirail" ? check.location : "";
    const expectedPieces = items.reduce((total, item) => total + item.qty, 0);
    // Tout se passe dans une seule écriture du stock : rien n'entre si aucune pièce n'est reçue.
    const { pieces, missing } = await mutate((db) => {
      let total = 0;
      const rest: { articleId: string; qty: number }[] = [];
      for (const item of items) {
        const article = db.articles.find((a) => a.id === item.articleId);
        if (!article) continue;
        const quantity = got.get(item.articleId) ?? 0;
        if (quantity < item.qty) rest.push({ articleId: item.articleId, qty: item.qty - quantity });
        if (quantity === 0) continue;
        article.stock += quantity;
        received(article, quantity);
        // Le produit est maintenant rattaché à ce camion : c'est lui qui porte sa part de transport.
        article.truckId = transportId;
        article.truckQty = quantity;
        // Local d'arrivée : un produit déjà rangé dans l'autre local est maintenant présent dans les deux.
        if (location) article.location = !article.location || article.location === location ? location : "both";
        total += quantity;
      }
      if (total === 0) throw new UserError("Aucune pièce reçue : si le camion n'est pas arrivé, reportez plutôt sa date.");
      allocate(db, items.filter((item) => (got.get(item.articleId) ?? 0) > 0).map((item) => item.articleId));
      return { pieces: total, missing: rest };
    });
    const lacking = missing.reduce((total, item) => total + item.qty, 0);
    const kept = lacking > 0 && check.missing !== "drop";
    // Trace du contrôle, gardée sur le transport.
    const report = `Contrôlé le ${frDate(parisToday())} : ${pieces} reçue${pieces > 1 ? "s" : ""} sur ${expectedPieces}${lacking ? `, ${lacking} manquante${lacking > 1 ? "s" : ""}${kept ? " (toujours attendues)" : " (plus attendues)"}` : ""}`;
    const transports = pricing.transports.map((t) => (t.id === transportId ? { id: t.id, number: t.number, date: t.date || parisToday(), cost: t.cost, note: [t.note, report].filter(Boolean).join(" · ").slice(0, 200) } : t));
    if (kept) {
      // Les pièces manquantes restent attendues, dans un arrivage à part (sans coût : le camion est déjà compté).
      const base = `${transport.number.slice(0, 30)} · reste`;
      let number = base;
      for (let n = 2; transports.some((t) => t.number.toLowerCase() === number.toLowerCase()); n += 1) number = `${base} ${n}`;
      transports.push({ id: `t${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, number, date: isDate(check.missingDate) ? check.missingDate : "", cost: 0, note: `Pièces manquantes de « ${transport.number} »`.slice(0, 200), expected: true, items: missing });
    }
    await savePricing({ ...pricing, transports });
    journalNote(`Arrivage contrôlé et entré en stock : ${pieces} pièce${pieces > 1 ? "s" : ""} reçue${pieces > 1 ? "s" : ""}${lacking ? `, ${lacking} manquante${lacking > 1 ? "s" : ""}` : ""}`, transport.number, "/stock/transports");
    return { pieces, missing: lacking, kept };
  });
}

/**
 * Arrivée validée par erreur : les pièces de ce transport ressortent du stock et l'arrivage redevient « à venir »,
 * avec le même contenu. Si des pièces avaient été réservées à des commandes clients, ces lignes repassent en attente
 * (les commandes les plus récentes d'abord). Renvoie le nombre de pièces ressorties, et celles introuvables en stock.
 */
export async function undoTransportArrival(transportId: string) {
  return run(async () => {
    const pricing = await getPricing();
    const transport = pricing.transports.find((t) => t.id === transportId);
    if (!transport) throw new UserError("Transport introuvable.");
    if (transport.expected) throw new UserError("Cet arrivage n'est pas encore entré en stock : rien à annuler.");
    const { items, pieces, short } = await mutate((db) => {
      const linked = db.articles.filter((article) => article.truckId === transportId);
      if (linked.length === 0) throw new UserError("Aucun produit n'est rattaché à ce transport : rien à annuler.");
      const recent = db.orders.filter((o) => o.status === "active").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const list: { articleId: string; qty: number }[] = [];
      let total = 0;
      let lacking = 0;
      for (const article of linked) {
        const quantity = Math.max(1, article.truckQty);
        // Pas assez de stock libre : les pièces sont réservées à des clients, leurs lignes repassent en attente.
        for (const order of recent) {
          if (article.stock >= quantity) break;
          for (const line of order.lines) {
            if (article.stock >= quantity) break;
            if (line.articleId !== article.id || !line.reserved || line.expo) continue;
            line.reserved = false;
            article.stock += line.quantity;
            log(order, `Arrivage « ${transport.number} » annulé : ${line.quantity} × ${line.name} de nouveau en attente`);
          }
        }
        const removed = Math.min(quantity, article.stock);
        article.stock -= removed;
        total += removed;
        lacking += quantity - removed;
        article.truckId = "";
        article.truckQty = 0;
        list.push({ articleId: article.id, qty: quantity });
      }
      // Les pièces libérées en trop (ligne plus grosse que le besoin) resservent les commandes les plus anciennes.
      allocate(db);
      return { items: list, pieces: total, short: lacking };
    });
    // La trace « Contrôlé le … » n'a plus lieu d'être.
    const note = transport.note.split(" · ").filter((part) => !part.startsWith("Contrôlé le ")).join(" · ");
    await savePricing({ ...pricing, transports: pricing.transports.map((t) => (t.id === transportId ? { ...t, note, expected: true, items } : t)) });
    journalNote(`Arrivée annulée : ${pieces} pièce${pieces > 1 ? "s" : ""} retirée${pieces > 1 ? "s" : ""} du stock`, transport.number, "/stock/transports");
    return { pieces, short };
  });
}

/** L'arrivage n'est pas encore là : nouvelle date prévue (le rappel reviendra ce jour-là). */
export async function postponeTransport(transportId: string, date: string) {
  return run(async () => {
    const pricing = await getPricing();
    if (!pricing.transports.some((t) => t.id === transportId && t.expected)) throw new UserError("Cet arrivage n'existe plus ou est déjà arrivé.");
    if (!isDate(date)) throw new UserError("Choisissez la nouvelle date d'arrivée.");
    await savePricing({ ...pricing, transports: pricing.transports.map((t) => (t.id === transportId ? { ...t, date } : t)) });
    journalNote(`Arrivage reporté au ${frDate(date)}`, pricing.transports.find((t) => t.id === transportId)?.number ?? "", "/stock/transports");
    return undefined;
  });
}

/** Supprime un transport : ses produits sont détachés et retrouvent leur transport saisi à la main, s'il y en a un. */
export async function deleteTransport(transportId: string) {
  return run(async () => {
    const pricing = await getPricing();
    if (!pricing.transports.some((t) => t.id === transportId)) throw new UserError("Transport introuvable.");
    await mutate((db) => {
      for (const article of db.articles) {
        if (article.truckId !== transportId) continue;
        article.truckId = "";
        article.truckQty = 0;
      }
    });
    await savePricing({ ...pricing, transports: pricing.transports.filter((t) => t.id !== transportId) });
    journalNote("Transport supprimé", pricing.transports.find((t) => t.id === transportId)?.number ?? "", "/stock/transports");
    return undefined;
  });
}

/** Rattache un produit à un transport (avec sa quantité), ou le détache (transportId vide). */
export async function setArticleTransport(articleId: string, transportId: string, qty: number) {
  return run(async () => {
    const pricing = await getPricing();
    const transport = transportId ? pricing.transports.find((t) => t.id === transportId) : undefined;
    if (transportId && !transport) throw new UserError("Transport introuvable.");
    // Arrivage à venir : le produit entre dans la liste du camion, sa fiche ne change pas avant la réception.
    if (transport?.expected) return arrivalItem(pricing, transport.id, articleId, qty);
    return mutate((db) => {
      const article = db.articles.find((a) => a.id === articleId);
      if (!article) throw new UserError("Article introuvable.");
      article.truckId = transportId;
      article.truckQty = transportId ? Math.min(999999, Math.max(1, Math.floor(Number(qty) || 1))) : 0;
      return undefined;
    });
  });
}

/** Fixe le nombre de pièces d'un produit dans un arrivage à venir (0 = le retirer de la liste). */
async function arrivalItem(pricing: Awaited<ReturnType<typeof getPricing>>, transportId: string, articleId: string, qty: number) {
  if (!(await loadDb()).articles.some((a) => a.id === articleId)) throw new UserError("Article introuvable.");
  const quantity = Math.min(999999, Math.max(0, Math.floor(Number(qty) || 0)));
  await savePricing({
    ...pricing,
    transports: pricing.transports.map((t) => (t.id === transportId ? { ...t, items: [...(t.items ?? []).filter((item) => item.articleId !== articleId), ...(quantity > 0 ? [{ articleId, qty: quantity }] : [])] } : t)),
  });
  return undefined;
}

/** Ajoute, modifie ou retire (quantité 0) un produit dans un arrivage à venir. */
export async function setArrivalItem(transportId: string, articleId: string, qty: number) {
  return run(async () => {
    const pricing = await getPricing();
    if (!pricing.transports.some((t) => t.id === transportId && t.expected)) throw new UserError("Cet arrivage n'existe plus ou est déjà arrivé.");
    return arrivalItem(pricing, transportId, articleId, qty);
  });
}

export type BulkField = "price" | "cost" | "transport" | "customsRate" | "customsFixed" | "fees" | "supplier" | "category" | `extra:${string}`;
/** fixer = donner la valeur ; pourcent = augmenter (ou baisser, si négatif) de x % ; coefficient = prix de vente TTC = coût de revient × coefficient. */
export type BulkMode = "fixer" | "pourcent" | "coefficient";

/**
 * Modifie la même information sur plusieurs produits à la fois (cochés dans « Coûts & marges »).
 * Renvoie le nombre de produits réellement modifiés.
 */
export async function bulkUpdateArticles(articleIds: string[], field: BulkField, value: string | number, mode: BulkMode = "fixer") {
  return run(async () => {
    if (!Array.isArray(articleIds) || articleIds.length === 0) throw new UserError("Aucun produit coché.");
    const ids = new Set(articleIds.slice(0, 5000));
    const pricing = await getPricing();
    const amount = Number(String(value).replace(/\s/g, "").replace(",", "."));
    const textFields = field === "supplier" || field === "category";
    if (!textFields && !Number.isFinite(amount)) throw new UserError("Valeur invalide.");
    if (mode === "coefficient" && field !== "price") throw new UserError("Le coefficient ne s'applique qu'au prix de vente.");
    if (mode === "coefficient" && (amount <= 0 || amount > 100)) throw new UserError("Coefficient invalide.");
    if (mode === "pourcent" && (textFields || amount < -95 || amount > 1000)) throw new UserError("Pourcentage invalide.");
    if (mode === "fixer" && !textFields && amount < 0) throw new UserError("La valeur ne peut pas être négative.");
    const extraId = field.startsWith("extra:") ? field.slice(6) : "";
    if (extraId && !pricing.costItems.some((item) => item.id === extraId)) throw new UserError("Poste de coût introuvable.");
    return mutate((db) => {
      const resolved = new Map(withTransports(db.articles, pricing.transports).map((article) => [article.id, article]));
      let updated = 0;
      for (const article of db.articles) {
        if (!ids.has(article.id)) continue;
        if (field === "supplier") article.supplier = clean(value, 80);
        else if (field === "category") article.category = clean(value, 60);
        else if (extraId) article.extras = costFields({ ...article, extras: { ...article.extras, [extraId]: amount } }).extras;
        else if (field === "price" && mode === "coefficient") {
          // Prix de vente TTC = coût de revient HT × coefficient ; un produit sans coût connu est laissé tel quel.
          const cost = landedCost(resolved.get(article.id) ?? article, pricing.costItems);
          if (cost <= 0) continue;
          article.price = round2(cost * amount);
        } else {
          const key = field as "price" | "cost" | "transport" | "customsRate" | "customsFixed" | "fees";
          const next = mode === "pourcent" ? round2(article[key] * (1 + amount / 100)) : amount;
          // Une hausse en pourcentage n'a pas de sens sur une valeur encore vide.
          if (mode === "pourcent" && article[key] <= 0) continue;
          if (key === "price") article.price = parsePrice(next, "Prix de vente");
          else if (key === "cost") {
            const oldCost = article.cost;
            article.cost = parsePrice(next, "Prix d'achat");
            article.price = priceAfterCost(article.price, oldCost, article.cost, pricing.saleCoefficient);
          }
          else if (key === "transport") {
            article.transport = parsePrice(next, "Transport");
            article.truckCost = 0;
            article.truckUnits = 0;
            article.truckId = "";
            article.truckQty = 0;
          } else Object.assign(article, costFields({ ...article, [key]: next }));
        }
        updated += 1;
      }
      if (updated > 0) journalNote(`Modification groupée de ${updated} produit${updated > 1 ? "s" : ""} (${String(field)} : ${String(value).slice(0, 60)})`, "Stock", "/stock");
      return updated;
    });
  });
}

/** Range des produits dans une catégorie (bouton « Ranger » de l'analyse du stock). */
export async function fileArticles(articleIds: string[], category: string) {
  return run(() =>
    mutate((db) => {
      const target = clean(category, 60);
      if (!target) throw new UserError("Choisissez une catégorie.");
      if (!Array.isArray(articleIds) || articleIds.length === 0) throw new UserError("Aucun produit à ranger.");
      const ids = new Set(articleIds.slice(0, 5000).map(String));
      const moved = db.articles.filter((article) => ids.has(article.id) && article.category !== target);
      for (const article of moved) article.category = target;
      if (moved.length === 1) journalNote(`Rangé dans « ${target} »`, tag(moved[0]), "/stock");
      else if (moved.length > 1) journalNote(`${moved.length} produits rangés dans « ${target} » : ${moved.slice(0, 6).map((a) => a.name).join(", ")}${moved.length > 6 ? "…" : ""}`, "Stock", "/stock");
      return moved.length;
    }),
  );
}

/** Applique des prix de vente calculés (onglet PVC) à plusieurs produits d'un coup. */
export async function applyPrices(prices: { id: string; price: number }[]) {
  return run(() =>
    mutate((db) => {
      if (!Array.isArray(prices) || prices.length === 0) throw new UserError("Aucun prix à appliquer.");
      let updated = 0;
      for (const item of prices.slice(0, 5000)) {
        const article = db.articles.find((a) => a.id === item?.id);
        if (!article) continue;
        const price = parsePrice(item.price, `Prix de « ${article.name} »`);
        if (price <= 0) continue;
        article.price = price;
        updated += 1;
      }
      if (updated > 0) journalNote(`Prix de vente appliqués à ${updated} produit${updated > 1 ? "s" : ""}`, "Stock", "/stock");
      return updated;
    }),
  );
}

/** Enregistre les charges fixes et les réglages du calcul des prix (les postes de coût ne sont pas touchés ici). */
export async function saveCharges(settings: unknown) {
  return run(async () => {
    const current = await getPricing();
    const saved = await savePricing({ ...(settings as object), costItems: current.costItems, transports: current.transports });
    journalNote("Charges et réglages de prix du magasin modifiés", "Charges du magasin", "/stock/charges");
    return saved;
  });
}

/** Enregistre la liste des postes de coût du magasin (emballage, commission, SAV…). */
export async function saveCostItems(costItems: unknown) {
  return run(async () => {
    const saved = (await savePricing({ ...(await getPricing()), costItems })).costItems;
    journalNote("Postes de coût du magasin modifiés", "Coûts & marges", "/stock/couts");
    return saved;
  });
}

export interface ImportedArticle {
  reference: string;
  name: string;
  category: string;
  dimensions: string;
  color: string;
  /** null = le fichier ne donne pas l'information : on ne touche pas à la valeur existante. */
  price: number | null;
  cost?: number | null;
  transport?: number | null;
  supplier?: string;
  stock: number | null;
  /** Dépôt (« portet », « mirail », « both ») ; vide ou absent = on ne touche pas au dépôt existant. */
  location?: string;
}

/**
 * Import d'un fichier de produits. Un produit déjà connu (même référence) est mis à jour, les autres sont créés.
 * `defaultStock` : quantité donnée aux nouveaux produits quand le fichier n'a pas de colonne de stock.
 */
export async function importArticles(rows: ImportedArticle[], defaultStock: number) {
  return run(async () => {
    const { saleCoefficient } = await getPricing();
    return mutate((db) => {
      if (!Array.isArray(rows) || rows.length === 0) throw new UserError("Le fichier ne contient aucun produit.");
      if (rows.length > 3000) throw new UserError("Fichier trop volumineux (3 000 produits maximum par import).");
      const initial = Math.min(99999, Math.max(0, Math.trunc(Number(defaultStock)) || 0));
      const quantity = (value: unknown) => Math.min(99999, Math.max(0, Math.trunc(Number(value)) || 0));
      const byReference = new Map(db.articles.filter((a) => a.reference).map((a) => [a.reference.toLowerCase(), a]));
      let created = 0, updated = 0, restocked = false;
      rows.forEach((row, index) => {
        const name = clean(row?.name, 120);
        if (!name) throw new UserError(`Ligne ${index + 2} : le nom du produit est vide.`);
        const reference = clean(row.reference, 120);
        const price = row.price === null || row.price === undefined ? null : parsePrice(row.price, `Ligne ${index + 2} : prix`);
        const cost = row.cost === null || row.cost === undefined ? null : parsePrice(row.cost, `Ligne ${index + 2} : prix d'achat`);
        const transport = row.transport === null || row.transport === undefined ? null : parsePrice(row.transport, `Ligne ${index + 2} : transport`);
        const existing = reference ? byReference.get(reference.toLowerCase()) : undefined;
        if (existing) {
          existing.name = name;
          existing.category = clean(row.category, 60);
          existing.dimensions = clean(row.dimensions, 80);
          existing.color = clean(row.color, 80);
          if (price !== null && price > 0) existing.price = price;
          if (cost !== null && cost > 0) {
            const oldCost = existing.cost;
            existing.cost = cost;
            existing.price = priceAfterCost(existing.price, oldCost, cost, saleCoefficient);
          }
          if (transport !== null) existing.transport = transport;
          if (clean(row.supplier, 80)) existing.supplier = clean(row.supplier, 80);
          // Dépôt lu dans le fichier (« Inventaire Portet ») : un produit déjà noté dans l'autre dépôt est dans les deux.
          const place = LOCATIONS[String(row.location ?? "")] ? String(row.location) : "";
          if (place) existing.location = existing.location && existing.location !== place ? "both" : place;
          if (row.stock !== null && row.stock !== undefined) {
            const next = quantity(row.stock);
            restocked ||= next > existing.stock;
            existing.stock = next;
          }
          updated += 1;
        } else {
          const article = makeArticle(db, { name, reference, category: row.category, dimensions: row.dimensions, color: row.color, price: price ?? 0, cost: cost ?? 0, transport: transport ?? 0, supplier: row.supplier, location: row.location, stock: row.stock === null || row.stock === undefined ? initial : quantity(row.stock) });
          article.price = priceAfterCost(article.price, 0, article.cost, saleCoefficient);
          if (reference) byReference.set(reference.toLowerCase(), article);
          restocked ||= article.stock > 0;
          created += 1;
        }
      });
      if (restocked) allocate(db);
      journalNote(`Import de produits : ${created} créé${created > 1 ? "s" : ""}, ${updated} mis à jour`, "Stock", "/stock");
      return { created, updated };
    });
  });
}

/**
 * Import d'un inventaire fournisseur. Chaque ligne met à jour le produit qui lui correspond avec certitude
 * (même référence, ou un seul produit du catalogue identique), sinon crée un nouveau produit.
 * Les quantités du fichier remplacent le stock disponible ; les prix existants ne sont jamais touchés.
 */
export async function importInventory(lines: InventoryLine[]) {
  return run(() =>
    mutate((db) => {
      if (!Array.isArray(lines) || lines.length === 0) throw new UserError("Le fichier ne contient aucun produit.");
      if (lines.length > 3000) throw new UserError("Fichier trop volumineux (3 000 lignes maximum par import).");
      const quantity = (value: unknown) => Math.min(99999, Math.max(0, Math.trunc(Number(value)) || 0));
      // Rien de ce qui vient du navigateur n'est repris tel quel.
      const safe: InventoryLine[] = lines.map((line, index) => {
        const name = clean(line?.name, 120);
        const reference = clean(line?.reference, 120);
        if (!name || !reference.startsWith("DS-INV-")) throw new UserError(`Ligne ${index + 1} : produit illisible.`);
        const stock = quantity(line.stock);
        return { row: quantity(line.row), raw: { model: "", code: "", color: "", type: "", supplier: "" }, name, category: clean(line.category, 60), dimensions: clean(line.dimensions, 80), orientation: clean(line.orientation, 12).toUpperCase(), fabric: clean(line.fabric, 40), colorCode: clean(line.colorCode, 20), color: clean(line.color, 80), supplier: clean(line.supplier, 80), showroom: Math.min(stock, quantity(line.showroom)), stock, reference, notes: [] };
      });
      // Deux lignes pour le même produit : leurs quantités s'additionnent.
      const merged = new Map<string, InventoryLine>();
      for (const line of safe) {
        const first = merged.get(line.reference);
        if (first) {
          first.stock += line.stock;
          first.showroom += line.showroom;
        } else merged.set(line.reference, line);
      }
      const unique = [...merged.values()];
      const matches = matchInventory(unique, db.articles);
      let created = 0, updated = 0;
      unique.forEach((line, index) => {
        const existing = matches[index] ? db.articles.find((a) => a.id === matches[index]) : undefined;
        if (existing) {
          existing.supplier = line.supplier || existing.supplier;
          existing.fabric = line.fabric || existing.fabric;
          existing.colorCode = line.colorCode || existing.colorCode;
          existing.orientation = line.orientation || existing.orientation;
          // Le catalogue disait seulement « Angle » ou « 02 » : l'inventaire précise le côté et le tissu.
          if (line.dimensions && (!existing.dimensions || existing.dimensions === "Angle")) existing.dimensions = line.dimensions;
          if (line.color && (!existing.color || /^\d+$/.test(existing.color))) existing.color = line.color;
          existing.stock = line.stock;
          existing.showroom = line.showroom;
          updated += 1;
        } else {
          makeArticle(db, { name: line.name, reference: line.reference, category: line.category, dimensions: line.dimensions, color: line.color, price: 0, supplier: line.supplier, fabric: line.fabric, colorCode: line.colorCode, orientation: line.orientation, showroom: line.showroom, stock: line.stock });
          created += 1;
        }
      });
      allocate(db);
      journalNote(`Import d'inventaire : ${created} créé${created > 1 ? "s" : ""}, ${updated} mis à jour`, "Stock", "/stock");
      return { created, updated };
    }),
  );
}

/* ───────────────────────── Commandes ───────────────────────── */

/** Recherche les coordonnées d'une adresse. Facultatif : un échec ne doit jamais faire échouer la commande. */
async function locate(orderId: string) {
  try {
    await locateOrder(orderId);
  } catch (error) {
    console.error("[commandes] géolocalisation :", error instanceof Error ? error.message : error);
  }
}

async function locateOrder(orderId: string) {
  const db = await loadDb();
  const order = db.orders.find((o) => o.id === orderId);
  // Pas d'adresse (elle est facultative) : rien à chercher. Elle sera placée sur la carte quand elle sera complétée.
  if (!order || order.geo || order.geoFailed || isPickup(order) || !fullAddress(order)) return;
  // Une panne du service de carte lève une erreur ici : l'adresse n'est pas marquée « introuvable » et sera recherchée de nouveau.
  const geo = await findAddress(fullAddress(order));
  await mutate((fresh) => {
    const target = fresh.orders.find((o) => o.id === orderId);
    if (!target) return;
    if (geo) target.geo = geo;
    else target.geoFailed = true; // adresse introuvable : on ne réessaiera pas à chaque ouverture
  });
}

export async function createOrder(input: OrderInput) {
  return run(async () => {
    const scope = await currentScope();
    // Les postes de coût du magasin entrent dans le coût de revient figé sur chaque ligne du bon.
    const pricing = await getPricing().catch(() => null);
    // Ancienne fiche saisie après coup : le bon (et la facture créée avec) porte la date d'origine, comme avec « Modifier la date ».
    const bonDate = input.bonDate && input.bonDate !== parisToday() ? input.bonDate : "";
    if (bonDate && !isDate(bonDate)) throw new UserError("Date du bon invalide.");
    if (bonDate > parisToday()) throw new UserError("La date du bon ne peut pas être dans le futur.");
    const { orderId, closed } = await mutate((db) => {
      const order = insertOrder(db, input, scope === "test" ? "TEST" : "BL", pricing?.costItems ?? [], pricing?.transports ?? []);
      // Facture demandée en même temps que le bon : son numéro est pris dans le même enregistrement.
      if (input.invoice) issueInvoice(db, order, invoicePrefix(scope));
      if (bonDate) {
        order.bonDate = bonDate;
        // Midi : la date reste la même quel que soit le fuseau horaire où elle est relue.
        if (order.invoice) order.invoice.at = new Date(`${bonDate}T12:00:00+01:00`).toISOString();
        log(order, `Ancienne fiche saisie après coup : bon${order.invoice ? " et facture" : ""} daté${order.invoice ? "s" : ""} du ${frDate(bonDate)}`);
      }
      // Une partie part tout de suite avec le client : les pièces emportées sont notées ligne par ligne.
      // Retrait : le reste est à retirer plus tard. Livraison (retrait direct d'un article) : le reste est livré.
      let everything = Boolean(input.immediatePickup);
      if (!everything && Array.isArray(input.pickedNow) && input.pickedNow.length > 0) {
        const pickup = isPickup(order);
        for (const entry of input.pickedNow) {
          const line = order.lines[Math.floor(Number(entry?.index))];
          const quantity = Math.floor(Number(entry?.quantity));
          // Un article à commander chez le fournisseur n'est pas là : il ne peut pas partir tout de suite.
          if (!line || line.toOrder || !Number.isFinite(quantity) || quantity <= 0) continue;
          line.handed = Math.min(line.quantity, quantity);
          if (!pickup) line.takenAway = line.handed;
        }
        const state = handover(order);
        if (pickup) {
          if (state.handed > 0 && state.rest === 0) everything = true;
          else if (state.handed > 0) log(order, `Retrait d'une partie à la commande : ${handedText(order.lines, (l) => handedOf(l))}. Reste à retirer : ${handedText(order.lines, (l) => l.quantity - handedOf(l))}`);
        } else if (state.handed > 0) {
          if (state.rest === 0) throw new UserError("Le client emporte toute sa commande : choisissez la formule « Retrait sur place » plutôt qu'une livraison.");
          log(order, `Retrait direct à la commande : ${handedText(order.lines, (l) => handedOf(l))} emporté par le client. Reste à livrer : ${handedText(order.lines, (l) => l.quantity - handedOf(l))}`);
          const missing = order.lines.filter((l) => handedOf(l) > 0 && !l.reserved);
          if (missing.length) log(order, `Remis sans être compté en stock : ${missing.map((l) => `${handedOf(l)} × ${l.name}`).join(", ")}`);
        }
      }
      // Retrait immédiat : le client repart avec toute sa commande, il n'y a rien à programmer ni à préparer.
      if (everything && isPickup(order)) {
        for (const line of order.lines) line.handed = line.quantity;
        order.scheduledDate = bonDate || parisToday();
        order.slot = "";
        order.time = "";
        order.status = "done";
        order.doneAt = bonDate ? new Date(`${bonDate}T12:00:00+01:00`).toISOString() : now();
        log(order, "Retrait immédiat : le client est reparti avec sa commande");
        const missing = order.lines.filter((l) => !l.reserved);
        if (missing.length) log(order, `Remis sans être compté en stock : ${missing.map((l) => `${l.quantity} × ${l.name}`).join(", ")}`);
      }
      return { orderId: order.id, closed: order.status === "done" };
    });
    await locate(orderId);
    // E-mails dès la création, si demandé : le bon de commande, et la date de livraison quand elle est déjà fixée.
    // Un échec d'envoi ne bloque jamais la commande.
    if (input.sendEmail && scope === "real" && MAIL_CONFIGURED) {
      const kinds: EmailKind[] = input.scheduledDate && !closed ? ["bon", "programmation"] : ["bon"];
      for (const kind of kinds) {
        try {
          await deliverEmail(orderId, kind);
        } catch (error) {
          const reason = error instanceof Error ? error.message : "erreur inconnue";
          await mutate((db) => log(findOrder(db, orderId), `E-mail « ${EMAIL_KINDS[kind].label.toLowerCase()} » non envoyé : ${reason}`)).catch(() => undefined);
        }
      }
    }
    return orderId;
  });
}

/**
 * Corrige un bon déjà créé, même imprimé ou envoyé : articles, prix à l'unité, quantités, réduction, livraison, observations.
 * Le bon, la facture et les totaux suivent ; le stock libéré sert ensuite les autres commandes en attente.
 */
export async function updateOrder(orderId: string, input: OrderEditInput) {
  return run(async () => {
    const pricing = await getPricing().catch(() => null);
    const changes = await mutate((db) => {
      const list = editOrder(db, findOrder(db, orderId), input, pricing?.costItems ?? [], pricing?.transports ?? []);
      if (list.length) allocate(db);
      return list;
    });
    // Un retrait devenu livraison : l'adresse est cherchée pour la tournée (jamais bloquant).
    if (changes.length) await locate(orderId).catch(() => undefined);
    return { changed: changes.length };
  });
}

/* ───────────────────────── Facture ───────────────────────── */

/** Les factures d'essai (mode test) ont leur propre suite de numéros : elles ne consomment aucun vrai numéro. */
const invoicePrefix = (scope: string) => (scope === "test" ? "TESTFA" : "FA");

/** Bouton « Générer la facture » de la fiche commande : attribue le numéro (une seule fois) et le renvoie. */
export async function createInvoice(orderId: string) {
  return run(async () => {
    const scope = await currentScope();
    return mutate((db) => issueInvoice(db, findOrder(db, orderId), invoicePrefix(scope)).number);
  });
}

/** Corrige la date imprimée sur le bon de commande, ou sur la facture. Rien d'autre ne change (numéros, montants, statistiques). */
export async function setDocumentDate(orderId: string, kind: "bon" | "facture", date: string) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      if (!isDate(date)) throw new UserError("Date invalide.");
      if (date > parisToday()) throw new UserError("La date ne peut pas être dans le futur.");
      const paris = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(iso));
      if (kind === "facture") {
        if (!order.invoice) throw new UserError("Générez d'abord la facture.");
        const previous = paris(order.invoice.at);
        if (previous === date) return undefined;
        // Midi : la date reste la même quel que soit le fuseau horaire où elle est relue.
        order.invoice.at = new Date(`${date}T12:00:00+01:00`).toISOString();
        log(order, `Date de la facture corrigée : ${frDate(previous)} → ${frDate(date)}`);
        return undefined;
      }
      const previous = order.bonDate || paris(order.createdAt);
      if (previous === date) return undefined;
      order.bonDate = date;
      log(order, `Date du bon de commande corrigée : ${frDate(previous)} → ${frDate(date)}`);
      return undefined;
    }),
  );
}

/** Range un bon dans un événement (salon, foire), ou l'en sort (nom vide). */
export async function setOrderEvent(orderId: string, name: string) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      const event = eventName(db.orders, name);
      if ((order.event ?? "") === event) return undefined;
      log(order, event ? `Bon rangé dans l'événement « ${event} »` : `Bon sorti de l'événement « ${order.event} »`);
      if (event) order.event = event;
      else delete order.event;
      return undefined;
    }),
  );
}

/** Corrige le nom d'un événement sur tous ses bons. */
export async function renameEvent(from: string, to: string) {
  return run(() =>
    mutate((db) => {
      const name = String(to ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
      if (!name) throw new UserError("Donnez un nom à l'événement.");
      const orders = db.orders.filter((o) => sameEvent(o.event, from));
      if (orders.length === 0) throw new UserError("Événement introuvable.");
      if (!sameEvent(from, name) && db.orders.some((o) => sameEvent(o.event, name))) throw new UserError(`L'événement « ${name} » existe déjà.`);
      for (const order of orders) {
        if (order.event === name) continue;
        log(order, `Événement renommé : « ${order.event} » → « ${name} »`);
        order.event = name;
      }
      return name;
    }),
  );
}

/** Affiche ou masque la réduction sur le bon de commande. Masquée, les prix des articles sont montrés réduction déduite : le total ne change pas. */
export async function setBonDiscountShown(orderId: string, shown: boolean) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      if (Boolean(order.hideDiscount) === !shown) return undefined;
      order.hideDiscount = !shown;
      log(order, shown ? "Bon de commande : la réduction est affichée" : "Bon de commande : la réduction n'est plus affichée (prix montrés réduction déduite)");
      return undefined;
    }),
  );
}

/** Affiche ou masque la réduction sur la facture. Masquée, les prix des articles sont montrés réduction déduite : le total ne change pas. */
export async function setInvoiceDiscountShown(orderId: string, shown: boolean) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      if (!order.invoice) throw new UserError("Générez d'abord la facture.");
      if (Boolean(order.invoice.hideDiscount) === !shown) return undefined;
      order.invoice.hideDiscount = !shown;
      log(order, shown ? "Facture : la réduction est affichée" : "Facture : la réduction n'est plus affichée (prix montrés réduction déduite)");
      return undefined;
    }),
  );
}

/** Corrige la date d'un règlement (celle qui s'imprime sur la facture). Le montant et le mode ne changent pas. */
export async function setPaymentDate(orderId: string, index: number, date: string) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      const payment = order.payments[index];
      if (!payment) throw new UserError("Règlement introuvable.");
      if (!isDate(date)) throw new UserError("Date invalide.");
      if (date > parisToday()) throw new UserError("La date d'un règlement ne peut pas être dans le futur.");
      const previous = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(payment.at));
      if (previous === date) return undefined;
      // Midi : la date reste la même quel que soit le fuseau horaire où elle est relue.
      const at = new Date(`${date}T12:00:00+01:00`).toISOString();
      payment.at = at;
      log(order, `Date du règlement de ${euros(payment.amount)} corrigée : ${frDate(previous)} → ${frDate(date)}`);
      return undefined;
    }),
  );
}

/* ───────────────────────── E-mails au client ───────────────────────── */

/** Envoie réellement un message et le consigne sur la commande. */
async function deliverEmail(orderId: string, kind: EmailKind) {
  const order = findOrder(await loadDb(), orderId);
  if (order.status === "cancelled") throw new UserError("Cette commande est annulée : aucun e-mail n'est envoyé.");
  const to = order.customer.email.trim();
  if (!to) throw new UserError("Cette commande n'a pas d'adresse e-mail client.");
  if (!isEmail(to)) throw new UserError("L'adresse e-mail du client est invalide.");
  if ((kind === "programmation" || kind === "rappel") && !order.scheduledDate) throw new UserError("Programmez d'abord la date avant d'envoyer ce message.");
  const settings = await getSettings();
  // Le bon de commande part avec le lien de signature (créé ici pour les commandes plus anciennes).
  if (kind === "bon" && !order.signToken) order.signToken = await mutate((db) => (findOrder(db, orderId).signToken ||= signToken()));
  const mail = buildEmail(kind, order, settings, kind === "bon" ? await signUrl(order) : "");
  const attachments = kind === "bon" ? [{ filename: `Bon de commande ${order.number}.pdf`, content: await renderDeliveryNote(order, settings), contentType: "application/pdf" }] : undefined;
  // La facture, quand elle existe, part avec le bon de commande.
  if (attachments && order.invoice) attachments.push({ filename: `Facture ${order.invoice.number}.pdf`, content: await renderInvoice(order, settings), contentType: "application/pdf" });
  await sendMail({ to, ...mail, attachments });
  await mutate((db) => {
    const target = findOrder(db, orderId);
    target.emails.push({ at: now(), kind, to });
    if (kind === "rappel") target.reminded = true;
    log(target, `E-mail envoyé à ${to} : ${EMAIL_KINDS[kind].label.toLowerCase()}`);
  });
}

/** Crée le lien de signature d'une commande qui n'en a pas encore (bouton de la fiche commande). */
export async function createSignLink(orderId: string): Promise<void> {
  await run(() => mutate((db) => void (findOrder(db, orderId).signToken ||= signToken())));
}

/** Envoi d'un message au client depuis la fiche commande ou l'espace livraison. */
export async function sendOrderEmail(orderId: string, kind: string) {
  return run(async () => {
    if (!isEmailKind(kind)) throw new UserError("Message inconnu.");
    if ((await currentScope()) === "test") {
      // En mode test, rien ne part : on montre seulement ce qui se passerait.
      await mutate((db) => log(findOrder(db, orderId), `E-mail simulé (mode test) : ${EMAIL_KINDS[kind].label.toLowerCase()}`));
      return { simulated: true };
    }
    await deliverEmail(orderId, kind);
    return { simulated: false };
  });
}

/** Ajoute ou corrige l'adresse e-mail du client d'une commande. */
export async function setCustomerEmail(orderId: string, email: string) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      const value = clean(email, 120);
      if (value && !isEmail(value)) throw new UserError("Adresse e-mail invalide.");
      order.customer.email = value;
      log(order, value ? `Adresse e-mail du client : ${value}` : "Adresse e-mail du client retirée");
      return undefined;
    }),
  );
}

/** Corrige les coordonnées du client d'une commande (nom, téléphone, adresse). L'adresse changée est replacée sur la carte. */
export async function setCustomerDetails(orderId: string, input: { name: string; phone: string; address: string; postalCode: string; city: string; notes: string }) {
  return run(async () => {
    const moved = await mutate((db) => {
      const order = findOrder(db, orderId);
      if (order.status === "cancelled") throw new UserError("Cette commande est annulée.");
      const next = { name: clean(input?.name, 120), phone: clean(input?.phone, 30), address: clean(input?.address), postalCode: clean(input?.postalCode, 10), city: clean(input?.city, 80), notes: clean(input?.notes, 500) };
      if (!next.name) throw new UserError("Indiquez le nom du client.");
      const before = fullAddress(order);
      Object.assign(order.customer, next);
      const changed = fullAddress(order) !== before;
      if (changed) {
        order.geo = null;
        order.geoFailed = false;
      }
      log(order, changed ? `Coordonnées du client modifiées · nouvelle adresse : ${fullAddress(order) || "aucune"}` : "Coordonnées du client modifiées");
      return changed;
    });
    if (moved) await locate(orderId);
    return undefined;
  });
}

export async function scheduleOrder(orderId: string, date: string | null, slot: Slot, time = "") {
  return run(async () => {
    await mutate((db) => {
      const order = findOrder(db, orderId);
      if (order.status !== "active") throw new UserError("Cette commande est clôturée.");
      if (date !== null && !isDate(date)) throw new UserError("Date invalide.");
      order.scheduledDate = date;
      order.time = date ? cleanTime(time) : "";
      order.slot = order.time ? slotOfTime(order.time) : date && (slot === "matin" || slot === "apres-midi") ? slot : "";
      order.reminded = false;
      const what = isPickup(order) ? "Retrait" : "Livraison";
      log(order, date ? `${what} programmé${isPickup(order) ? "" : "e"} le ${frDate(date)}${order.time ? ` à ${hourLabel(order.time)}` : ""}` : `${what} déprogrammé${isPickup(order) ? "" : "e"}`);
    });
    if (date) await locate(orderId);
    return undefined;
  });
}

export async function setPrepared(orderId: string, prepared: boolean) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      if (order.status !== "active") throw new UserError("Cette commande est clôturée.");
      // Le stock est indicatif : une commande se prépare même si un article n'y figure pas encore.
      order.prepared = prepared;
      order.preparedAt = prepared ? now() : null;
      log(order, prepared ? `Commande préparée par le magasin${isStockComplete(order) ? "" : " (un article n'était pas compté en stock)"}` : "Préparation annulée");
      return undefined;
    }),
  );
}

/** Enregistre le montant total déjà réglé par le client (acompte ou solde). */
export async function setPaid(orderId: string, amount: number) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      if (order.status === "cancelled") throw new UserError("Cette commande est annulée.");
      const value = round2(Number(amount));
      if (!Number.isFinite(value) || value < 0) throw new UserError("Montant invalide.");
      const { total } = orderTotals(order);
      if (value > total) throw new UserError(`Le montant dépasse le total de la commande (${total.toFixed(2).replace(".", ",")} €).`);
      // Le détail des encaissements suit : une hausse ajoute une ligne, une baisse repart d'une ligne unique.
      if (value > order.paid) order.payments.push({ at: now(), amount: round2(value - order.paid), method: "", by: "magasin" });
      else if (value < order.paid) {
        // La part financée par Floa reste détaillée tant que le nouveau montant la couvre.
        const floa = order.payments.filter((p) => p.method === "floa");
        const financed = round2(floa.reduce((t, p) => t + p.amount, 0));
        const kept = financed > 0 && financed <= value ? floa : [];
        const other = round2(value - (kept.length ? financed : 0));
        order.payments = [...kept, ...(other > 0 ? [{ at: now(), amount: other, method: "" as const, by: "magasin" as const }] : [])];
      }
      order.paid = value;
      log(order, value >= total ? "Commande réglée en totalité" : `Montant réglé : ${value.toFixed(2).replace(".", ",")} €`);
      return undefined;
    }),
  );
}

/** Paiement en plusieurs fois avec Floa, ajouté après la création du bon : le montant financé compte comme réglé. */
export async function addFloaPayment(orderId: string, amount: number, times: number) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      if (order.status === "cancelled") throw new UserError("Cette commande est annulée.");
      const value = round2(Number(amount));
      if (!Number.isFinite(value) || value <= 0) throw new UserError("Montant invalide.");
      const rest = round2(orderTotals(order).total - order.paid);
      if (value > rest) throw new UserError(`Le reste à payer n'est que de ${euros(rest)}.`);
      const count = cleanFloaTimes(times);
      order.paid = round2(order.paid + value);
      order.payments.push({ at: now(), amount: value, method: "floa", by: "magasin", times: count });
      log(order, `Paiement Floa en ${count} fois : ${euros(value)} financés`);
      return undefined;
    }),
  );
}

/** Retrouve la ligne d'encaissement visée : son rang, vérifié par son horodatage (la liste a pu changer entre-temps). */
function findPayment(order: Order, index: number, at: string) {
  const payment = order.payments[index];
  if (!payment || payment.at !== at) throw new UserError("Cet encaissement a changé entre-temps. Rechargez la page.");
  return payment;
}

const paymentLabel = (payment: { method: PaymentMethod; times?: number; amount: number }) => `${methodLabel(payment) || "sans précision"} ${euros(payment.amount)}`;

/**
 * Corrige un encaissement déjà enregistré : le moyen de paiement (un Floa mis par erreur pour un simple acompte…)
 * et le montant. Le total réglé de la commande suit.
 */
export async function editPayment(orderId: string, index: number, at: string, change: { method: PaymentMethod; times?: number; amount: number }) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      if (order.status === "cancelled") throw new UserError("Cette commande est annulée.");
      const payment = findPayment(order, index, at);
      const method = change?.method;
      if (method !== "" && method !== "floa" && !(method in PAYMENT_METHODS)) throw new UserError("Moyen de paiement inconnu.");
      const value = round2(Number(change?.amount));
      if (!Number.isFinite(value) || value <= 0) throw new UserError("Montant invalide.");
      const paid = round2(order.paid - payment.amount + value);
      const { total } = orderTotals(order);
      if (paid > total) throw new UserError(`Le montant réglé dépasserait le total de la commande (${euros(total)}).`);

      const before = paymentLabel(payment);
      payment.method = method;
      payment.amount = value;
      if (method === "floa") payment.times = cleanFloaTimes(change.times);
      else delete payment.times;
      const after = paymentLabel(payment);
      if (after === before) return undefined;
      order.paid = Math.max(0, paid);
      log(order, `Encaissement corrigé : ${before} → ${after}`);
      return undefined;
    }),
  );
}

/** Supprime un encaissement enregistré par erreur : le montant n'est plus compté comme réglé. */
export async function removePayment(orderId: string, index: number, at: string) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      if (order.status === "cancelled") throw new UserError("Cette commande est annulée.");
      const payment = findPayment(order, index, at);
      order.payments.splice(index, 1);
      order.paid = Math.max(0, round2(order.paid - payment.amount));
      log(order, `Encaissement supprimé : ${paymentLabel(payment)}`);
      return undefined;
    }),
  );
}

/** Encaissement au magasin : ajoute un montant à ce qui est déjà réglé (calculé sur les données à jour). */
export async function addShopPayment(orderId: string, amount: number) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      if (order.status === "cancelled") throw new UserError("Cette commande est annulée.");
      const value = round2(Number(amount));
      if (!Number.isFinite(value) || value <= 0) throw new UserError("Montant invalide.");
      const rest = round2(orderTotals(order).total - order.paid);
      if (value > rest) throw new UserError(`Le reste à payer n'est que de ${euros(rest)}.`);
      order.paid = round2(order.paid + value);
      order.payments.push({ at: now(), amount: value, method: "", by: "magasin" });
      log(order, rest - value <= 0 ? "Commande réglée en totalité" : `Encaissé au magasin : ${euros(value)}`);
      return undefined;
    }),
  );
}

/** Solde la commande : encaisse exactement ce qu'il reste à payer à cet instant. */
export async function settleOrder(orderId: string) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      if (order.status === "cancelled") throw new UserError("Cette commande est annulée.");
      const rest = round2(orderTotals(order).total - order.paid);
      if (rest <= 0) return undefined;
      order.paid = round2(order.paid + rest);
      order.payments.push({ at: now(), amount: rest, method: "", by: "magasin" });
      log(order, "Commande réglée en totalité");
      return undefined;
    }),
  );
}

/** Encaissement par le livreur pendant sa tournée (espèces, carte, chèque…). */
export async function collectPayment(orderId: string, amount: number, method: PaymentMethod) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      if (order.status === "cancelled") throw new UserError("Cette commande est annulée.");
      const value = round2(Number(amount));
      if (!Number.isFinite(value) || value <= 0) throw new UserError("Montant invalide.");
      if (!(method in PAYMENT_METHODS)) throw new UserError("Choisissez un mode de paiement.");
      const rest = round2(orderTotals(order).total - order.paid);
      if (value > rest) throw new UserError(`Le reste à payer n'est que de ${euros(rest)}.`);
      order.paid = round2(order.paid + value);
      order.payments.push({ at: now(), amount: value, method, by: "livreur" });
      log(order, `Encaissé par le livreur : ${euros(value)} (${PAYMENT_METHODS[method as keyof typeof PAYMENT_METHODS].toLowerCase()})`);
      return undefined;
    }),
  );
}

/** Prestation ajoutée sur place (montage en plus, étage supplémentaire…) : elle s'ajoute au total à payer. */
export async function addExtra(orderId: string, label: string, amount: number) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      if (order.status === "cancelled") throw new UserError("Cette commande est annulée.");
      const text = clean(label, 120);
      if (!text) throw new UserError("Décrivez la prestation.");
      const value = round2(Number(amount));
      if (!Number.isFinite(value) || value <= 0 || value > 100000) throw new UserError("Montant invalide.");
      order.extras.push({ id: id(), label: text, amount: value, at: now() });
      log(order, `Prestation ajoutée : ${text} (${euros(value)})`);
      return undefined;
    }),
  );
}

export async function removeExtra(orderId: string, extraId: string) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      const extra = order.extras.find((e) => e.id === extraId);
      if (!extra) throw new UserError("Prestation introuvable.");
      const totalAfter = round2(orderTotals(order).total - extra.amount);
      if (order.paid > totalAfter) throw new UserError("Impossible : le client a déjà réglé cette prestation.");
      order.extras = order.extras.filter((e) => e.id !== extraId);
      log(order, `Prestation retirée : ${extra.label} (${euros(extra.amount)})`);
      return undefined;
    }),
  );
}

export async function setReminded(orderId: string, reminded: boolean) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      order.reminded = reminded;
      if (reminded) log(order, "Client prévenu de la date");
      return undefined;
    }),
  );
}

/** Clôture : livrée au client ou retirée sur place. */
export async function completeOrder(orderId: string) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      if (order.status !== "active") throw new UserError("Cette commande est déjà clôturée.");
      // Le stock est indicatif : la livraison n'est jamais bloquée par un article non compté en stock.
      const missing = order.lines.filter((l) => !l.reserved);
      const already = handover(order).handed;
      for (const line of order.lines) line.handed = line.quantity;
      order.status = "done";
      order.doneAt = now();
      log(order, isPickup(order) ? (already > 0 ? "Reste de la commande retiré par le client" : "Commande retirée par le client") : already > 0 ? "Reste de la commande livré" : "Commande livrée");
      if (missing.length) log(order, `Remis sans être compté en stock : ${missing.map((l) => `${l.quantity} × ${l.name}`).join(", ")}`);
      return undefined;
    }),
  );
}

/**
 * Retrait noté « fait » par erreur (retrait immédiat choisi trop vite, client qui revient plus tard) : le bon redevient
 * en cours, avec la nouvelle date. Les pièces restent mises de côté pour ce client : le stock ne bouge pas.
 */
export async function reopenPickup(orderId: string, date: string, slot: Slot, time = "") {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      if (!isPickup(order)) throw new UserError("Ce bon est une livraison, pas un retrait.");
      if (order.status !== "done") throw new UserError(order.status === "cancelled" ? "Ce bon est annulé." : "Ce retrait est déjà à faire : changez simplement sa date.");
      if (!isDate(date)) throw new UserError("Date invalide.");
      if (date < parisToday()) throw new UserError("Choisissez aujourd'hui ou une date à venir.");
      for (const line of order.lines) {
        delete line.handed;
        delete line.takenAway;
      }
      order.status = "active";
      order.doneAt = null;
      order.scheduledDate = date;
      order.time = cleanTime(time);
      order.slot = order.time ? slotOfTime(order.time) : slot === "matin" || slot === "apres-midi" ? slot : "";
      order.reminded = false;
      log(order, `Retrait corrigé : le client n'a pas encore emporté sa commande. Retrait programmé le ${frDate(date)}${order.time ? ` à ${hourLabel(order.time)}` : ""}`);
      // Un article remis sans être compté en stock attend de nouveau sa pièce, comme sur tout bon en cours.
      allocate(db);
      return undefined;
    }),
  );
}

/** « 1 × Table Calypso, 2 × Chaise Bohème » pour les lignes dont le nombre de pièces donné est positif. */
function handedText(lines: Order["lines"], count: (line: Order["lines"][number]) => number): string {
  return lines.filter((l) => count(l) > 0).map((l) => `${count(l)} × ${l.name}`).join(", ") || "rien";
}

/**
 * Retrait ou livraison en plusieurs fois : note les pièces que le client emporte cette fois-ci, ligne par ligne.
 * Elles s'ajoutent à celles déjà remises. Quand tout est remis, le bon est clôturé (« Retirée » ou « Livrée »).
 * `atShop` (livraison seulement) : retrait direct, le client emporte ces pièces lui-même au magasin, le reste est livré.
 */
export async function handOver(orderId: string, items: { lineId: string; quantity: number }[], atShop = false) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      if (order.status !== "active") throw new UserError("Cette commande est déjà clôturée.");
      const given: { line: Order["lines"][number]; quantity: number }[] = [];
      for (const item of Array.isArray(items) ? items : []) {
        const line = order.lines.find((l) => l.id === item?.lineId);
        const quantity = Math.floor(Number(item?.quantity));
        if (!line) throw new UserError("Ce bon a changé entre-temps : rechargez la page et recommencez.");
        if (!Number.isFinite(quantity) || quantity < 0) throw new UserError("Quantité remise invalide.");
        if (quantity === 0) continue;
        if (quantity > line.quantity - handedOf(line)) throw new UserError(`Il ne reste que ${line.quantity - handedOf(line)} × ${line.name} à remettre.`);
        given.push({ line, quantity });
      }
      if (given.length === 0) throw new UserError("Indiquez ce que le client emporte.");
      const pickup = isPickup(order);
      const direct = Boolean(atShop) && !pickup;
      for (const { line, quantity } of given) {
        if (direct) line.takenAway = takenAwayOf(line) + quantity;
        line.handed = handedOf(line) + quantity;
      }
      const pieces = given.reduce((sum, g) => sum + g.quantity, 0);
      const state = handover(order);
      const what = given.map((g) => `${g.quantity} × ${g.line.name}`).join(", ");
      const left = handedText(order.lines, (l) => l.quantity - handedOf(l));
      log(order, direct ? `Retrait direct au magasin : ${what} emporté par le client${state.rest > 0 ? `. Reste à livrer : ${left}` : ""}` : `${pickup ? "Retiré par le client" : "Livré"} : ${what}${state.rest > 0 ? `. Reste : ${left}` : ""}`);
      const unreserved = given.filter((g) => !g.line.reserved);
      if (unreserved.length) log(order, `Remis sans être compté en stock : ${unreserved.map((g) => `${g.quantity} × ${g.line.name}`).join(", ")}`);
      if (state.rest === 0) {
        order.status = "done";
        order.doneAt = now();
        log(order, pickup ? "Commande retirée en entier" : direct ? "Le client a emporté le reste au magasin : plus rien à livrer" : "Commande livrée en entier");
      }
      return { pieces, rest: state.rest, done: state.rest === 0 };
    }),
  );
}

/** Pièces notées remises par erreur : la ligne repart à zéro (le bon doit être encore en cours). */
export async function resetHandover(orderId: string, lineId: string) {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      if (order.status !== "active") throw new UserError("Cette commande est clôturée : annulez-la si elle a été faite par erreur.");
      const line = order.lines.find((l) => l.id === lineId);
      if (!line) throw new UserError("Ce bon a changé entre-temps : rechargez la page et recommencez.");
      const before = handedOf(line);
      if (before === 0) return undefined;
      delete line.handed;
      delete line.takenAway;
      log(order, `Remise corrigée : ${before} × ${line.name} ${before > 1 ? "notés remis" : "noté remis"} par erreur`);
      return undefined;
    }),
  );
}

/**
 * Annule un bon : en cours, ou déjà marqué livré / retiré quand il a été fait par erreur.
 * Les pièces sorties du stock pour ce bon y reviennent, et le bon sort des ventes et des encaissements.
 */
export async function cancelOrder(orderId: string, reason = "") {
  return run(() =>
    mutate((db) => {
      const order = findOrder(db, orderId);
      if (order.status === "cancelled") throw new UserError("Ce bon est déjà annulé.");
      const wasDone = order.status === "done";
      // Les articles réservés retournent en stock, puis servent les autres commandes en attente.
      let pieces = 0;
      for (const line of order.lines) {
        if (!line.reserved) continue;
        // Un modèle d'exposition n'est jamais sorti du stock : il n'y revient pas.
        const article = line.expo ? undefined : db.articles.find((a) => a.id === line.articleId);
        if (article) {
          article.stock += line.quantity;
          pieces += line.quantity;
        }
        line.reserved = false;
      }
      order.status = "cancelled";
      order.doneAt = now();
      const why = clean(reason, 120);
      log(order, `${wasDone ? `Bon annulé après avoir été marqué ${isPickup(order) ? "retiré" : "livré"}` : "Commande annulée"}${pieces ? `, ${pieces} pièce${pieces > 1 ? "s" : ""} remise${pieces > 1 ? "s" : ""} en stock` : ""}${why ? ` (motif : ${why})` : ""}`);
      allocate(db);
      return undefined;
    }),
  );
}

/**
 * Remboursement validé : la commande passe à « annulée » avec la trace du remboursement.
 * Comme toute commande annulée, elle sort des ventes, des encaissements, des marges et des tournées.
 */
export async function refundOrder(orderNumber: string, amount: number, restock: boolean, sav: string) {
  return run(() =>
    mutate((db) => {
      const order = db.orders.find((o) => o.number === orderNumber);
      if (!order) throw new UserError("Bon de commande introuvable.");
      if (order.refund) throw new UserError("Cette commande est déjà remboursée.");
      if (order.status === "cancelled") throw new UserError("Cette commande est déjà annulée.");
      const value = round2(Number(amount));
      if (!Number.isFinite(value) || value < 0) throw new UserError("Montant du remboursement invalide.");
      if (value > order.paid + 0.005) throw new UserError(`Le client a réglé ${euros(order.paid)} : on ne peut pas lui rendre davantage.`);
      if (restock) {
        // Seules les pièces sorties du stock pour cette commande y reviennent.
        for (const line of order.lines) {
          if (!line.reserved) continue;
          const article = db.articles.find((a) => a.id === line.articleId);
          if (article && !line.expo) article.stock += line.quantity;
          line.reserved = false;
        }
      }
      order.status = "cancelled";
      order.doneAt = now();
      order.refund = { at: now(), amount: value, restocked: restock, sav: clean(sav, 20) };
      log(order, `Commande remboursée : ${euros(value)} rendus au client${restock ? ", articles remis en stock" : ""}${sav ? ` (demande ${clean(sav, 20)})` : ""}`);
      if (restock) allocate(db);
      return undefined;
    }),
  );
}

/** Place une adresse saisie à la main sur la carte, sans rien enregistrer (départ ponctuel d'une tournée). */
export async function locateAddress(address: string) {
  return run(async () => {
    const value = clean(address, 200);
    if (value.length < 8) throw new UserError("Saisissez une adresse complète (numéro, rue, code postal, ville).");
    const geo = await findAddress(value).catch((error) => {
      if (error instanceof GeocodeDown) throw new UserError("Le service de carte ne répond pas pour le moment. Réessayez dans un instant.");
      throw error;
    });
    if (!geo) throw new UserError("Adresse introuvable sur la carte. Vérifiez le numéro, la rue et la ville.");
    return { address: value, ...geo };
  });
}

/** Recherche les coordonnées des livraisons d'une journée et du dépôt (pour la carte du livreur). */
export async function locateDeliveries(date: string) {
  return run(async () => {
    const db = await loadDb();
    const settings = await getSettings();
    const depotAddress = settings.depotAddress.trim() || DEFAULT_SETTINGS.depotAddress;
    if (depotAddress && db.depot?.address !== depotAddress) {
      const geo = await geocode(depotAddress);
      if (geo) await mutate((fresh) => void (fresh.depot = { address: depotAddress, ...geo }));
    }
    const missing = db.orders.filter((o) => o.scheduledDate === date && !o.geo && !o.geoFailed && !isPickup(o) && o.status !== "cancelled");
    for (const order of missing.slice(0, 6)) {
      await locate(order.id);
      // Nominatim demande au plus une requête par seconde.
      await new Promise((resolve) => setTimeout(resolve, 1100));
    }
    return undefined;
  });
}
