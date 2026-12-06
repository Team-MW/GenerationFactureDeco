import { addDays, isISODate, todayISO } from "@/lib/planning/logic";
import { planningState, planningVersion } from "@/lib/planning/store";

export const dynamic = "force-dynamic";

const NO_CACHE = { "Cache-Control": "no-store" };

/** État du planning pour la période demandée. Avec `since`, répond seulement « rien n'a changé » si c'est le cas. */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const today = todayISO();
  const from = isISODate(params.get("from")) ? (params.get("from") as string) : addDays(today, -45);
  const to = isISODate(params.get("to")) ? (params.get("to") as string) : addDays(today, 45);
  try {
    const since = Number(params.get("since"));
    if (since > 0) {
      const version = await planningVersion();
      if (version === since) return Response.json({ unchanged: true, version }, { headers: NO_CACHE });
    }
    return Response.json(await planningState(from, to), { headers: NO_CACHE });
  } catch (error) {
    console.error("[planning]", error);
    return Response.json({ error: "Le planning ne peut pas être chargé. Réessayez dans un instant." }, { status: 500, headers: NO_CACHE });
  }
}
