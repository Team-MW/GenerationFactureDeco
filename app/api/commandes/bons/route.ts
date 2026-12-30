import { dayNotesResponse } from "@/lib/orders/day-notes";

export const dynamic = "force-dynamic";

/** Tous les bons d'un jour (livraisons et retraits), depuis l'Espace livraison de la gestion des commandes. */
export async function GET(request: Request) {
  return dayNotesResponse(new URL(request.url).searchParams, true);
}
