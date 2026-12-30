/**
 * Accès par personne : chaque compte n'ouvre que les espaces du logiciel dont il a besoin.
 *
 * L'accès d'un compte est rangé dans Clerk, dans ses « public metadata », sous la clé `acces` :
 *   - "tout"                     → Direction : tout le logiciel, y compris les Paramètres et le réglage des accès ;
 *   - ["livreur", "sav"]         → seulement ces espaces ;
 *   - rien                       → aucun espace à lui.
 * Les « Numéros utiles », le « Pointage » et « Mon planning » (ses propres horaires) sont ouverts à tout compte connecté,
 * quel que soit son accès : ils ne se règlent pas.
 *
 * Ce fichier ne contient que des règles, sans dépendance : il sert au contrôle à l'entrée du site (proxy.ts),
 * à l'accueil (tuiles affichées) et à la page de réglage des accès.
 */

export const SECTION_KEYS = ["commandes", "chiffre-affaire", "clients", "stock", "magasin", "planning", "magasinier", "livreur", "sav", "lenbox"] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

export interface Access {
  /** Direction : tout le logiciel, Paramètres compris. */
  all: boolean;
  /** Espaces ouverts quand `all` est faux. */
  sections: SectionKey[];
}

export const FULL_ACCESS: Access = { all: true, sections: [] };
export const NO_ACCESS: Access = { all: false, sections: [] };

/** Les espaces qui se règlent, dans l'ordre des tuiles de l'accueil. `hint` : ce que la personne y voit, dit simplement. */
export const SECTIONS: { key: SectionKey; label: string; hint: string }[] = [
  { key: "commandes", label: "Gestion commandes", hint: "Bons de commande, nouveau bon, livraisons à programmer" },
  { key: "chiffre-affaire", label: "Chiffre d'affaires", hint: "Chiffre d'affaires, encaissements et cockpit des ventes" },
  { key: "clients", label: "Clients", hint: "Fiches clients, leur historique et la carte des clients" },
  { key: "stock", label: "Stock", hint: "Stock, arrivages, et aussi prix d'achat, marges et charges" },
  { key: "magasin", label: "Magasin en 3D", hint: "Plan du magasin et équipe en direct" },
  { key: "planning", label: "Planning du personnel", hint: "Horaires de toute l'équipe et heures D / B. Sans cette case, chacun ne voit que son propre planning" },
  { key: "magasinier", label: "Magasinier", hint: "Commandes à préparer" },
  { key: "livreur", label: "Livreur", hint: "Tournée du jour et confirmation des livraisons" },
  { key: "sav", label: "SAV", hint: "Demandes de service après-vente" },
  { key: "lenbox", label: "Gestion Lenbox", hint: "Factures Lenbox et statistiques" },
];

/**
 * Adresse → espace qu'il faut avoir pour l'ouvrir. La règle la plus précise gagne (« /commandes/stock » avant « /commandes »).
 *   - "ouvert"    : tout compte connecté ;
 *   - "direction" : Direction seulement.
 * Une adresse qui n'est dans aucune règle est réservée à la Direction.
 */
const RULES: [string, SectionKey | "ouvert" | "direction"][] = [
  ["/", "ouvert"],
  ["/compte", "ouvert"],
  ["/connexion", "ouvert"],
  // Photos des produits : affichées dans le stock, les bons, la préparation et la tournée.
  ["/api/photo", "ouvert"],
  // Numéros utiles : toute l'équipe en a besoin.
  ["/contacts", "ouvert"],
  // Pointage : toute l'équipe pointe son arrivée et son départ. L'affiche du QR code reste à la Direction.
  ["/pointage", "ouvert"],
  ["/pointage/qr", "direction"],
  ["/parametres", "direction"],
  ["/api/parametres", "direction"],
  ["/commandes", "commandes"],
  ["/api/commandes", "commandes"],
  // Onglets de la gestion des commandes qui montrent autre chose que des bons : le même stock que l'espace Stock
  // (avec les prix d'achat) et les chiffres de vente.
  ["/commandes/stock", "stock"],
  ["/commandes/ventes", "chiffre-affaire"],
  ["/chiffre-affaire", "chiffre-affaire"],
  ["/api/chiffre-affaire", "chiffre-affaire"],
  ["/clients", "clients"],
  // Campagnes e-mail (envoi en nombre) : rangées dans Clients, mais réservées à la Direction.
  // La carte des clients (/clients/carte) suit l'espace Clients, comme les fiches.
  ["/clients/campagnes", "direction"],
  ["/stock", "stock"],
  ["/magasin", "magasin"],
  ["/api/magasin", "magasin"],
  ["/planning", "planning"],
  // « Mon planning » : chacun y voit ses propres horaires, et seulement les siens. Ouvert à tout compte.
  ["/planning/moi", "ouvert"],
  // Le tableau des accès est aussi rangé dans le planning, mais il reste réservé à la Direction.
  ["/planning/acces", "direction"],
  // Le journal (qui a fait quoi), rangé à côté des accès : Direction seulement, lui aussi.
  ["/planning/journal", "direction"],
  // Pointages et absences : retards, absences et maladies de toute l'équipe, pour la paie. Direction seulement.
  ["/planning/pointages", "direction"],
  ["/api/planning", "planning"],
  ["/magasinier", "magasinier"],
  ["/livreur", "livreur"],
  // Bons de livraison pour le livreur : il les imprime depuis sa tournée et son planning.
  ["/api/livreur", "livreur"],
  ["/sav", "sav"],
  ["/lenbox", "lenbox"],
  ["/api/factures", "lenbox"],
  ["/api/fichiers", "lenbox"],
  ["/api/upload", "lenbox"],
  ["/api/sync", "lenbox"],
];

const under = (pathname: string, prefix: string) => (prefix === "/" ? pathname === "/" : pathname === prefix || pathname.startsWith(`${prefix}/`));

/**
 * L'adresse telle que le site la lira : « /planning/%70ointages » vaut « /planning/pointages ». Sans cela, une lettre
 * écrite en code dans l'adresse ferait passer une page réservée pour une page de l'espace d'à côté.
 * Adresse illisible : null (rien n'est ouvert).
 */
function plainPath(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname).replace(/\/{2,}/g, "/");
  } catch {
    return null;
  }
}

/** Ce qu'il faut pour ouvrir cette adresse : un espace, "ouvert" (tout compte) ou "direction". */
export function requirementOf(pathname: string): SectionKey | "ouvert" | "direction" {
  const path = plainPath(pathname);
  if (path === null) return "direction";
  let best: (typeof RULES)[number] | null = null;
  for (const rule of RULES) if (under(path, rule[0]) && (!best || rule[0].length > best[0].length)) best = rule;
  return best ? best[1] : "direction";
}

/** Ce compte peut-il ouvrir cette adresse ? */
export function canOpen(access: Access, pathname: string): boolean {
  if (access.all) return true;
  const need = requirementOf(pathname);
  return need === "ouvert" || (need !== "direction" && access.sections.includes(need));
}

/** Lit la valeur rangée dans Clerk (ou n'importe quoi d'autre) : tout ce qui n'est pas reconnu ne donne aucun accès. */
export function readAccess(value: unknown): Access {
  if (value === "tout") return FULL_ACCESS;
  if (!Array.isArray(value)) return NO_ACCESS;
  const wanted = new Set(value.filter((item): item is string => typeof item === "string"));
  return { all: false, sections: SECTION_KEYS.filter((key) => wanted.has(key)) };
}

/** Valeur à ranger dans Clerk pour cet accès. */
export const writeAccess = (access: Access): "tout" | SectionKey[] => (access.all ? "tout" : SECTION_KEYS.filter((key) => access.sections.includes(key)));

/** Profils tout faits : un choix dans une liste coche les bons espaces. */
export const PROFILES: { key: string; label: string; access: Access }[] = [
  { key: "direction", label: "Direction (tout)", access: FULL_ACCESS },
  { key: "vente", label: "Vente / showroom", access: { all: false, sections: ["commandes", "clients", "sav"] } },
  { key: "vente-livraison", label: "Vente + livraison", access: { all: false, sections: ["commandes", "clients", "livreur", "sav"] } },
  { key: "livraison", label: "Livraison", access: { all: false, sections: ["livreur"] } },
  { key: "depot", label: "Dépôt / magasinier", access: { all: false, sections: ["magasinier"] } },
  { key: "aucun", label: "Numéros utiles seulement", access: NO_ACCESS },
];

/** Profil qui correspond exactement à cet accès, sinon "perso" (espaces cochés à la main). */
export function profileOf(access: Access): string {
  const same = (a: Access, b: Access) => a.all === b.all && (a.all || (a.sections.length === b.sections.length && a.sections.every((key) => b.sections.includes(key))));
  return PROFILES.find((profile) => same(profile.access, access))?.key ?? "perso";
}
