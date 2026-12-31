import type { NavItem } from "./SectionShell";

/**
 * Le menu de l'espace « Gestion commandes ». Le SAV y est rangé : ses pages (/sav) gardent leur propre accès
 * (lib/roles.ts) mais s'affichent dans ce même menu. Chaque compte ne voit que ce qu'il peut ouvrir.
 */
export const ORDERS_NAV: NavItem[] = [
  { href: "/commandes", label: "Commandes", short: "Bons", icon: "orders", exact: true },
  { href: "/commandes/nouveau", label: "Nouveau bon", short: "Nouveau", icon: "plus" },
  { href: "/commandes/evenements", label: "Événements", short: "Expo", icon: "event" },
  { href: "/commandes/livraisons", label: "Espace livraison", short: "Livraisons", icon: "calendar" },
  { href: "/sav", label: "SAV", short: "SAV", icon: "wrench" },
  { href: "/commandes/stock", label: "Stock", short: "Stock", icon: "stock" },
  { href: "/commandes/ventes", label: "Cockpit des ventes", short: "Ventes", icon: "chart" },
  { href: "/parametres", label: "Paramètres", short: "Réglages", icon: "settings" },
];
