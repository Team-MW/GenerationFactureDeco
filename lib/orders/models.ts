/**
 * Modèle d'un produit : « Canapé Orion », « Lit Aristo », « Table basse Marbella ».
 *
 * Dans le stock, un même nom sert à des produits différents (« Teddy » est un canapé et une chaise, « Marbella » un
 * canapé et une table basse) et un même canapé est rangé sous plusieurs noms (« Orion angle », « Orion salon »,
 * « Orion pouf »). Ce fichier donne à chaque article :
 *   - `title`  : le type de meuble + le nom du modèle (« Canapé Orion ») ; c'est ce qu'on affiche et ce qui regroupe ;
 *   - `detail` : ce qui distingue l'article dans son modèle (« Angle droit », « 3+3+1 », « Pouf », « 160 × 200 »).
 *
 * Rien n'est modifié dans la base : tout est déduit de la catégorie, du nom et des dimensions de l'article.
 * Fonctions pures, sans dépendance : utilisables côté serveur comme dans le navigateur.
 */

export interface ModelSource {
  name: string;
  category?: string;
  dimensions?: string;
  color?: string;
}

export interface ModelInfo {
  /** Type de meuble, au singulier : « Canapé », « Lit », « Table basse »… Vide si on ne sait pas. */
  kind: string;
  /** Nom du modèle, sans le type ni la version : « Orion ». */
  model: string;
  /** « Canapé Orion » : à afficher partout à la place du nom brut. */
  title: string;
  /** Clé de regroupement : deux articles du même modèle ont la même. */
  key: string;
  /** Ce qui distingue l'article dans son modèle : « Angle droit », « 3+2+1 · 250 × 205 × 100 cm ». Peut être vide. */
  detail: string;
  /** Première partie du détail (« Angle droit », « 3+2+1 », « 160 × 200 ») : sert à résumer un modèle. */
  config: string;
}

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const capital = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Catégorie → type de meuble. Canapés droits, canapés d'angle et salons complets sont tous des « Canapé ». */
const CATEGORY_KINDS: [RegExp, string][] = [
  [/^(canapes?( d.angle)?|salons?( complets?)?|angles?)$/, "Canapé"],
  [/^(lits?|ensembles? lits? et matelas)$/, "Lit"],
  [/^matelas$/, "Matelas"],
  [/^tables? a manger$/, "Table à manger"],
  [/^tables? basses?$/, "Table basse"],
  [/^chaises?$/, "Chaise"],
  [/^buffets?$/, "Buffet"],
  [/^meubles? tv$/, "Meuble TV"],
  [/^poufs?$/, "Pouf"],
];

/** Début de nom qui dit déjà le type (« Lit Aristo », « Table basse Ambre ») : [motif, type, détail éventuel]. Du plus long au plus court. */
const NAME_PREFIXES: [RegExp, string, string][] = [
  [/^tables? basses? gigognes\s+/i, "Table basse", "Gigognes"],
  [/^tables? basses?\s+/i, "Table basse", ""],
  [/^tables? [aà] manger\s+/i, "Table à manger", ""],
  [/^tables? rondes?\s+/i, "Table", "Ronde"],
  [/^tables?\s+/i, "Table", ""],
  [/^canap[eé]s? d.angle\s+/i, "Canapé", "Angle"],
  [/^canap[eé]s?\s+/i, "Canapé", ""],
  [/^salons?\s+/i, "Canapé", ""],
  [/^lits?\s+/i, "Lit", ""],
  [/^chaises?\s+/i, "Chaise", ""],
  [/^buffets?\s+/i, "Buffet", ""],
  [/^matelas\s+/i, "Matelas", ""],
  [/^meubles? tv\s+/i, "Meuble TV", ""],
  [/^poufs?\s+/i, "Pouf", ""],
  [/^fauteuils?\s+/i, "Fauteuil", ""],
];

/** Mots du nom qui décrivent une version, pas le modèle : « Orion angle », « Anastasia rallonge ». */
const VERSION_WORDS = new Set(["angle", "salon", "pouf", "inverse", "rallonge", "ceramique", "gigognes", "seul", "ronde"]);
/** Tissus écrits dans le nom (« Grande Cremona », « Grande KR3888 ») : c'est une version du même modèle. */
const FABRIC_WORD = /^(cremona|tiffany|posso|soft|simili|kr\d+)$/;
const isVersionWord = (word: string) => VERSION_WORDS.has(plain(word)) || FABRIC_WORD.test(plain(word));

/** Deux écritures du même modèle (celle de gauche est ramenée à celle de droite). */
const MODEL_ALIASES: Record<string, string> = { ermes: "Hermes", poza: "Pola" };

/** « Tables d'appoint » → « Table d'appoint » : type déduit d'une catégorie inconnue. */
function singular(category: string): string {
  return category
    .trim()
    .split(/\s+/)
    .map((word) => (word.length > 3 && /[^aiusS]s$/.test(word) ? word.slice(0, -1) : word.length > 4 && /eaux$/.test(word) ? word.slice(0, -1) : word))
    .join(" ");
}

export function kindOfCategory(category: string): string {
  const key = plain(category).replace(/[’']/g, "'");
  if (!key) return "";
  return CATEGORY_KINDS.find(([pattern]) => pattern.test(key))?.[1] ?? capital(singular(category));
}

/**
 * Filtre « Canapés » des listes du stock : un seul choix qui montre tous les canapés, qu'ils soient rangés en
 * « Canapés », « Canapés d'angle » ou « Salons complets ». Pratique pour l'inventaire.
 */
export const SOFAS_FILTER = "groupe:canapes";
export const isSofaCategory = (category: string) => kindOfCategory(category) === "Canapé";

/** Le produit de cette catégorie passe-t-il le filtre choisi (une catégorie, ou le groupe « Canapés ») ? */
export const matchesCategory = (filter: string, category: string) => (filter === SOFAS_FILTER ? isSofaCategory(category) : category === filter);

/**
 * Choix du filtre par catégorie, dans l'ordre alphabétique. Quand plusieurs catégories sont des canapés, elles sont
 * précédées d'un choix « Canapés (tous) » qui les réunit, et affichées en retrait juste dessous.
 */
export function categoryOptions(categories: string[]): { value: string; label: string; sub: boolean }[] {
  const sorted = [...categories].sort((a, b) => a.localeCompare(b, "fr"));
  const sofas = sorted.filter(isSofaCategory);
  if (sofas.length < 2) return sorted.map((c) => ({ value: c, label: c, sub: false }));
  const others = sorted.filter((c) => !isSofaCategory(c));
  const at = others.findIndex((c) => c.localeCompare("Canapés", "fr") > 0);
  const group = [{ value: SOFAS_FILTER, label: "Canapés (tous)", sub: false }, ...sofas.map((c) => ({ value: c, label: c, sub: true }))];
  const before = at === -1 ? others : others.slice(0, at);
  const after = at === -1 ? [] : others.slice(at);
  return [...before.map((c) => ({ value: c, label: c, sub: false })), ...group, ...after.map((c) => ({ value: c, label: c, sub: false }))];
}

/** Type annoncé au début du nom (« Table basse Romeo » → « Table basse »). Vide si le nom ne commence pas par un type. */
export function kindFromName(name: string): string {
  const clean = name.trim().replace(/\s+/g, " ");
  const prefix = NAME_PREFIXES.find(([pattern]) => pattern.test(clean));
  return prefix && clean.replace(prefix[0], "").trim() ? prefix[1] : "";
}

/** Deux catégories écrites différemment (« Table basse », « tables basses ») ont la même clé. */
export const categoryKey = (category: string) => plain(singular(category)).replace(/[^a-z0-9]+/g, " ").trim();

const hasConfig = (dimensions: string) => /\d\s*\+\s*(\d|l)/i.test(dimensions) || /l\s*\+\s*\d/i.test(dimensions);

/** Type, modèle et détail d'un article. */
export function modelOf(article: ModelSource): ModelInfo {
  const dimensions = (article.dimensions ?? "").trim();
  let name = article.name.trim().replace(/\s+/g, " ");
  // Version lue dans le nom : `before` se place avant les dimensions (« Angle »), `after` après (tissu, finition).
  const before: string[] = [];
  const after: string[] = [];

  // 1. « Paco + matelas Paco » : le lit Paco, vendu avec son matelas.
  let mattress = "";
  const withMattress = name.match(/^(.+?)\s*\+\s*matelas\s+(.+)$/i);
  if (withMattress) {
    name = withMattress[1].trim();
    mattress = `avec matelas ${withMattress[2].trim()}`;
  }

  // 2. Le type écrit au début du nom (« Lit Aristo ») est retiré : il revient devant, toujours écrit pareil.
  let prefixKind = "";
  const prefix = NAME_PREFIXES.find(([pattern]) => pattern.test(name));
  if (prefix && name.replace(prefix[0], "").trim()) {
    name = name.replace(prefix[0], "").trim();
    prefixKind = prefix[1];
    if (prefix[2]) before.push(prefix[2]);
  }

  // 3. Les mots de version (« angle », « salon », « pouf », un tissu) et ce qui les suit quittent le nom du modèle.
  const words = name.split(" ");
  const cut = words.findIndex((word, index) => index > 0 && isVersionWord(word));
  let model = (cut > 0 ? words.slice(0, cut) : words).join(" ");
  if (cut > 0) {
    const rest = words.slice(cut);
    let end = 0;
    while (end < rest.length && isVersionWord(rest[end])) end += 1;
    const head = rest.slice(0, end);
    // « salon » ne dit rien de plus que « 3+2+1 » ; « seul » ne dit rien.
    const version = head.filter((word) => !FABRIC_WORD.test(plain(word)) && plain(word) !== "seul" && !(plain(word) === "salon" && hasConfig(dimensions))).join(" ");
    if (version) before.push(capital(version));
    const tail = rest.slice(end).join(" ");
    if (tail) after.push(capital(tail));
    const fabric = head.filter((word) => FABRIC_WORD.test(plain(word))).join(" ");
    if (fabric) after.push(capital(fabric));
  }
  model = MODEL_ALIASES[plain(model)] ?? model;

  // 4. Type : celui de la catégorie, sauf si le nom en annonce un autre (« Matelas Cosmos » rangé dans les lits).
  const categoryKind = kindOfCategory(article.category ?? "");
  const kind = prefixKind && !plain(categoryKind).startsWith(plain(prefixKind)) ? prefixKind : categoryKind || prefixKind;

  // 5. Détail : version lue dans le nom, puis dimensions ou configuration, puis matelas. Sans répétition.
  const sizes = dimensions.split(" · ").map((part) => part.trim()).filter(Boolean);
  const hasSide = sizes.some((part) => plain(part).startsWith("angle"));
  const isPouf = before.some((part) => plain(part) === "pouf");
  const seen = new Set<string>();
  const detail = [...before.filter((part) => !(hasSide && plain(part) === "angle") && !(kind === "Pouf" && plain(part) === "pouf")), ...sizes.filter((part) => !(isPouf && plain(part) === "p")), ...after, mattress]
    .filter((part) => part && !seen.has(plain(part)) && seen.add(plain(part)))
    .join(" · ");

  const title = [kind, model].filter(Boolean).join(" ");
  return { kind, model, title, key: `${plain(kind)}|${plain(model).replace(/[^a-z0-9]+/g, " ").trim()}`, detail, config: detail.split(" · ")[0] ?? "" };
}

/** « Canapé Orion » : le nom à afficher pour un article. */
export const modelTitle = (article: ModelSource) => modelOf(article).title;

/** Désignation complète : « Canapé Teddy · Angle droit · Cremona 06 ». */
export const modelLabel = (article: ModelSource) => {
  const info = modelOf(article);
  const color = (article.color ?? "").trim();
  // Un tissu déjà écrit dans le nom (« Italian Angle Simili ») n'est pas répété avec le coloris.
  const detail = info.detail.split(" · ").filter((part) => part && plain(part) !== plain(color)).join(" · ");
  return [info.title, detail, color].filter(Boolean).join(" · ");
};

export interface ModelGroup<T> {
  key: string;
  kind: string;
  model: string;
  title: string;
  items: { row: T; info: ModelInfo }[];
}

/**
 * Regroupe des articles par modèle. Le pouf d'un canapé (« Orion pouf ») rejoint son canapé ; un pouf sans canapé
 * du même nom reste un « Pouf ».
 */
export function groupModels<T extends ModelSource>(rows: T[]): ModelGroup<T>[] {
  const infos = rows.map((row) => ({ row, info: modelOf(row) }));
  const sofas = new Set(infos.filter(({ info }) => info.kind === "Canapé").map(({ info }) => info.key.split("|")[1]));
  const groups = new Map<string, ModelGroup<T>>();
  for (const item of infos) {
    let { info } = item;
    const name = info.key.split("|")[1];
    if (info.kind === "Pouf" && sofas.has(name)) {
      const detail = ["Pouf", ...info.detail.split(" · ").filter((part) => part && plain(part) !== "pouf")].join(" · ");
      info = { ...info, kind: "Canapé", title: `Canapé ${info.model}`, key: `canape|${name}`, detail, config: "Pouf" };
    }
    const group = groups.get(info.key) ?? { key: info.key, kind: info.kind, model: info.model, title: info.title, items: [] };
    group.items.push({ row: item.row, info });
    groups.set(info.key, group);
  }
  const text = (a: string, b: string) => a.localeCompare(b, "fr", { numeric: true, sensitivity: "base" });
  for (const group of groups.values()) group.items.sort((a, b) => text(a.info.detail, b.info.detail) || text(a.row.color ?? "", b.row.color ?? ""));
  return [...groups.values()].sort((a, b) => text(a.kind, b.kind) || text(a.model, b.model));
}

/** Résumé d'un modèle : pièces par version (« Angle droit 12 · Angle gauche 9 · 3+2+1 4 »), dans l'ordre des versions. */
export function configSummary<T>(group: ModelGroup<T>, stockOf: (row: T) => number): [string, number][] {
  const totals = new Map<string, number>();
  for (const { row, info } of group.items) totals.set(info.config || "Standard", (totals.get(info.config || "Standard") ?? 0) + stockOf(row));
  return [...totals];
}
