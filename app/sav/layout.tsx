import SectionShell from "@/components/orders/SectionShell";
import { ORDERS_NAV } from "@/components/orders/nav";
import { canOpen } from "@/lib/roles";
import { currentAccess } from "@/lib/roles-server";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/**
 * SAV : les demandes des clients et les rendez-vous chez eux. Rangé dans l'espace « Gestion commandes » : même menu
 * que les commandes, où chaque compte ne voit que ce qu'il peut ouvrir (un compte qui n'a que le SAV ne voit que lui).
 */
export default async function SavLayout({ children }: { children: React.ReactNode }) {
  const access = await currentAccess();
  const nav = ORDERS_NAV.filter(({ href }) => canOpen(access, href));
  return (
    <SectionShell companyName={(await getSettings()).companyName} section="Gestion commandes" nav={nav}>
      {children}
    </SectionShell>
  );
}
