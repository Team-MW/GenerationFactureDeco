/**
 * Analyse du stock : repère les fiches mal rangées ou à corriger, sur les produits tels qu'ils sont à l'instant.
 *
 *   - mal rangé       : le nom annonce un type (« Table basse Romeo ») mais le produit est dans une autre catégorie ;
 *   - sans catégorie  : produit classé nulle part (invisible dès qu'on filtre par catégorie) ;
 *   - catégories en double : la même catégorie écrite de deux façons (« Table basse » / « Tables basses ») ;
 *   - stock négatif, produit en stock sans prix de vente, fiches en double.
 *
 * Rien n'est modifié ici : fonctions pures, utilisables côté serveur comme dans le navigateur.
 * Aucun calcul de prix : on regarde seulement si un prix de vente existe.
 */
import { FALLBACK_CATEGORY } from "./classify";
import { categoryKey, kindFromName, kindOfCategory, modelOf } from "./models";

export interface AuditSource {
  id: string;
  name: string;
  reference: string;
  category: string;
  dimensions: string;
  color: string;
  fabric?: string;
  colorCode?: string;
  orientation?: string;
  location?: string;
  price: number;
  stock: number;
}

export interface AuditItem {
  id: string;
  /** « Table Trinity · 180 × 90 × 75 cm · Noyer ». */
  label: string;
  reference: string;
  category: string;
  stock: number;
}

/** Produits à déplacer d'une catégorie vers une autre. `from` vide = sans catégorie. */
export interface AuditMove {
  from: string;
  to: string;
  /** La catégorie d'arrivée n'existe pas encore : elle sera créée en rangeant. */
  created: boolean;
  items: AuditItem[];
}

export interface AuditTwin {
  /** L'écriture la plus utilisée : celle qu'on garde. */
  keep: string;
  others: { name: string; items: AuditItem[] }[];
}

export interface AuditReport {
  moves: AuditMove[];
  twins: AuditTwin[];
  /** Sans catégorie ou rangés dans « Divers », et le nom ne dit pas où les ranger. */
  uncategorized: AuditItem[];
  negative: AuditItem[];
  /** En stock mais sans prix de vente. */
  unpriced: AuditItem[];
  duplicates: AuditItem[][];
  /** Nombre de points à regarder, tous types confondus. */
  count: number;
}

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Nom de catégorie proposé quand aucune catégorie existante ne correspond au type. */
const DEFAULT_CATEGORY: Record<string, string> = {
  Table: "Tables à manger",
  "Table à manger": "Tables à manger",
  "Table basse": "Tables basses",
  Canapé: "Canapés",
  Lit: "Lits",
  Chaise: "Chaises",
  Buffet: "Buffets",
  Matelas: "Matelas",
  "Meuble TV": "Meubles TV",
  Pouf: "Poufs",
  Fauteuil: "Fauteuils",
};

/** Type écrit ailleurs qu'au début du nom (« Marbella table basse ») : sert seulement à proposer un rangement aux produits sans catégorie. */
const WORDS: [RegExp, string][] = [
  [/\btables? basses?\b/, "Table basse"],
  [/\btables? a manger\b/, "Table à manger"],
  [/\bmeubles? tv\b/, "Meuble TV"],
  [/\btables?\b/, "Table"],
  [/\bcanapes?\b/, "Canapé"],
  [/\bchaises?\b/, "Chaise"],
  [/\bbuffets?\b/, "Buffet"],
  [/\bfauteuils?\b/, "Fauteuil"],
  [/\bpoufs?\b/, "Pouf"],
];

const item = (a: AuditSource): AuditItem => ({ id: a.id, label: [a.name, a.dimensions, a.color].filter(Boolean).join(" · "), reference: a.reference, category: a.category, stock: a.stock });

export function auditStock(rows: AuditSource[]): AuditReport {
  // Catégories existantes, de la plus utilisée à la moins utilisée.
  const counts = new Map<string, number>();
  for (const row of rows) if (row.category) counts.set(row.category, (counts.get(row.category) ?? 0) + 1);
  const categories = [...counts.keys()].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || a.localeCompare(b, "fr"));

  /** Catégorie où ranger un type de meuble : une catégorie existante si possible. « Table » tout court = table à manger. */
  const home = (kind: string): { name: string; created: boolean } => {
    const wanted = plain(kind === "Table" ? "Table à manger" : kind);
    const exact = categories.find((c) => plain(kindOfCategory(c)) === wanted) ?? (kind === "Table" ? categories.find((c) => plain(kindOfCategory(c)) === "table") : undefined);
    return exact ? { name: exact, created: false } : { name: DEFAULT_CATEGORY[kind] ?? kind, created: true };
  };

  // 1. Mal rangés, et sans catégorie dont le nom dit où aller.
  const moves = new Map<string, AuditMove>();
  const uncategorized: AuditItem[] = [];
  for (const row of rows) {
    const fromName = kindFromName(row.name);
    let kind = fromName;
    // « Divers » : là où le classement automatique range ce qu'il n'a pas reconnu. À revoir comme un produit non classé.
    const loose = !row.category || row.category === FALLBACK_CATEGORY;
    if (loose && !kind && !/\+\s*matelas/i.test(row.name)) kind = WORDS.find(([pattern]) => pattern.test(plain(row.name)))?.[1] ?? "";
    if (loose && !kind) {
      uncategorized.push(item(row));
      continue;
    }
    if (!kind) continue;
    // Rangé au bon endroit : la catégorie dit le même type (« Table » va aussi bien en tables à manger qu'en tables basses).
    if (row.category && plain(kindOfCategory(row.category)).startsWith(plain(kind))) continue;
    const target = home(kind);
    if (target.name === row.category) continue;
    const key = `${row.category}→${target.name}`;
    const move = moves.get(key) ?? { from: row.category, to: target.name, created: target.created, items: [] };
    move.items.push(item(row));
    moves.set(key, move);
  }

  // 2. La même catégorie écrite de plusieurs façons.
  const spellings = new Map<string, string[]>();
  for (const category of categories) spellings.set(categoryKey(category), [...(spellings.get(categoryKey(category)) ?? []), category]);
  // On garde l'écriture qui commence par une majuscule ; à défaut, la plus utilisée (les catégories sont déjà triées ainsi).
  const upper = (name: string) => (name[0] !== name[0].toLowerCase() ? 0 : 1);
  const twins: AuditTwin[] = [...spellings.values()]
    .filter((names) => names.length > 1)
    .map((names) => [...names].sort((a, b) => upper(a) - upper(b)))
    .map(([keep, ...others]) => ({ keep, others: others.map((name) => ({ name, items: rows.filter((r) => r.category === name).map(item) })) }));

  // 3. Chiffres à vérifier.
  const negative = rows.filter((r) => r.stock < 0).map(item);
  const unpriced = rows.filter((r) => r.stock > 0 && !(r.price > 0)).map(item);

  // 4. Fiches en double : même modèle, mêmes dimensions, même coloris, même tissu, même côté, même local.
  const same = new Map<string, AuditSource[]>();
  for (const row of rows) {
    const key = [modelOf(row).key, row.dimensions, row.color, row.fabric ?? "", row.colorCode ?? "", row.orientation ?? "", row.location ?? ""].map((part) => plain(part).replace(/\s+/g, " ")).join("|");
    same.set(key, [...(same.get(key) ?? []), row]);
  }
  const duplicates = [...same.values()].filter((group) => group.length > 1).map((group) => group.map(item));

  const byLabel = (a: AuditItem, b: AuditItem) => a.label.localeCompare(b.label, "fr");
  const sortedMoves = [...moves.values()].sort((a, b) => b.items.length - a.items.length || a.to.localeCompare(b.to, "fr"));
  for (const move of sortedMoves) move.items.sort(byLabel);
  const count = sortedMoves.reduce((total, move) => total + move.items.length, 0) + twins.length + uncategorized.length + negative.length + unpriced.length + duplicates.length;
  return { moves: sortedMoves, twins, uncategorized: uncategorized.sort(byLabel), negative: negative.sort(byLabel), unpriced: unpriced.sort(byLabel), duplicates, count };
}
