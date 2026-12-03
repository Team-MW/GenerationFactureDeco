import { addSale, listSales, removeSales } from "@/lib/ca";
import { StoreError } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/** Données de l'application « Chiffre d'affaires ». L'accès est déjà contrôlé à l'entrée du site (compte et code). */
async function answer(work: () => Promise<unknown>) {
  try {
    return Response.json((await work()) ?? { ok: true });
  } catch (error) {
    if (!(error instanceof StoreError)) console.error("[chiffre-affaire]", error);
    return Response.json({ error: error instanceof StoreError ? error.message : "Une erreur est survenue. Réessayez." }, { status: error instanceof StoreError ? 400 : 500 });
  }
}

/** ?ping=1 : simple passage qui renouvelle la session, sans lire la base. */
export const GET = (request: Request) => (new URL(request.url).searchParams.get("ping") ? Response.json({ ok: true }) : answer(listSales));

export const POST = (request: Request) => answer(async () => addSale(await request.json()));

/** ?id=… supprime une saisie ; ?tout=1 les supprime toutes. */
export const DELETE = (request: Request) =>
  answer(async () => {
    const params = new URL(request.url).searchParams;
    const id = params.get("id");
    if (!id && params.get("tout") !== "1") throw new StoreError("Saisie introuvable.");
    await removeSales(id || null);
  });
