import { PickupPrompt } from "@/components/orders/PickupCheck";
import SectionShell from "@/components/orders/SectionShell";
import { ORDERS_NAV } from "@/components/orders/nav";
import { canOpen } from "@/lib/roles";
import { currentAccess } from "@/lib/roles-server";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function OrdersLayout({ children }: { children: React.ReactNode }) {
  // Le menu ne propose que ce que ce compte peut ouvrir (le SAV, le stock, les ventes et les paramètres ont leur propre accès).
  const access = await currentAccess();
  const nav = ORDERS_NAV.filter(({ href }) => canOpen(access, href));
  return (
    <SectionShell companyName={(await getSettings()).companyName} section="Gestion commandes" nav={nav}>
      {children}
      {/* Retrait dont l'heure est passée : « le client a bien retiré sa commande ? » */}
      <PickupPrompt />
    </SectionShell>
  );
}
