import SectionShell from "@/components/orders/SectionShell";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Espace Planning personnel : horaires de l'équipe, agenda du magasin et camions attendus. */
export default async function PlanningLayout({ children }: { children: React.ReactNode }) {
  return (
    <SectionShell companyName={(await getSettings()).companyName} section="Planning personnel" wide nav={[{ href: "/planning", label: "Planning personnel", short: "Planning", icon: "calendar" }]}>
      {children}
    </SectionShell>
  );
}
