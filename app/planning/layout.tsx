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
    // Ce que chacun a pointé, comparé au planning : heures d'absence, retards, heures en plus.
    { href: "/planning/pointages", label: "Pointages et absences", short: "Pointages", icon: "clock" },
    // Qui a accès à quoi dans le logiciel : proposé seulement à la Direction.
    { href: "/planning/acces", label: "Accès de l'équipe", short: "Accès", icon: "users" },
    // Le journal (qui a fait quoi) : avec les accès, et réservé à la Direction comme eux.
    { href: "/planning/journal", label: "Journal", short: "Journal", icon: "journal" },
  ];
  const access = await currentAccess();
  // Sans l'espace « Planning » (toute l'équipe), on ne voit que son propre planning.
  const mine: NavItem[] = canOpen(access, "/planning") ? [] : [{ href: "/planning/moi", label: "Mon planning", short: "Mon planning", icon: "calendar" }];
  return (
    <SectionShell companyName={(await getSettings()).companyName} section="Planning du personnel" wide nav={[...mine, ...nav.filter(({ href }) => canOpen(access, href))]}>
      {children}
    </SectionShell>
  );
}
