/**
 * Tout produit du stock appartient à une catégorie : « Sans catégorie » n'existe pas.
 *
 * Un produit enregistré sans catégorie (ajouté depuis un bon de commande, un import, une requête collée dans la base…)
 * est rangé automatiquement, à chaque enregistrement (voir `mutate` dans store.ts). Aucun produit n'est supprimé.
 *
 * Où le ranger, dans cet ordre :
 *   1. la référence du site (« DS-CANAPES-DANGLE-… » = canapés d'angle) ;
 *   2. un mot du nom (« Odessa angle », « Monza 3+2+1 », « Laura + matelas », « Table basse Romeo ») ;
 *   3. une taille de lit (« 160 × 200 ») ;
 *   4. les autres produits du même modèle (« Moreno » rejoint les autres Moreno) ;
 *   5. le fournisseur, s'il vend presque toujours le même type de meuble ;
 *   6. à défaut : « Divers ».
 * Le nom retenu reprend l'écriture d'une catégorie qui existe déjà (« Canapés d’angle ») ; sinon la catégorie est créée.
 *
 * Fonctions pures : aucun accès à la base ici.
 */
import { categoryKey, modelOf } from "./models";

export interface ClassifySource {
  id: string;
  name: string;
  reference: string;
  category: string;
  dimensions: string;
  color: string;
  supplier?: string;
}

/** Catégorie de dernier recours, quand rien ne dit ce qu'est le produit. */
export const FALLBACK_CATEGORY = "Divers";

const plain = (s: string) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Début de la référence du site (collection Shopify) → catégorie. Du plus précis au plus large. */
const REFERENCES: [RegExp, string][] = [
  [/^ds-canapes-d-?angle-/, "Canapés d’angle"],
  [/^ds-salons?-complets?-/, "Salons complets"],
  [/^ds-ensembles?-lits?-et-matelas-/, "Ensembles lit et matelas"],
  [/^ds-canapes-/, "Canapés"],
  [/^ds-lits-/, "Lits"],
  [/^ds-matelas-/, "Matelas"],
  [/^ds-tables-basses-/, "Tables basses"],
  [/^ds-tables-a-manger-/, "Tables à manger"],
  [/^ds-chaises-/, "Chaises"],
  [/^ds-buffets-/, "Buffets"],
  [/^ds-meubles-tv-/, "Meubles TV"],
  [/^ds-poufs-/, "Poufs"],
  [/^ds-fauteuils-/, "Fauteuils"],
  [/^ds-armoires-/, "Armoires"],
];

/** Mots du nom → catégorie. L'ordre compte : « table basse » avant « table », « + matelas » avant « matelas ». */
const WORDS: [RegExp, string][] = [
  [/\+ ?matelas\b|\bensembles? lits?\b/, "Ensembles lit et matelas"],
  [/\bmatelas\b/, "Matelas"],
  [/\bpoufs?\b/, "Poufs"],
  [/\btables? basses?\b|\btables? de salon\b|\bbouts? de canape\b|\bgigognes?\b/, "Tables basses"],
  [/\bmeubles? (tv|tele)\b|\bbancs? tv\b/, "Meubles TV"],
  [/\btables?\b/, "Tables à manger"],
  [/\bchaises?\b|\btabourets?\b/, "Chaises"],
  [/\bfauteuils?\b/, "Fauteuils"],
  [/\bbuffets?\b|\bbahuts?\b|\bvaisseliers?\b/, "Buffets"],
  [/\barmoires?\b|\bdressings?\b/, "Armoires"],
  [/\bcommodes?\b/, "Commodes"],
  [/\bcanapes? d angle\b|\bangle\b|\bmeridienne\b/, "Canapés d’angle"],
  // « 3+2+1 », « 3+3+1 », « salon » : un salon complet (canapés + fauteuil).
  [/\bsalons?\b|\b\d ?\+ ?\d( ?\+ ?\d)?\b/, "Salons complets"],
  [/\blits?\b|\bsommiers?\b|\btetes? de lit\b/, "Lits"],
  [/\bcanapes?\b|\bsofas?\b|\bconvertibles?\b|\bbanquettes?\b/, "Canapés"],
  [/\bmiroirs?\b|\btableaux?\b|\bvases?\b|\blampes?\b|\blampadaires?\b|\bluminaires?\b|\bsuspensions?\b|\btapis\b|\bcoussins?\b|\bplaids?\b|\bhorloges?\b|\bbougies?\b|\bplantes?\b|\bdeco(ration)?s?\b/, "Décoration"],
];

/** Taille de lit (« 160 × 200 », « 90x190 ») : sans autre indice, c'est un lit. */
const BED_SIZE = /\b(80|90|100|120|140|160|180|200) ?[x×*] ?(190|200|210)\b/;

/** Catégorie évidente d'après la fiche seule (référence, nom, taille), ou vide. */
export function categoryFromSheet(article: Pick<ClassifySource, "name" | "reference" | "dimensions">): string {
  const reference = plain(article.reference).replace(/\s+/g, "-");
  const fromReference = REFERENCES.find(([pattern]) => pattern.test(reference))?.[1];
  if (fromReference) return fromReference;
  const name = plain(article.name);
  const fromName = WORDS.find(([pattern]) => pattern.test(name))?.[1];
  if (fromName) return fromName;
  if (BED_SIZE.test(plain(`${article.name} ${article.dimensions}`))) return "Lits";
  return "";
}

/** Nom du modèle seul (« Moreno », « Odessa »), sans le type : la clé de `modelOf` contient la catégorie, absente ici. */
const modelName = (article: ClassifySource) => plain(modelOf({ name: article.name, dimensions: article.dimensions, color: article.color }).model).replace(/[^a-z0-9]+/g, " ").trim();

/** La catégorie la plus fréquente d'une liste, si elle pèse au moins `share` du total (sinon vide). */
function dominant(categories: string[], share: number): string {
  if (categories.length === 0) return "";
  const counts = new Map<string, number>();
  for (const category of categories) counts.set(category, (counts.get(category) ?? 0) + 1);
  const [best, count] = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr"))[0];
  return count / categories.length >= share ? best : "";
}

/**
 * Range les produits sans catégorie (la liste est modifiée sur place). Renvoie ce qui a été rangé, pour le journal.
 * Les produits qui ont déjà une catégorie ne sont jamais touchés.
 */
export function fillCategories<T extends ClassifySource>(articles: T[]): { article: T; category: string }[] {
  const missing = articles.filter((a) => !String(a.category ?? "").trim());
  if (missing.length === 0) return [];
  const classified = articles.filter((a) => String(a.category ?? "").trim());
  // Écriture déjà en place pour chaque catégorie (« Canapés d’angle » plutôt que « Canapés d'angle »).
  const spelling = new Map<string, string>();
  for (const a of classified) if (!spelling.has(categoryKey(a.category))) spelling.set(categoryKey(a.category), a.category.trim());
  const spelled = (wanted: string) => spelling.get(categoryKey(wanted)) ?? wanted;
  const byModel = new Map<string, string[]>();
  // Premier mot du nom seul (« moreno » pour « Moreno beige », quand la couleur est écrite dans le nom).
  const byFirstWord = new Map<string, string[]>();
  const firstWord = (model: string) => (model.split(" ")[0].length >= 4 ? model.split(" ")[0] : "");
  const bySupplier = new Map<string, string[]>();
  for (const a of classified) {
    const model = modelName(a);
    if (model) byModel.set(model, [...(byModel.get(model) ?? []), a.category.trim()]);
    const word = firstWord(model);
    if (word) byFirstWord.set(word, [...(byFirstWord.get(word) ?? []), a.category.trim()]);
    const supplier = plain(a.supplier ?? "");
    if (supplier) bySupplier.set(supplier, [...(bySupplier.get(supplier) ?? []), a.category.trim()]);
  }

  const done: { article: T; category: string }[] = [];
  for (const article of missing) {
    const fromSheet = categoryFromSheet(article);
    const model = modelName(article);
    const supplier = plain(article.supplier ?? "");
    const suppliers = supplier ? (bySupplier.get(supplier) ?? []) : [];
    const category =
      (fromSheet && spelled(fromSheet)) ||
      (model && dominant(byModel.get(model) ?? [], 0.5)) ||
      (firstWord(model) && dominant(byFirstWord.get(firstWord(model)) ?? [], 0.6)) ||
      (suppliers.length >= 3 && dominant(suppliers, 0.6)) ||
      spelled(FALLBACK_CATEGORY);
    article.category = category;
    done.push({ article, category });
  }
  return done;
}
