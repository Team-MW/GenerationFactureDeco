import SectionShell, { type NavItem } from "@/components/orders/SectionShell";
import { canOpen } from "@/lib/roles";
import { currentAccess } from "@/lib/roles-server";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Espace Planning du personnel : horaires de l'équipe, agenda du magasin et camions attendus. */
export default async function PlanningLayout({ children }: { children: React.ReactNode }) {
  const nav: NavItem[] = [
    { href: "/planning", label: "Planning du personnel", short: "Planning", icon: "calendar", exact: true },
    { href: "/planning/statistiques", label: "Statistiques", short: "Stats", icon: "chart" },
    // Qui a accès à quoi dans le logiciel : proposé seulement à la Direction.
    { href: "/planning/acces", label: "Accès de l'équipe", short: "Accès", icon: "users" },
  ];
  const access = await currentAccess();
  return (
    <SectionShell companyName={(await getSettings()).companyName} section="Planning du personnel" wide nav={nav.filter(({ href }) => canOpen(access, href))}>
      {children}
    </SectionShell>
  );
}
