import SectionShell, { type NavItem } from "@/components/orders/SectionShell";
import { canOpen } from "@/lib/roles";
import { currentAccess } from "@/lib/roles-server";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Fichier clients : chaque client, ses commandes et ses demandes de SAV. */
export default async function ClientsLayout({ children }: { children: React.ReactNode }) {
  const nav: NavItem[] = [
    { href: "/clients", label: "Clients", short: "Clients", icon: "users" },
    { href: "/clients/carte", label: "Carte des clients", short: "Carte", icon: "map" },
    // Envoi d'e-mails en nombre : proposé seulement à la Direction.
    { href: "/clients/campagnes", label: "Campagnes e-mail", short: "E-mails", icon: "mail" },
  ];
  const access = await currentAccess();
  return (
    <SectionShell companyName={(await getSettings()).companyName} section="Clients" nav={nav.filter(({ href }) => canOpen(access, href))}>
      {children}
    </SectionShell>
  );
}
