import { teamAction, teamState } from "@/lib/magasin-equipe";
import { CAN_WRITE, readOnlyResponse } from "@/lib/settings";
import { StoreError } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const NO_CACHE = { "Cache-Control": "no-store" };

/** L'équipe en direct sur la maquette 3D. L'accès est déjà contrôlé à l'entrée du site (compte et code). */
async function answer(work: () => Promise<unknown>) {
  try {
    return Response.json(await work(), { headers: NO_CACHE });
  } catch (error) {
    if (!(error instanceof StoreError)) console.error("[magasin]", error);
    return Response.json({ error: error instanceof StoreError ? error.message : "Une erreur est survenue. Réessayez." }, { status: error instanceof StoreError ? 400 : 500, headers: NO_CACHE });
  }
}

export const GET = (request: Request) => answer(() => teamState(new URL(request.url).searchParams.get("date")));

export async function POST(request: Request) {
  if (!CAN_WRITE) return readOnlyResponse();
  return answer(async () => teamAction(await request.json().catch(() => null)));
}
