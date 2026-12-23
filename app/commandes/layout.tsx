import SectionShell, { type NavItem } from "@/components/orders/SectionShell";
import { canOpen } from "@/lib/roles";
import { currentAccess } from "@/lib/roles-server";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

const NAV: NavItem[] = [
  { href: "/commandes", label: "Commandes", short: "Commandes", icon: "orders", exact: true },
  { href: "/commandes/nouveau", label: "Nouveau bon", short: "Nouveau", icon: "plus" },
  { href: "/commandes/livraisons", label: "Espace livraison", short: "Livraisons", icon: "calendar" },
  { href: "/commandes/stock", label: "Stock", short: "Stock", icon: "stock" },
  { href: "/commandes/ventes", label: "Cockpit des ventes", short: "Ventes", icon: "chart" },
  { href: "/parametres", label: "Paramètres", short: "Réglages", icon: "settings" },
];

export default async function OrdersLayout({ children }: { children: React.ReactNode }) {
  // Le menu ne propose que ce que ce compte peut ouvrir (le stock, les ventes et les paramètres ont leur propre accès).
  const access = await currentAccess();
  const nav = NAV.filter(({ href }) => canOpen(access, href));
  return (
    <SectionShell companyName={(await getSettings()).companyName} section="Gestion commandes" nav={nav}>
      {children}
    </SectionShell>
  );
}
