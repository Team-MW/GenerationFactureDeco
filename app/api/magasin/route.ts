import { PlanConflict, getPlan, savePlan } from "@/lib/magasin";
import { StoreError } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const NO_CACHE = { "Cache-Control": "no-store" };

/** Plan de la maquette 3D. L'accès est déjà contrôlé à l'entrée du site (compte et code). */
async function answer(work: () => Promise<unknown>) {
  try {
    return Response.json(await work(), { headers: NO_CACHE });
  } catch (error) {
    if (!(error instanceof StoreError)) console.error("[magasin]", error);
    const status = error instanceof PlanConflict ? 409 : error instanceof StoreError ? 400 : 500;
    return Response.json({ error: error instanceof StoreError ? error.message : "Une erreur est survenue. Réessayez." }, { status, headers: NO_CACHE });
  }
}

export const GET = () => answer(getPlan);

export const PUT = (request: Request) =>
  answer(async () => {
    const body = (await request.json().catch(() => null)) as { version?: unknown; items?: unknown } | null;
    return savePlan(Number(body?.version) || 0, body?.items);
  });
