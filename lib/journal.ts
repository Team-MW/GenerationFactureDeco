import fs from "node:fs";
import path from "node:path";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { runAs, type Actor, type Note } from "./actor";
import { CLERK_ON } from "./clerk";
import { currentScope } from "./orders/store";
import type { Order } from "./orders/types";
import { DATA_DIR, READ_ONLY, ensureDataDir } from "./settings";
import { USES_SUPABASE, readValue, writeValue } from "./supabase";

/**
 * Journal : qui a fait quoi, et à quelle heure.
 *
 *   - Ce qui touche un bon de commande est écrit dans l'historique du bon lui-même, avec le nom de la personne
 *     (`history[].by`, voir `log` dans lib/orders/build.ts) : rien à ranger en plus.
 *   - Le reste (stock, prix, arrivages, imports) est rangé ici, dans la valeur « journal » de la table des
 *     paramètres (« journal_test » en mode test), les plus récents d'abord.
 * La page Journal réunit les deux.
 */
export interface JournalEntry {
  at: string;
  /** Personne qui a fait l'action ; vide si elle n'a pas été enregistrée (action d'avant le journal, client, automatique). */
  by: string;
  text: string;
  target: string;
  link: string;
  /** D'où vient la ligne : un bon de commande, ou le stock. */
  kind: "bon" | "stock";
}

/** Nombre de lignes de stock gardées (les plus anciennes sont retirées). */
const KEPT = 1500;
/** Sans compte Clerk, seul le code d'accès commun protège le site : on ne sait pas qui agit. */
export const SHARED_ACTOR: Actor = { name: "Code d'accès commun", email: "" };

const memory = globalThis as unknown as { __journal?: Record<string, unknown>; __actors?: Map<string, { at: number; actor: Actor }> };
const file = (name: string) => path.join(DATA_DIR, `${name}.json`);
const key = async () => ((await currentScope()) === "test" ? "journal_test" : "journal");

async function read(name: string): Promise<Omit<JournalEntry, "kind">[]> {
  let value: { list?: Omit<JournalEntry, "kind">[] } | null = null;
  if (USES_SUPABASE) value = await readValue<{ list?: Omit<JournalEntry, "kind">[] }>(name);
  else if (READ_ONLY) value = (memory.__journal?.[name] as typeof value) ?? null;
  else {
    try {
      value = JSON.parse(fs.readFileSync(file(name), "utf8"));
    } catch {
      value = null;
    }
  }
  return Array.isArray(value?.list) ? value.list : [];
}

async function write(name: string, list: Omit<JournalEntry, "kind">[]): Promise<void> {
  const value = { list: list.slice(0, KEPT) };
  if (USES_SUPABASE) await writeValue(name, value);
  else if (READ_ONLY) (memory.__journal ??= {})[name] = value;
  else {
    ensureDataDir();
    fs.writeFileSync(file(name), JSON.stringify(value));
  }
}

/** Le compte connecté, lu dans Clerk (gardé 5 minutes en mémoire : on n'interroge pas Clerk à chaque clic). */
export async function currentActor(): Promise<Actor> {
  if (!CLERK_ON) return SHARED_ACTOR;
  try {
    const { userId } = await auth();
    if (!userId) return { name: "", email: "" };
    const cache = (memory.__actors ??= new Map());
    const known = cache.get(userId);
    if (known && Date.now() - known.at < 300_000) return known.actor;
    const user = await (await clerkClient()).users.getUser(userId);
    const email = user.primaryEmailAddress?.emailAddress ?? user.emailAddresses[0]?.emailAddress ?? "";
    const name = [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.username || email.split("@")[0] || "Compte sans nom";
    const actor = { name, email };
    cache.set(userId, { at: Date.now(), actor });
    return actor;
  } catch (error) {
    console.error("[journal] compte illisible", error);
    return { name: "Compte non reconnu", email: "" };
  }
}

/**
 * Exécute une action du serveur au nom du compte connecté : l'historique des bons porte son nom, et ce qu'elle a
 * noté sur le stock part dans le journal. Une panne du journal n'annule jamais l'action.
 */
export async function tracked<T>(work: () => Promise<T>): Promise<T> {
  const actor = await currentActor();
  const { data, notes } = await runAs(actor, work);
  if (notes.length > 0) await appendJournal(actor, notes).catch((error) => console.error("[journal] écriture impossible", error));
  return data;
}

async function appendJournal(actor: Actor, notes: Note[]): Promise<void> {
  const name = await key();
  const at = new Date().toISOString();
  const fresh = notes.map((n) => ({ at, by: actor.name, text: n.text.slice(0, 400), target: n.target.slice(0, 160), link: n.link.slice(0, 200) }));
  await write(name, [...fresh.reverse(), ...(await read(name))]);
}

/** Toutes les lignes du journal depuis une date (AAAA-MM-JJ, heure de Paris comprise dans `at`), les plus récentes d'abord. */
export async function journalSince(orders: Order[], since: string): Promise<JournalEntry[]> {
  const fromOrders: JournalEntry[] = [];
  for (const order of orders) {
    for (const entry of order.history) {
      if (entry.at < since) continue;
      fromOrders.push({ at: entry.at, by: entry.by ?? "", text: entry.text, target: `${order.number} · ${order.customer.name}`, link: `/commandes/${order.id}`, kind: "bon" });
    }
  }
  const fromStock: JournalEntry[] = (await read(await key())).filter((e) => e.at >= since).map((e) => ({ ...e, kind: "stock" }));
  return [...fromOrders, ...fromStock].sort((a, b) => b.at.localeCompare(a.at));
}
