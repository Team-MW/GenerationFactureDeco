"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { ACCESS_COOKIE, accessPassword, accessToken } from "@/lib/access";
import { customerMap, findPlace } from "@/lib/campaigns/map";
import { getPlaces, savePlaces } from "@/lib/campaigns/store";
import { buildCustomers } from "@/lib/customers";
import { loadDb } from "@/lib/orders/store";
import type { Result } from "@/lib/orders/types";
import { canOpen } from "@/lib/roles";
import { currentAccess } from "@/lib/roles-server";
import { getSav } from "@/lib/sav/store";

/**
 * Carte de la clientèle : cherche la position des adresses pas encore placées (quelques dizaines par appel).
 * Renvoie ce qu'il reste à chercher ; l'écran rappelle jusqu'à zéro. Ouvert à qui a l'espace Clients.
 */
export async function placeCustomers(): Promise<Result<{ remaining: number; progressed: boolean }>> {
  try {
    const password = accessPassword();
    if (password && (await cookies()).get(ACCESS_COOKIE)?.value !== (await accessToken(password))) return { ok: false, error: "Session expirée : reconnectez-vous." };
    if (!canOpen(await currentAccess(), "/clients/carte")) return { ok: false, error: "Vous n'avez pas accès à la carte des clients." };
    const [db, sav, places] = await Promise.all([loadDb(), getSav(), getPlaces()]);
    const { missing } = customerMap(buildCustomers(db.orders, sav.tickets), db.orders, places);
    const batch = missing.slice(0, 24);
    let found = 0;
    // Six recherches à la fois : rapide, sans surcharger le service d'adresses.
    for (let i = 0; i < batch.length; i += 6) {
      const results = await Promise.all(batch.slice(i, i + 6).map((wanted) => findPlace(wanted).then((place) => ({ wanted, place, ok: true as const }), () => ({ wanted, place: null, ok: false as const }))));
      for (const result of results) {
        if (!result.ok) continue; // service injoignable : on réessaiera
        places[result.wanted.key] = result.place;
        found += 1;
      }
    }
    if (found) {
      await savePlaces(places);
      revalidatePath("/clients/carte");
    }
    return { ok: true, data: { remaining: missing.length - found, progressed: found > 0 } };
  } catch (error) {
    console.error("[carte clients]", error);
    return { ok: false, error: "La recherche des adresses s'est interrompue. Rouvrez la page dans un instant." };
  }
}
