import type { CustomerRecord } from "../customers";
import type { Order } from "../orders/types";
import type { Place } from "./store";

/**
 * Carte de la clientèle : un point par client.
 *   1. Le client a déjà été livré : on reprend la position de sa livraison (déjà placée pour la tournée).
 *   2. Sinon son adresse est cherchée une fois auprès du service d'adresses de l'État (le même que la saisie
 *      d'adresse du bon de commande). Seule l'adresse postale est envoyée, jamais le nom ni le téléphone.
 *   3. Sans rue, le client est placé au centre de sa ville (code postal ou nom de ville).
 * Les positions trouvées sont gardées : une adresse n'est cherchée qu'une fois.
 */
export interface MapCustomer {
  key: string;
  name: string;
  city: string;
  postalCode: string;
  orders: number;
  spent: number;
  lat: number;
  lon: number;
  /** true = adresse exacte ; false = centre de la ville. */
  exact: boolean;
}

const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Ce qui identifie l'adresse d'un client dans la mémoire des positions. Vide = rien à chercher (ni ville ni code postal). */
export function placeKey(customer: Pick<CustomerRecord, "address" | "postalCode" | "city">): string {
  const postal = customer.postalCode.replace(/\D/g, "").slice(0, 5);
  const city = plain(customer.city);
  if (!postal && !city) return "";
  return [plain(customer.address), postal, city].join("|");
}

/** Villes de la clientèle, de la plus représentée à la moins représentée (« TOULOUSE » et « Toulouse » comptent ensemble). */
export function topCities(customers: Pick<CustomerRecord, "city">[], limit = 10): { label: string; count: number }[] {
  const cities = new Map<string, { label: string; count: number }>();
  for (const customer of customers) {
    const key = plain(customer.city);
    if (!key) continue;
    const entry = cities.get(key) ?? { label: customer.city.trim().toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase()), count: 0 };
    entry.count += 1;
    cities.set(key, entry);
  }
  return [...cities.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "fr")).slice(0, limit);
}

/** Petit décalage toujours identique pour un même client : les clients d'une même ville ne se cachent pas les uns les autres. */
function spread(key: string): [number, number] {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  const angle = ((hash >>> 0) % 3600) / 3600 * 2 * Math.PI;
  const radius = 0.0015 + (((hash >>> 12) % 1000) / 1000) * 0.0045; // 150 à 600 m environ
  return [Math.sin(angle) * radius, (Math.cos(angle) * radius) / 0.72];
}

export interface CustomerMapData {
  points: MapCustomer[];
  /** Adresses pas encore cherchées (clé → ce qu'il faut demander au service d'adresses). */
  missing: { key: string; address: string; postalCode: string; city: string }[];
  /** Clients sans ville ni code postal, ou dont l'adresse est introuvable. */
  unplaced: number;
  total: number;
}

export function customerMap(customers: CustomerRecord[], orders: Order[], places: Record<string, Place>): CustomerMapData {
  const geoOf = new Map(orders.filter((o) => o.geo).map((o) => [o.id, o.geo!]));
  const points: MapCustomer[] = [];
  const missing = new Map<string, CustomerMapData["missing"][number]>();
  let unplaced = 0;
  for (const customer of customers) {
    const base = { key: customer.key, name: customer.name, city: customer.city, postalCode: customer.postalCode, orders: customer.orders.length, spent: customer.spent };
    // Commandes du plus récent au plus ancien : la dernière livraison placée sur la carte.
    const delivered = customer.orders.map((o) => geoOf.get(o.id)).find(Boolean);
    if (delivered) {
      points.push({ ...base, lat: delivered.lat, lon: delivered.lon, exact: true });
      continue;
    }
    const key = placeKey(customer);
    if (!key) {
      unplaced += 1;
      continue;
    }
    const place = places[key];
    if (place === undefined) {
      missing.set(key, { key, address: customer.address.trim(), postalCode: customer.postalCode.replace(/\D/g, "").slice(0, 5), city: customer.city.trim() });
      continue;
    }
    if (!place) {
      unplaced += 1;
      continue;
    }
    const [dLat, dLon] = place[2] ? [0, 0] : spread(customer.key);
    points.push({ ...base, lat: place[0] + dLat, lon: place[1] + dLon, exact: place[2] === 1 });
  }
  return { points, missing: [...missing.values()], unplaced, total: customers.length };
}

/**
 * Cherche une adresse auprès du service d'adresses de l'État (Géoplateforme). Renvoie la position, null si l'adresse
 * est introuvable, et lève une erreur si le service ne répond pas (on réessaiera plus tard).
 */
export async function findPlace(wanted: { address: string; postalCode: string; city: string }): Promise<Place> {
  const ask = async (query: string, extra: string) => {
    const url = `https://data.geopf.fr/geocodage/search?limit=1&q=${encodeURIComponent(query)}${extra}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(6000), cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = (await response.json()) as { features?: { geometry?: { coordinates?: [number, number] }; properties?: { score?: number; type?: string } }[] };
    const first = data.features?.[0];
    const [lon, lat] = first?.geometry?.coordinates ?? [];
    return Number.isFinite(lat) && Number.isFinite(lon) ? { lat: lat as number, lon: lon as number, score: first?.properties?.score ?? 0, type: first?.properties?.type ?? "" } : null;
  };
  const postcode = /^\d{5}$/.test(wanted.postalCode) ? `&postcode=${wanted.postalCode}` : "";
  if (wanted.address.length >= 4) {
    const found = await ask([wanted.address, wanted.city].filter(Boolean).join(" "), postcode);
    // Une rue ou un numéro bien reconnus : c'est l'adresse exacte.
    if (found && found.score >= 0.45 && (found.type === "housenumber" || found.type === "street" || found.type === "locality")) return [found.lat, found.lon, 1];
  }
  const town = await ask([wanted.postalCode, wanted.city].filter(Boolean).join(" "), `${postcode}&type=municipality`);
  return town ? [town.lat, town.lon, 0] : null;
}
