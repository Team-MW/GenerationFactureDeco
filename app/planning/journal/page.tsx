import { redirect } from "next/navigation";
import JournalBoard from "@/components/JournalBoard";
import { PageHeader } from "@/components/ui";
import { journalSince } from "@/lib/journal";
import { loadDb } from "@/lib/orders/store";
import { currentAccess } from "@/lib/roles-server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Journal" };

const PERIODS = [1, 7, 30, 90];
/** Nombre de lignes envoyées à l'écran au plus (les plus récentes). */
const SHOWN = 4000;

/**
 * Le journal (qui a fait quoi, et à quelle heure), à côté de « Accès de l'équipe » dans l'espace Planning.
 * Même journal que Paramètres › Journal ; réservé à la Direction, même pour quelqu'un qui a accès au planning
 * (voir lib/roles.ts).
 */
export default async function PlanningJournalPage({ searchParams }: { searchParams: Promise<{ jours?: string }> }) {
  // Deuxième verrou, en plus du contrôle à l'entrée du site : le journal ne sort que pour la Direction.
  if (!(await currentAccess()).all) redirect("/?refus=1");
  const wanted = Number((await searchParams).jours);
  const days = PERIODS.includes(wanted) ? wanted : 7;
  const db = await loadDb();
  // Un jour de marge : l'écran garde ensuite exactement les jours demandés, à l'heure de Paris.
  const since = new Date(Date.now() - (days + 1) * 86_400_000).toISOString();
  const entries = await journalSince(db.orders, since);
  return (
    <>
      <PageHeader title="Journal" subtitle="Qui a fait quoi, et à quelle heure : bons de commande, paiements, livraisons, stock, prix et arrivages" />
      <JournalBoard base="/planning/journal" entries={entries.slice(0, SHOWN)} days={days} periods={PERIODS} cut={entries.length > SHOWN} />
    </>
  );
}
