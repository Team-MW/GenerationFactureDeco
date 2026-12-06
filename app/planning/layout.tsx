import SectionShell from "@/components/orders/SectionShell";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Espace Planning du personnel : horaires de l'équipe, agenda du magasin et camions attendus. */
export default async function PlanningLayout({ children }: { children: React.ReactNode }) {
  return (
    <SectionShell companyName={(await getSettings()).companyName} section="Planning du personnel" wide nav={[
        { href: "/planning", label: "Planning du personnel", short: "Planning", icon: "calendar", exact: true },
        { href: "/planning/statistiques", label: "Statistiques", short: "Stats", icon: "chart" },
      ]}>
      {children}
    </SectionShell>
  );
}
