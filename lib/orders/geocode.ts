/** Le service de carte ne répond pas (coupure, surcharge) : ce n'est pas une adresse introuvable, on pourra réessayer. */
export class GeocodeDown extends Error {}

/**
 * Géocodage via OpenStreetMap (Nominatim) : transforme une adresse en coordonnées.
 * Seule l'adresse postale est envoyée, jamais le nom ni le téléphone du client.
 * Renvoie null quand l'adresse n'existe pas sur la carte ; lève GeocodeDown quand le service ne répond pas.
 */
export async function findAddress(address: string): Promise<{ lat: number; lon: number } | null> {
  const query = address.trim();
  if (query.length < 5) return null;
  let results: { lat: string; lon: string }[];
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=fr&q=${encodeURIComponent(query)}`;
    const response = await fetch(url, {
      headers: { "User-Agent": "gestion-livraisons/1.0", "Accept-Language": "fr" },
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    results = await response.json();
  } catch (error) {
    throw new GeocodeDown(error instanceof Error ? error.message : "service de carte injoignable");
  }
  const first = Array.isArray(results) ? results[0] : undefined;
  if (!first) return null;
  const lat = Number(first.lat);
  const lon = Number(first.lon);
  return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
}

/** Comme findAddress, mais sans distinguer la panne de l'adresse introuvable : null dans les deux cas. */
export async function geocode(address: string): Promise<{ lat: number; lon: number } | null> {
  try {
    return await findAddress(address);
  } catch {
    return null;
  }
}
