/**
 * Corbeille du stock. « Supprimer » un article le retire seulement de l'affichage : sa fiche complète est gardée ici
 * (nom, prix, stock, coûts, local…) et on peut la remettre dans le stock telle qu'elle était, avec le même identifiant
 * (les anciens bons qui le citent le retrouvent, sa photo aussi).
 *
 * Rangée dans la table des paramètres (clé « gestion_corbeille », « gestion_corbeille_test » en mode test),
 * ou dans data/corbeille.json sans base de données.
 */
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, READ_ONLY, ensureDataDir } from "../settings";
import { USES_SUPABASE, readValue, writeValue } from "../supabase";
import { currentScope } from "./store";
import type { Article } from "./types";

export interface TrashedArticle {
  article: Article;
  /** Quand et par qui il a été retiré du stock. */
  at: string;
  by: string;
}

/** Ce que l'écran Stock affiche d'un article de la corbeille. */
export interface TrashLine {
  id: string;
  label: string;
  reference: string;
  category: string;
  stock: number;
  price: number;
  at: string;
  by: string;
}

/** Au-delà, les plus anciens sortent de la corbeille. */
const KEPT = 800;
const FILE = path.join(DATA_DIR, "corbeille.json");
const memory = globalThis as unknown as { __trash?: Record<string, unknown> };
const key = async () => ((await currentScope()) === "test" ? "gestion_corbeille_test" : "gestion_corbeille");

function localAll(): Record<string, unknown> {
  if (READ_ONLY) return (memory.__trash ??= {});
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return {};
  }
}

async function read(): Promise<TrashedArticle[]> {
  const name = await key();
  const value = USES_SUPABASE ? await readValue<{ list?: TrashedArticle[] }>(name) : ((localAll()[name] as { list?: TrashedArticle[] } | undefined) ?? null);
  return Array.isArray(value?.list) ? value.list.filter((entry) => entry?.article && typeof entry.article.id === "string") : [];
}

async function write(list: TrashedArticle[]): Promise<void> {
  const name = await key();
  const value = { list: list.slice(0, KEPT) };
  if (USES_SUPABASE) return writeValue(name, value);
  const all = localAll();
  all[name] = value;
  if (!READ_ONLY) {
    ensureDataDir();
    fs.writeFileSync(FILE, JSON.stringify(all));
  }
}

/** Les articles retirés du stock, le plus récent d'abord. */
export async function getTrash(): Promise<TrashLine[]> {
  return (await read()).map(({ article, at, by }) => ({ id: article.id, label: [article.name, article.dimensions, article.color].filter(Boolean).join(" · "), reference: article.reference, category: article.category, stock: article.stock, price: article.price, at, by }));
}

/** Garde la fiche d'un article qu'on retire du stock. */
export async function addToTrash(article: Article, by: string): Promise<void> {
  const list = (await read()).filter((entry) => entry.article.id !== article.id);
  await write([{ article, at: new Date().toISOString(), by }, ...list]);
}

/** La fiche gardée d'un article, ou null s'il n'est pas dans la corbeille. */
export async function trashed(articleId: string): Promise<Article | null> {
  return (await read()).find((entry) => entry.article.id === articleId)?.article ?? null;
}

/** Sort un article de la corbeille (après l'avoir remis dans le stock). */
export async function removeFromTrash(articleId: string): Promise<void> {
  const list = await read();
  if (list.some((entry) => entry.article.id === articleId)) await write(list.filter((entry) => entry.article.id !== articleId));
}
