/**
 * Lecture d'un inventaire fournisseur (« Modèle, Référence, Couleur / Tissu, Type, Qté ShowRoom, Qté Stock,
 * Qté Actuelle, Statut, Fournisseur ») et rapprochement avec les produits déjà enregistrés.
 * Utilisable dans le navigateur (aperçu) comme sur le serveur (import) : les deux font exactement le même calcul.
 *
 * Dans ces fichiers, la « référence » n'est pas un code produit : c'est le code de couleur chez le fournisseur.
 * Un produit est donc identifié par modèle + configuration + côté de l'angle + tissu + code couleur + fournisseur.
 */

export interface InventoryLine {
  /** Numéro de la ligne dans le fichier. */
  row: number;
  /** Les cellules telles qu'elles sont écrites dans le fichier. */
  raw: { model: string; code: string; color: string; type: string; supplier: string };
  name: string;
  category: string;
  /** Configuration lisible : « Angle droit », « 3+2+1 »… */
  dimensions: string;
  /** Côté de l'angle : « AD », « AG », ou le type du fichier s'il est autre. Vide si sans objet. */
  orientation: string;
  fabric: string;
  /** Code couleur du fournisseur, sur deux chiffres au moins (« 02 »). */
  colorCode: string;
  /** Coloris lisible partout dans le logiciel : « Cremona 02 », « Gold 01 »… */
  color: string;
  supplier: string;
  /** Pièces exposées au showroom, comprises dans `stock`. */
  showroom: number;
  /** Quantité totale disponible (showroom + réserve). */
  stock: number;
  /** Référence unique fabriquée à partir de l'identité du produit : réimporter le fichier ne crée pas de doublon. */
  reference: string;
  /** Points à vérifier sur cette ligne. */
  notes: string[];
}

/** Tissus connus : le nom du fichier (ou son abréviation) → nom affiché. */
const FABRICS: Record<string, string> = { cremona: "Cremona", cremo: "Cremona", tiffany: "Tiffany", posso: "Posso", soft: "Soft" };
const SIDES: Record<string, string> = { AD: "Angle droit", AG: "Angle gauche" };

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const title = (s: string) => s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, sep: string, letter: string) => sep + letter.toUpperCase());
const slug = (parts: string[]) => parts.filter(Boolean).map((p) => plain(p).replace(/\+/g, "-").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")).filter(Boolean).join("-").toUpperCase();
const padCode = (code: string) => (/^\d$/.test(code) ? `0${code}` : code);
const isConfig = (token: string) => /^\d(\+\d)+$/.test(token);
const quantity = (value: string | undefined) => Math.min(99999, Math.max(0, Math.trunc(Number(String(value ?? "").replace(/\s/g, "")) || 0)));

function cells(text: string, separator: string): string[][] {
  return text.split(/\r?\n/).map((line) => line.split(separator).map((cell) => cell.trim().replace(/^"|"$/g, "")));
}

/** true si le fichier ressemble à un inventaire fournisseur (et non au fichier de produits habituel). */
export function isInventory(raw: string): boolean {
  const head = plain(raw.slice(0, 600));
  return head.includes("modele") && (head.includes("showroom") || head.includes("couleur / tissu") || head.includes("qte actuelle"));
}

export function parseInventory(raw: string): { lines: InventoryLine[]; category: string } {
  const text = raw.replace(/^﻿/, "");
  const firstLines = text.split(/\r?\n/).slice(0, 6).join("\n");
  const separator = firstLines.split(";").length > firstLines.split(",").length ? ";" : ",";
  const rows = cells(text, separator);
  const headerIndex = rows.findIndex((row) => row.some((cell) => plain(cell) === "modele"));
  if (headerIndex < 0) throw new Error("Colonne « Modèle » introuvable dans le fichier d'inventaire.");
  const header = rows[headerIndex].map(plain);
  const find = (...names: string[]) => header.findIndex((cell) => names.some((name) => cell.includes(name)));
  const col = { model: find("modele"), code: find("reference", "ref"), color: find("couleur", "tissu"), type: find("type"), showroom: find("showroom"), reserve: find("qte stock", "stock"), total: find("actuelle", "total"), supplier: find("fournisseur") };

  // Le titre du fichier (« INVENTAIRE CANAPÉS ») donne la famille de produits.
  const heading = rows.slice(0, headerIndex).map((row) => row.join(" ")).join(" ");
  const family = title((heading.match(/inventaire\s+(.+)/i)?.[1] ?? "Canapés").trim());
  const sofas = plain(family).startsWith("canape");

  const lines: InventoryLine[] = [];
  rows.slice(headerIndex + 1).forEach((row, offset) => {
    const at = (index: number) => (index >= 0 ? (row[index] ?? "").trim() : "");
    const model = at(col.model);
    if (!model) return; // ligne vide ou ligne de totaux
    const notes: string[] = [];

    // Le modèle contient parfois le tissu, la configuration ou le côté : « LYON AG CREMONA », « LISA 3+2+1 ».
    let fabric = "";
    let config = "";
    let orientation = "";
    let angle = false;
    const nameTokens: string[] = [];
    for (const token of model.split(/\s+/)) {
      const key = plain(token);
      if (FABRICS[key]) fabric = FABRICS[key];
      else if (isConfig(token)) config = token;
      else if (key === "angle") angle = true;
      else if (token === "AG" || token === "AD") orientation = token;
      else nameTokens.push(token);
    }

    const type = at(col.type).toUpperCase();
    if (type) {
      if (orientation && orientation !== type) notes.push(`Le modèle indique ${orientation} mais la colonne Type indique ${type}.`);
      orientation = type;
      if (!SIDES[type]) notes.push(`Type « ${type} » inconnu (ni AD ni AG) : gardé tel quel, à vérifier.`);
    }

    // Colonne « Couleur / Tissu » : un tissu (« CREMONA », « cremo 06 ») ou un nom de couleur (« GOLD », « BEIGE »).
    const colorCell = at(col.color);
    const colorWords = colorCell.split(/\s+/).filter(Boolean);
    let colorName = "";
    let declaredCode = "";
    for (const word of colorWords) {
      const key = plain(word);
      if (FABRICS[key]) {
        if (fabric && fabric !== FABRICS[key]) notes.push(`Deux tissus sur la ligne : ${fabric} et ${FABRICS[key]}.`);
        fabric = FABRICS[key];
      } else if (/^\d+$/.test(word)) declaredCode = padCode(word);
      else colorName = [colorName, title(word)].filter(Boolean).join(" ");
    }

    const colorCode = padCode(at(col.code));
    if (!colorCode) notes.push("Pas de référence couleur.");
    if (declaredCode && colorCode && declaredCode !== colorCode) notes.push(`La colonne Couleur indique « ${colorCell} » mais la référence est ${colorCode} : les deux sont gardés.`);

    const supplier = at(col.supplier).toUpperCase();
    if (!supplier) notes.push("Fournisseur non indiqué.");

    const showroom = quantity(at(col.showroom));
    const reserve = quantity(at(col.reserve));
    const total = col.total >= 0 && at(col.total) !== "" ? quantity(at(col.total)) : showroom + reserve;
    if (total !== showroom + reserve) notes.push(`Quantités incohérentes : showroom ${showroom} + stock ${reserve} ≠ actuelle ${total}. La quantité actuelle est retenue.`);

    const name = title(nameTokens.join(" ")) || title(model);
    const side = orientation ? (SIDES[orientation] ?? `Angle ${orientation}`) : angle ? "Angle" : "";
    const dimensions = [config, side].filter(Boolean).join(" · ");
    const category = !sofas ? family : side ? "Canapés d’angle" : config ? "Salons complets" : "Canapés";
    const tint = [fabric, colorName].filter(Boolean).join(" ");
    const color = declaredCode && declaredCode !== colorCode ? `${tint} ${declaredCode} (réf. ${colorCode})`.trim() : [tint, colorCode].filter(Boolean).join(" ");

    lines.push({
      row: headerIndex + offset + 2,
      raw: { model, code: at(col.code), color: colorCell, type: at(col.type), supplier: at(col.supplier) },
      name,
      category,
      dimensions,
      orientation,
      fabric,
      colorCode,
      color,
      supplier,
      showroom: Math.min(showroom, total),
      stock: total,
      reference: `DS-INV-${slug([name, config, angle && !orientation ? "angle" : "", orientation, fabric, colorName, declaredCode && declaredCode !== colorCode ? `t${declaredCode}` : "", colorCode, supplier])}`,
      notes,
    });
  });
  if (lines.length === 0) throw new Error("Aucun produit trouvé dans le fichier d'inventaire.");

  // Deux lignes pour le même produit : la seconde ne doit pas écraser la première en silence.
  const seen = new Map<string, InventoryLine>();
  for (const line of lines) {
    const first = seen.get(line.reference);
    if (first) line.notes.push(`Même produit que la ligne ${first.row} : les quantités des deux lignes sont additionnées.`);
    else seen.set(line.reference, line);
  }
  return { lines, category: family };
}

/** Ce qu'il faut connaître d'un produit déjà enregistré pour le rapprocher d'une ligne d'inventaire. */
export interface KnownArticle {
  id: string;
  name: string;
  reference: string;
  dimensions: string;
  color: string;
  fabric?: string;
  colorCode?: string;
  orientation?: string;
}

/** Identité d'un produit du catalogue, déduite de sa fiche (« Teddy · Angle droit · Cremona 06 »). */
function identity(article: KnownArticle) {
  const words = `${article.color}`.split(/\s+/).filter(Boolean);
  const fabric = article.fabric || words.map((w) => FABRICS[plain(w)]).find(Boolean) || article.name.split(/\s+/).map((w) => FABRICS[plain(w)]).find(Boolean) || "";
  const code = article.colorCode || padCode(words.filter((w) => /^\d+$/.test(w)).pop() ?? "");
  const colorName = plain(words.filter((w) => !FABRICS[plain(w)] && !/^\d+$/.test(w)).join(" "));
  const dims = plain(article.dimensions);
  const orientation = article.orientation || (dims.includes("droit") ? "AD" : dims.includes("gauche") ? "AG" : "");
  const config = (article.dimensions.match(/[\dL](\+[\dL])+/i)?.[0] ?? "").toUpperCase();
  const name = plain(article.name.split(/\s+/).filter((w) => !FABRICS[plain(w)] && !["angle", "salon", "canape", "inverse"].includes(plain(w))).join(" "));
  return { name, fabric, code, colorName, orientation, angle: dims.includes("angle") || plain(article.name).includes("angle"), config };
}

/**
 * Rapproche chaque ligne d'un produit déjà enregistré. Une ligne n'est rattachée que si un seul produit lui
 * correspond, et réciproquement : au moindre doute, elle devient un nouveau produit (rien n'est fusionné à tort).
 * Renvoie, pour chaque ligne (dans l'ordre), l'identifiant du produit mis à jour, ou null pour une création.
 */
export function matchInventory(lines: InventoryLine[], articles: KnownArticle[]): (string | null)[] {
  const byReference = new Map(articles.filter((a) => a.reference).map((a) => [a.reference.toLowerCase(), a.id]));
  const catalogue = articles.filter((a) => !a.reference.toUpperCase().startsWith("DS-INV-")).map((a) => ({ id: a.id, ...identity(a) }));
  const candidates = lines.map((line) => {
    const exact = byReference.get(line.reference.toLowerCase());
    if (exact) return [exact];
    const config = (line.dimensions.match(/\d(\+\d)+/)?.[0] ?? "").toUpperCase();
    const colorName = plain(line.color.split(/\s+/).filter((w) => !FABRICS[plain(w)] && !/\d/.test(w)).join(" "));
    return catalogue
      .filter((known) => known.name === plain(line.name))
      .filter((known) => known.config === config)
      .filter((known) => (line.orientation ? known.orientation === line.orientation || (known.orientation === "" && known.angle) : known.orientation === "" && !known.angle) || (!line.orientation && line.dimensions.includes("Angle") && known.angle && known.orientation === ""))
      .filter((known) => !known.fabric || !line.fabric || known.fabric === line.fabric)
      .filter((known) => (known.code ? known.code === line.colorCode : known.colorName !== "" && known.colorName === colorName))
      .map((known) => known.id);
  });
  const uses = new Map<string, number>();
  candidates.forEach((ids, index) => {
    // Réimport (référence identique) : toujours rattaché. Sinon, un seul candidat exigé.
    if (ids.length === 1 && !byReference.has(lines[index].reference.toLowerCase())) uses.set(ids[0], (uses.get(ids[0]) ?? 0) + 1);
  });
  return candidates.map((ids, index) => {
    if (byReference.has(lines[index].reference.toLowerCase())) return ids[0];
    return ids.length === 1 && uses.get(ids[0]) === 1 ? ids[0] : null;
  });
}
