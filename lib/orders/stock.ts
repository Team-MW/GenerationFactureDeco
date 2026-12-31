import { withTransports, type Transport } from "./pricing";
import type { Article, Db } from "./types";

export interface StockRow extends Article {
  /** Quantité mise de côté pour des commandes en cours. */
  reserved: number;
  /** Quantité commandée par des clients mais pas encore en stock. */
  waiting: number;
  /** Pièces attendues dans les arrivages pas encore arrivés (0 s'il n'y en a pas). */
  incoming: number;
}

/** Chaque article avec ce qui est réservé et ce qui est attendu par les commandes en cours. */
/**
 * `transports` : quand ils sont fournis, le coût de chaque camion est réparti sur ses articles.
 */
export function stockRows({ articles, orders }: Pick<Db, "articles" | "orders">, transports: Transport[] = []): StockRow[] {
  const rows: StockRow[] = withTransports(articles, transports).map((article) => ({
    ...article,
    reserved: 0,
    waiting: 0,
    incoming: transports.reduce((total, t) => total + (t.expected ? (t.items ?? []).filter((item) => item.articleId === article.id).reduce((sum, item) => sum + item.qty, 0) : 0), 0),
  }));
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const order of orders) {
    if (order.status !== "active") continue;
    for (const line of order.lines) {
      // Modèle d'exposition : aucune pièce n'est sortie du stock pour cette vente.
      if (line.expo) continue;
      const row = byId.get(line.articleId);
      if (row) row[line.reserved ? "reserved" : "waiting"] += line.quantity;
    }
  }
  return rows;
}

/** Pièces « En stock » d'un produit : celles qu'on peut encore vendre. Les pièces réservées à un client n'y sont pas (elles sont déjà vendues). */
export const sellable = (row: Pick<Article, "stock">) => Math.max(0, row.stock);

/** Valeur du stock : pour chaque produit, pièces en stock × prix de vente TTC, le tout additionné. Un produit sans prix compte pour 0. */
export const stockValue = (rows: Pick<Article, "stock" | "price">[]) => rows.reduce((total, row) => total + sellable(row) * Math.max(0, row.price), 0);

/** Pièces qu'il reste à commander au fournisseur : ce que les clients attendent, moins ce qui est déjà commandé ou attendu dans un arrivage. */
export const toOrder = (row: Pick<StockRow, "waiting" | "onOrder" | "incoming">) => Math.max(0, row.waiting - row.onOrder - row.incoming);

/** Client qui attend un article hors stock. */
export interface Waiter {
  orderId: string;
  number: string;
  customer: string;
  quantity: number;
}

/** Pour chaque article, les commandes clients en cours qui l'attendent (identifiant d'article → clients). */
export function waitersByArticle({ orders }: Pick<Db, "orders">): Record<string, Waiter[]> {
  const map: Record<string, Waiter[]> = {};
  for (const order of orders) {
    if (order.status !== "active") continue;
    for (const line of order.lines) {
      if (line.reserved) continue;
      (map[line.articleId] ??= []).push({ orderId: order.id, number: order.number, customer: order.customer.name, quantity: line.quantity });
    }
  }
  return map;
}
