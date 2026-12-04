import { withTransports, type Transport } from "./pricing";
import type { Article, Db } from "./types";

export interface StockRow extends Article {
  /** Quantité mise de côté pour des commandes en cours. */
  reserved: number;
  /** Quantité commandée par des clients mais pas encore en stock. */
  waiting: number;
  /** Pièces attendues dans un arrivage pas encore arrivé (0 sans arrivage), et cet arrivage. */
  incoming: number;
  arrival: Transport | null;
}

/** Chaque article avec ce qui est réservé et ce qui est attendu par les commandes en cours. */
/**
 * `transports` : quand ils sont fournis, le coût de chaque camion est réparti sur ses articles.
 */
export function stockRows({ articles, orders }: Pick<Db, "articles" | "orders">, transports: Transport[] = []): StockRow[] {
  const rows: StockRow[] = withTransports(articles, transports).map((article) => {
    const arrival = (article.truckId && transports.find((t) => t.id === article.truckId && t.expected)) || null;
    return { ...article, reserved: 0, waiting: 0, incoming: arrival ? Math.max(1, article.truckQty || 1) : 0, arrival };
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const order of orders) {
    if (order.status !== "active") continue;
    for (const line of order.lines) {
      const row = byId.get(line.articleId);
      if (row) row[line.reserved ? "reserved" : "waiting"] += line.quantity;
    }
  }
  return rows;
}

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
