import { getPricing } from "./orders/charges";
import { orderTotals } from "./orders/logic";
import { loadScope, sheetDrift, storageInfo } from "./orders/store";
import { realSav, savDrift } from "./sav/store";

/**
 * Contrôle des vraies données : où elles sont rangées, et tout ce qui serait incohérent
 * (références en double, stock impossible, commande pointant vers un produit disparu, paiements qui ne tombent pas juste…).
 * Lecture seule : rien n'est corrigé ni modifié.
 */
export interface HealthCheck {
  group: string;
  label: string;
  /** « ok » : rien à signaler. « alerte » : incohérence à corriger. « info » : à compléter, sans gravité. */
  level: "ok" | "alerte" | "info";
  count: number;
  /** Quelques exemples, pour retrouver les lignes concernées. */
  examples: string[];
  help?: string;
}

export interface HealthReport {
  storage: { database: boolean; sheetColumns: boolean; sav: "table" | "bloc" | "fichier" };
  totals: { articles: number; pieces: number; showroom: number; orders: number; active: number; tickets: number; suppliers: number };
  checks: HealthCheck[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export async function healthReport(): Promise<HealthReport> {
  const [storage, db, sav, pricing, drift, lostTickets] = await Promise.all([storageInfo(), loadScope("real", true), realSav(), getPricing(), sheetDrift(), savDrift()]);
  const checks: HealthCheck[] = [];
  const add = (group: string, label: string, level: "alerte" | "info", items: string[], help?: string) =>
    checks.push({ group, label, level: items.length ? level : "ok", count: items.length, examples: items.slice(0, 6), help });
  const label = (a: { name: string; dimensions?: string; color?: string }) => [a.name, a.dimensions, a.color].filter(Boolean).join(" · ");

  /* ───── Mise à niveau ───── */
  if (storage.sheetColumns || sav.storage === "table") {
    const when = drift.since ? new Date(drift.since).toLocaleString("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "short" }) : "";
    add("Mise à niveau de la base", `Fiches modifiées par l'ancienne version du site après la mise à niveau${when ? ` (dernière écriture le ${when})` : ""}`, "alerte", drift.articles, "Ces modifications sont dans l'ancien bloc, que la nouvelle version ne lit plus. Juste après la mise en ligne de la nouvelle version, lancez DB/08_resynchronisation.sql dans Supabase pour les reprendre.");
    add("Mise à niveau de la base", "Demandes de SAV enregistrées par l'ancienne version du site après la mise à niveau", "alerte", lostTickets, "Elles sont dans l'ancien bloc. DB/08_resynchronisation.sql les recopie dans la table.");
  }

  /* ───── Produits et stock ───── */
  const { articles, orders } = db;
  const byId = new Map(articles.map((a) => [a.id, a]));
  const references = new Map<string, string[]>();
  for (const a of articles) if (a.reference) references.set(a.reference.toLowerCase(), [...(references.get(a.reference.toLowerCase()) ?? []), label(a)]);
  add("Produits et stock", "Références en double", "alerte", [...references.entries()].filter(([, list]) => list.length > 1).map(([ref, list]) => `${ref} (${list.length} produits)`), "Deux produits ne doivent jamais partager la même référence.");
  const identities = new Map<string, string[]>();
  for (const a of articles) {
    const key = [a.name, a.category, a.dimensions, a.color, a.supplier, a.fabric, a.colorCode, a.orientation].join("|").toLowerCase();
    identities.set(key, [...(identities.get(key) ?? []), label(a)]);
  }
  add("Produits et stock", "Produits identiques enregistrés deux fois", "alerte", [...identities.values()].filter((list) => list.length > 1).map((list) => `${list[0]} (${list.length} fois)`), "Même modèle, même configuration, même couleur et même fournisseur : probablement un doublon à fusionner.");
  add("Produits et stock", "Produits sans nom", "alerte", articles.filter((a) => !a.name.trim()).map((a) => a.reference || a.id));
  add("Produits et stock", "Stock négatif ou non entier", "alerte", articles.filter((a) => !Number.isInteger(a.stock) || a.stock < 0).map((a) => `${label(a)} : ${a.stock}`));
  add("Produits et stock", "Showroom supérieur au stock disponible", "info", articles.filter((a) => a.showroom > a.stock).map((a) => `${label(a)} : ${a.showroom} au showroom pour ${a.stock} en stock`), "Des pièces exposées ont été vendues : corrigez le nombre au showroom dans la fiche.");
  add("Produits et stock", "Côté de l'angle à vérifier (ni AD ni AG)", "info", articles.filter((a) => a.orientation && a.orientation !== "AD" && a.orientation !== "AG").map((a) => `${label(a)} : ${a.orientation}`));
  const transports = new Set(pricing.transports.map((t) => t.id));
  add("Produits et stock", "Produits rattachés à un transport qui n'existe plus", "alerte", articles.filter((a) => a.truckId && !transports.has(a.truckId)).map(label));
  add("Produits et stock", "Produits sans fournisseur", "info", articles.filter((a) => !a.supplier).map(label));
  add("Produits et stock", "Produits sans prix de vente", "info", articles.filter((a) => a.price <= 0).map(label));
  add("Produits et stock", "Produits sans prix d'achat", "info", articles.filter((a) => a.cost <= 0).map(label), "Sans prix d'achat, pas de coût de revient ni de prix conseillé.");
  add("Produits et stock", "Produits sans catégorie", "info", articles.filter((a) => !a.category).map(label));

  /* ───── Commandes ───── */
  const numbers = new Map<string, number>();
  for (const o of orders) numbers.set(o.number, (numbers.get(o.number) ?? 0) + 1);
  add("Commandes", "Numéros de bon en double", "alerte", [...numbers.entries()].filter(([, n]) => n > 1).map(([number, n]) => `${number} (${n} fois)`));
  // Une ligne sans article (ancien bon repris tel quel, hors stock) est voulue : seul un article supprimé est signalé.
  const lost = (l: { articleId: string }) => !!l.articleId && !byId.has(l.articleId);
  add("Commandes", "Commandes en cours avec un produit introuvable", "alerte", orders.filter((o) => o.status === "active" && o.lines.some(lost)).map((o) => `${o.number} : ${o.lines.filter(lost).map((l) => l.name).join(", ")}`), "Le produit a été supprimé : son stock ne peut plus être suivi pour cette commande.");
  add("Commandes", "Montant réglé différent de la somme des encaissements", "alerte", orders.filter((o) => Math.abs(round2(o.payments.reduce((t, p) => t + p.amount, 0)) - round2(o.paid)) > 0.01).map((o) => `${o.number} : réglé ${o.paid} €, encaissements ${round2(o.payments.reduce((t, p) => t + p.amount, 0))} €`));
  add("Commandes", "Montant réglé supérieur au total", "alerte", orders.filter((o) => o.status !== "cancelled" && o.paid > orderTotals(o).total + 0.01).map((o) => `${o.number} : réglé ${o.paid} € pour ${orderTotals(o).total} €`));
  add("Commandes", "Commandes terminées ou annulées sans date de clôture", "alerte", orders.filter((o) => o.status !== "active" && !o.doneAt).map((o) => o.number));
  add("Commandes", "Commandes annulées qui gardent du stock réservé", "alerte", orders.filter((o) => o.status === "cancelled" && !o.refund && o.lines.some((l) => l.reserved)).map((o) => o.number), "Une commande annulée doit avoir rendu ses pièces au stock.");
  add("Commandes", "Lignes de commande avec une quantité ou un prix impossible", "alerte", orders.filter((o) => o.lines.some((l) => !(l.quantity >= 1) || !(l.unitPrice >= 0))).map((o) => o.number));
  const waiting = new Map<string, number>();
  for (const o of orders) if (o.status === "active") for (const l of o.lines) if (!l.reserved) waiting.set(l.articleId, (waiting.get(l.articleId) ?? 0) + l.quantity);
  add("Commandes", "Pièces en attente alors que le stock suffirait", "alerte", [...waiting.entries()].filter(([id, qty]) => (byId.get(id)?.stock ?? 0) >= qty).map(([id, qty]) => `${label(byId.get(id)!)} : ${qty} attendue(s), ${byId.get(id)!.stock} en stock`), "Faites une entrée de stock de 0 ou modifiez le stock : les commandes en attente seront servies.");
  add("Commandes", "Commandes en cours sans date de livraison", "info", orders.filter((o) => o.status === "active" && !o.scheduledDate).map((o) => `${o.number} · ${o.customer.name}`));
  add("Commandes", "Commandes livrées mais pas entièrement payées", "info", orders.filter((o) => o.status === "done" && orderTotals(o).total - o.paid > 0.01).map((o) => `${o.number} · ${o.customer.name} : reste ${round2(orderTotals(o).total - o.paid)} €`), "Le client a reçu sa commande : le solde reste à encaisser.");
  add("Commandes", "Commandes en cours avec un reste à payer", "info", orders.filter((o) => o.status === "active" && orderTotals(o).total - o.paid > 0.01).map((o) => `${o.number} : reste ${round2(orderTotals(o).total - o.paid)} €`));

  /* ───── SAV ───── */
  const tickets = sav.db.tickets;
  const savNumbers = new Map<string, number>();
  for (const t of tickets) savNumbers.set(t.number, (savNumbers.get(t.number) ?? 0) + 1);
  const orderByNumber = new Map(orders.map((o) => [o.number, o]));
  add("SAV", "Numéros de demande en double", "alerte", [...savNumbers.entries()].filter(([, n]) => n > 1).map(([number]) => number));
  add("SAV", "Demandes reliées à un bon de commande introuvable", "info", tickets.filter((t) => t.orderNumber && !orderByNumber.has(t.orderNumber)).map((t) => `${t.number} → ${t.orderNumber}`), "Le numéro de bon a peut-être été mal saisi.");
  add("SAV", "Rendez-vous fixé sans date", "alerte", tickets.filter((t) => t.status === "planifiee" && !t.visitDate).map((t) => t.number));
  add("SAV", "Demande remboursée dont la commande n'est pas marquée remboursée", "alerte", tickets.filter((t) => t.refunded !== null && !orderByNumber.get(t.orderNumber)?.refund).map((t) => `${t.number} → ${t.orderNumber || "aucun bon"}`));
  add("SAV", "Commande remboursée sans demande de SAV terminée", "alerte", orders.filter((o) => o.refund?.sav && !tickets.some((t) => t.number === o.refund!.sav && t.refunded !== null)).map((o) => `${o.number} → ${o.refund!.sav}`), "Rouvrez la demande et validez de nouveau le remboursement : il ne sera pas fait deux fois.");

  const active = orders.filter((o) => o.status === "active").length;
  return {
    storage: { ...storage, sav: sav.storage },
    totals: { articles: articles.length, pieces: articles.reduce((t, a) => t + a.stock, 0), showroom: articles.reduce((t, a) => t + Math.min(a.showroom, a.stock), 0), orders: orders.length, active, tickets: tickets.length, suppliers: new Set(articles.map((a) => a.supplier).filter(Boolean)).size },
    checks,
  };
}
