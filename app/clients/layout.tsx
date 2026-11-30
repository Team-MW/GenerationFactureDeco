import SectionShell from "@/components/orders/SectionShell";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Fichier clients : chaque client, ses commandes et ses demandes de SAV. */
export default async function ClientsLayout({ children }: { children: React.ReactNode }) {
  return (
    <SectionShell companyName={(await getSettings()).companyName} section="Clients" nav={[{ href: "/clients", label: "Clients", short: "Clients", icon: "users" }]}>
      {children}
    </SectionShell>
  );
}
