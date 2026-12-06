import { BadRequest, isAction } from "@/lib/planning/actions";
import { runPlanningAction } from "@/lib/planning/store";
import { CAN_WRITE, readOnlyResponse } from "@/lib/settings";
import { StoreError } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/** Point d'entrée unique de toutes les écritures du planning : { type, payload }. */
export async function POST(request: Request) {
  if (!CAN_WRITE) return readOnlyResponse();
  let body: { type?: unknown; payload?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Demande illisible." }, { status: 400 });
  }
  if (!isAction(body?.type)) return Response.json({ error: "Action inconnue." }, { status: 400 });
  try {
    return Response.json({ ok: true, version: await runPlanningAction(body.type, body.payload) });
  } catch (error) {
    if (error instanceof BadRequest) return Response.json({ error: error.message }, { status: 400 });
    console.error("[planning]", error);
    return Response.json({ error: error instanceof StoreError ? error.message : "Une erreur est survenue. Réessayez." }, { status: 500 });
  }
}
