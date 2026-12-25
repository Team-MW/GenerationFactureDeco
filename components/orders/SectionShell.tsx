"use client";

import {
  ArrowLeft,
  BarChart3,
  Boxes,
  Calculator,
  Landmark,
  Mail,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  Tags,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock,
  Info,
  PackageCheck,
  Settings,
  ShoppingCart,
  Plus,
  Phone,
  ScrollText,
  Truck,
  Users,
  Wrench,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import ThemeToggle from "../ThemeToggle";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ToastKind } from "@/lib/client";

const ICONS: Record<string, LucideIcon> = {
  orders: ClipboardList,
  plus: Plus,
  calendar: CalendarDays,
  stock: Boxes,
  cart: ShoppingCart,
  warehouse: PackageCheck,
  truck: Truck,
  chart: BarChart3,
  settings: Settings,
  calculator: Calculator,
  tags: Tags,
  charges: Landmark,
  wrench: Wrench,
  phone: Phone,
  users: Users,
  mail: Mail,
  map: MapPin,
  clock: Clock,
  journal: ScrollText,
};

export interface NavItem {
  href: string;
  label: string;
  short: string;
  icon: keyof typeof ICONS;
  /** true = actif uniquement sur l'adresse exacte. */
  exact?: boolean;
}

const TOAST_ICONS = { success: CheckCircle2, error: XCircle, info: Info };
const TOAST_COLORS = { success: "text-emerald-400", error: "text-rose-400", info: "text-sky-400" };

export function Toaster() {
  const [toasts, setToasts] = useState<{ id: number; message: string; kind: ToastKind }[]>([]);
  useEffect(() => {
    let nextId = 1;
    const onToast = (event: Event) => {
      const { message, kind } = (event as CustomEvent<{ message: string; kind: ToastKind }>).detail;
      const id = nextId++;
      setToasts((list) => [...list, { id, message, kind }]);
      setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 5000);
    };
    window.addEventListener("app-toast", onToast);
    return () => window.removeEventListener("app-toast", onToast);
  }, []);
  return (
    <div className="fixed bottom-24 right-4 z-[1100] flex w-[340px] max-w-[calc(100vw-32px)] flex-col gap-2 md:bottom-5 md:right-5" aria-live="polite">
      {toasts.map((t) => {
        const Icon = TOAST_ICONS[t.kind];
        return (
          <div key={t.id} className="toast-in flex items-start gap-3 rounded-xl bg-black px-4 py-3 text-sm text-white shadow-lg">
            <Icon size={18} className={`mt-0.5 shrink-0 ${TOAST_COLORS[t.kind]}`} />
            <span>{t.message}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Habillage commun d'un espace : barre latérale noire sur ordinateur, onglets en bas sur téléphone. */
export default function SectionShell({
  companyName,
  section,
  nav,
  wide = false,
  children,
}: {
  companyName: string;
  section: string;
  nav: NavItem[];
  /** true = le contenu occupe toute la largeur de l'écran (grands tableaux). */
  wide?: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  // Menu de gauche repliable, pour laisser toute la place au contenu. Le choix est retenu sur cet appareil.
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("menu-replie") === "1");
    } catch {
      // stockage local indisponible : le menu reste ouvert
    }
  }, []);
  const toggleMenu = () =>
    setCollapsed((current) => {
      try {
        localStorage.setItem("menu-replie", current ? "0" : "1");
      } catch {
        // sans importance
      }
      return !current;
    });
  // Le centre est la seule zone qui défile : on la remet en haut à chaque changement de page.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [pathname]);
  // Une page rangée sous deux entrées (« /clients » et « /clients/campagnes ») n'allume que la plus précise.
  const isActive = (item: NavItem) =>
    item.exact ? pathname === item.href : pathname.startsWith(item.href) && !nav.some((other) => other.href.length > item.href.length && pathname.startsWith(other.href));
  const current = nav.find(isActive);
  // Pas de bouton « Pointer » sur la page de pointage elle-même, ni dans l'espace Planning (on y consulte les pointages de l'équipe).
  const onPointage = pathname.startsWith("/pointage") || pathname.startsWith("/planning");

  return (
    <div className="flex h-full">
      {/* `palette-keep` : le menu reste noir, en mode sombre comme en mode clair. */}
      <aside className={`palette-keep hidden h-full shrink-0 flex-col overflow-y-auto bg-black py-6 transition-[width] duration-150 md:flex ${collapsed ? "w-[68px] px-2.5" : "w-64 px-4"}`}>
        <div className={`flex items-start gap-2 pb-8 ${collapsed ? "justify-center" : "justify-between px-3"}`}>
          {collapsed ? null : (
            <div className="min-w-0">
              <div className="truncate text-lg font-semibold tracking-tight text-white">{companyName}</div>
              <div className="mt-0.5 text-xs font-medium uppercase tracking-[0.14em] text-neutral-500">{section}</div>
            </div>
          )}
          <button type="button" onClick={toggleMenu} aria-label={collapsed ? "Agrandir le menu" : "Réduire le menu"} aria-expanded={!collapsed} title={collapsed ? "Agrandir le menu" : "Réduire le menu pour agrandir le tableau"} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-neutral-400 hover:bg-white/10 hover:text-white">
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        </div>
        {collapsed ? null : <div className="px-3 pb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-neutral-600">Menu</div>}
        <nav className="flex flex-col gap-1">
          {nav.map((item) => {
            const Icon = ICONS[item.icon];
            const active = isActive(item);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                aria-label={collapsed ? item.label : undefined}
                title={collapsed ? item.label : undefined}
                className={`flex items-center gap-3 rounded-xl py-2.5 text-sm font-medium transition-colors ${collapsed ? "justify-center px-0" : "px-3"} ${
                  active ? "bg-white text-black" : "text-neutral-400 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon size={18} strokeWidth={active ? 2.1 : 1.8} />
                {collapsed ? null : item.label}
              </Link>
            );
          })}
        </nav>
        {/* Le pointage est ouvert à tout le monde : on y va depuis n'importe quelle page. */}
        {onPointage ? null : (
          <Link
            href="/pointage"
            data-menu-pointage
            aria-label={collapsed ? "Pointer (arrivée ou départ)" : undefined}
            title={collapsed ? "Pointer (arrivée ou départ)" : undefined}
            className={`mt-auto flex items-center gap-3 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500 ${collapsed ? "justify-center px-0" : "px-3"}`}
          >
            <Clock size={18} strokeWidth={2} />
            {collapsed ? null : "Pointer"}
          </Link>
        )}
        <ThemeToggle native="light" label={!collapsed} className={`${onPointage ? "mt-auto" : "mt-1"} flex items-center gap-3 rounded-xl py-2.5 text-sm font-medium text-neutral-400 transition-colors hover:bg-white/10 hover:text-white ${collapsed ? "justify-center px-0" : "px-3"}`} />
        <Link
          href="/"
          aria-label={collapsed ? "Retour à l'accueil" : undefined}
          title={collapsed ? "Retour à l'accueil" : undefined}
          className={`mt-1 flex items-center gap-3 rounded-xl py-2.5 text-sm font-medium text-neutral-400 transition-colors hover:bg-white/10 hover:text-white ${collapsed ? "justify-center px-0" : "px-3"}`}
        >
          <ArrowLeft size={18} strokeWidth={1.8} />
          {collapsed ? null : <>Retour à l&apos;accueil</>}
        </Link>
      </aside>

      <div ref={scroller} className="min-w-0 flex-1 overflow-y-auto">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-2 py-2.5 backdrop-blur md:hidden">
          <Link href="/" aria-label="Retour à l'accueil" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-600 active:bg-slate-100">
            <ArrowLeft size={20} />
          </Link>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold leading-tight text-slate-900">{companyName}</div>
            <div className="text-[11px] leading-tight text-slate-500">{current?.label ?? section}</div>
          </div>
          <ThemeToggle native="light" className="ml-auto grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-600 active:bg-slate-100" />
          {onPointage ? null : (
            <Link href="/pointage" data-menu-pointage className="mr-1 inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white active:bg-emerald-700">
              <Clock size={14} strokeWidth={2.2} /> Pointer
            </Link>
          )}
        </header>
        <main className={`mx-auto px-4 pb-28 pt-5 md:py-8 ${wide || pathname === "/commandes/stock" ? "max-w-none sm:px-6" : "max-w-[1280px] sm:px-8"}`}>{children}</main>
      </div>

      {nav.length > 1 ? (
        <nav
          aria-label="Navigation principale"
          className="fixed inset-x-0 bottom-0 z-30 grid border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
          style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}
        >
          {nav.map((item) => {
            const Icon = ICONS[item.icon];
            const active = isActive(item);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-1 pb-2 pt-2.5 text-[11px] font-medium transition active:scale-95 ${
                  active ? "text-brand" : "text-slate-500"
                }`}
              >
                <span className={`grid h-7 w-14 place-items-center rounded-full transition ${active ? "bg-brand-soft" : ""}`}>
                  <Icon size={20} strokeWidth={active ? 2.2 : 1.8} />
                </span>
                {item.short}
              </Link>
            );
          })}
        </nav>
      ) : null}

    </div>
  );
}
