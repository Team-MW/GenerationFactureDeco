import { dayNotesResponse } from "@/lib/orders/day-notes";

export const dynamic = "force-dynamic";

/** Tous les bons des livraisons d'un jour, dans l'ordre de la tournée : le livreur les imprime en une fois (espace « Livreur »). */
export async function GET(request: Request) {
  return dayNotesResponse(new URL(request.url).searchParams, false);
}
