import { planningJournal } from "@/lib/planning/store";

export const dynamic = "force-dynamic";

/** Les 200 dernières modifications du planning. */
export async function GET() {
  try {
    return Response.json(await planningJournal(), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[planning]", error);
    return Response.json({ error: "Historique indisponible." }, { status: 500 });
  }
}
