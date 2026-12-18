import SectionShell from "@/components/orders/SectionShell";
import PlanBoard from "@/components/plans/PlanBoard";
import { PageHeader } from "@/components/ui";
import { getPlans } from "@/lib/plans";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Plans" };

/** Plans du magasin : le même dessin en plan 2D (vu de dessus, à modifier) et en plan 3D (en volume). */
export default async function PlansPage() {
  const [settings, plans] = await Promise.all([getSettings(), getPlans()]);
  return (
    <SectionShell companyName={settings.companyName} section="Plans" wide nav={[{ href: "/plans", label: "Plans", short: "Plans", icon: "map", exact: true }]}>
      <PageHeader title="Plans" subtitle="Plan 2D et plan 3D du magasin entier, du showroom et des dépôts · mesures en mètres" />
      <PlanBoard initial={plans} />
    </SectionShell>
  );
}
