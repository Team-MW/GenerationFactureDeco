import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import AdminTabs from "@/components/AdminTabs";
import JournalBoard from "@/components/JournalBoard";
import SectionShell from "@/components/orders/SectionShell";
import { PageHeader } from "@/components/ui";
import { journalSince } from "@/lib/journal";
import { loadDb } from "@/lib/orders/store";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Journal" };

const PERIODS = [1, 7, 30, 90];
/** Nombre de lignes envoyées à l'écran au plus (les plus récentes). */
const SHOWN = 4000;

/** Qui a fait quoi, et à quelle heure. Page réservée à la Direction (comme tous les Paramètres). */
export default async function JournalPage({ searchParams }: { searchParams: Promise<{ jours?: string }> }) {
  const wanted = Number((await searchParams).jours);
  const days = PERIODS.includes(wanted) ? wanted : 7;
  const [settings, db] = await Promise.all([getSettings(), loadDb()]);
  // Un jour de marge : l'écran garde ensuite exactement les jours demandés, à l'heure de Paris.
  const since = new Date(Date.now() - (days + 1) * 86_400_000).toISOString();
  const entries = await journalSince(db.orders, since);
  return (
    <SectionShell companyName={settings.companyName} section="Paramètres" wide nav={[{ href: "/parametres", label: "Paramètres", short: "Paramètres", icon: "settings" }]}>
      <Link href="/parametres" className="mb-3 inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft size={15} /> Paramètres
      </Link>
      <AdminTabs current="journal" />
      <PageHeader title="Journal" subtitle="Qui a fait quoi, et à quelle heure : bons de commande, paiements, livraisons, stock, prix et arrivages" />
      <JournalBoard entries={entries.slice(0, SHOWN)} days={days} periods={PERIODS} cut={entries.length > SHOWN} />
    </SectionShell>
  );
}
