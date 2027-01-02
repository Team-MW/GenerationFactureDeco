import {
  ArrowUpRight,
  Box,
  Boxes,
  CalendarDays,
  Clock,
  CreditCard,
  TrendingUp,
  Package,
  PackageCheck,
  Phone,
  Tent,
  Truck,
  Users,
  Wrench,
} from "lucide-react";
import { UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { Suspense } from "react";
import { CLERK_ON } from "@/lib/clerk";
import { accessPassword } from "@/lib/access";
import { canOpen } from "@/lib/roles";
import { currentAccess } from "@/lib/roles-server";
import { getSettings } from "@/lib/settings";
import { PickupPrompt } from "@/components/orders/PickupCheck";
import { TestModeSwitch } from "@/components/TestMode";
import ThemeToggle from "@/components/ThemeToggle";
import { currentScope } from "@/lib/orders/store";
import { logout } from "./connexion/actions";

export const dynamic = "force-dynamic";

const SPACES = [
  {
    href: "/commandes",
    title: "Gestion commandes",
    description:
      "Bons de commande, planning des livraisons, stock et tableau des ventes.",
    icon: Package,
  },
  {
    href: "/commandes/evenements",
    title: "Bons événement",
    description:
      "Créer et retrouver les bons de commande pris sur les salons et expos.",
    icon: Tent,
  },
  {
    // Application « chiffre d'affaires » du magasin, reprise telle quelle (fichiers dans public/chiffre-affaire).
    href: "/chiffre-affaire",
    title: "Chiffre d'affaires",
    description:
      "Chiffre d'affaires et encaissements du jour, de la semaine et du mois.",
    icon: TrendingUp,
    plain: true,
  },
  {
    href: "/clients",
    title: "Clients",
    description:
      "Chaque client et tout son historique : commandes, paiements et demandes de SAV. Carte des clients et campagnes e-mail.",
    icon: Users,
  },
  {
    href: "/stock",
    title: "Stock dashboard",
    description:
      "Stock, coûts et marges, transports, prix de vente et charges du magasin : tous les tableaux au même endroit.",
    icon: Boxes,
  },
  {
    // Maquette 3D du magasin (fichiers dans public/magasin).
    href: "/magasin",
    title: "Magasin en 3D",
    description:
      "Plan des salles, meubles à déplacer et à renommer, visite à pied, et l'équipe en direct d'après le planning.",
    icon: Box,
    plain: true,
  },
  {
    href: "/planning",
    title: "Planning du personnel",
    description:
      "Horaires de l'équipe semaine par semaine, agenda du magasin et camions attendus.",
    icon: CalendarDays,
  },
  {
    href: "/magasinier",
    title: "Magasinier",
    description:
      "Commandes à préparer pour les prochaines livraisons et retraits.",
    icon: PackageCheck,
  },
  {
    href: "/livreur",
    title: "Livreur",
    description:
      "Tournée du jour, itinéraire sur la carte et confirmation des livraisons.",
    icon: Truck,
  },
  {
    href: "/sav",
    title: "SAV",
    description:
      "Service après-vente : demandes des clients et rendez-vous chez eux.",
    icon: Wrench,
  },
  {
    href: "/pointage",
    title: "Pointage",
    description:
      "Pointez votre arrivée et votre départ avec le QR code du magasin, et suivez votre temps de présence.",
    icon: Clock,
  },
  {
    href: "/contacts",
    title: "Numéros utiles",
    description:
      "Les numéros de l'équipe et des prestataires, à appeler d'un clic.",
    icon: Phone,
  },
  {
    href: "/lenbox",
    title: "Gestion Lenbox",
    description:
      "Factures générées depuis les exports Lenbox, statistiques et tableau de bord.",
    icon: CreditCard,
  },
];

export default async function HomePage({ searchParams }: { searchParams: Promise<{ refus?: string }> }) {
  const { companyName } = await getSettings();
  const testMode = (await currentScope()) === "test";
  // Chaque compte ne voit que les espaces qui lui ont été donnés (Paramètres › Accès de l'équipe).
  const access = await currentAccess();
  // Le pointage a son propre bouton, bien en vue au-dessus des espaces.
  // Le SAV est rangé dans « Gestion commandes » (son menu) : il ne garde sa propre case que pour un compte qui a le
  // SAV sans les commandes, pour que personne ne le perde.
  const savInOrders = canOpen(access, "/commandes") && canOpen(access, "/sav");
  // Sans l'espace « Planning » (toute l'équipe), la case du planning ouvre « Mon planning » : ses propres horaires.
  const ownPlanning = !canOpen(access, "/planning");
  const spaces = SPACES.map((space) => (space.href === "/planning" && ownPlanning ? { ...space, href: "/planning/moi", title: "Mon planning", description: "Vos horaires de travail, semaine par semaine et mois par mois." } : space)).filter(({ href }) => href !== "/pointage" && !(href === "/sav" && savInOrders) && canOpen(access, href)).map((space) =>
    space.href === "/commandes" && savInOrders ? { ...space, description: "Bons de commande, planning des livraisons, SAV, stock et tableau des ventes." } : space,
  );
  const refused = (await searchParams).refus === "1";
  // Compte auquel la direction n'a encore rien donné : il ne voit que ce qui est ouvert à tous (les numéros utiles).
  const unset = !access.all && access.sections.length === 0;
  return (
    <>
    {/* Un retrait à confirmer se voit dès l'accueil, pour ceux qui gèrent les commandes. Hors de <main> : il garde les couleurs des pages de travail. */}
    {canOpen(access, "/commandes") ? <PickupPrompt /> : null}
    {/* `native-dark` : l'accueil est sombre d'origine, et devient clair en « mode clair » (app/theme.css). */}
    <main className="native-dark palette-keep flex min-h-full flex-col bg-black px-5 py-10 text-white sm:px-10">
      <header className="mx-auto w-full max-w-6xl">
        <div className="flex items-center justify-between gap-4">
          <div className="text-lg font-semibold tracking-tight">
            {companyName}
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1">
            <ThemeToggle native="dark" label className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-neutral-400 transition hover:bg-white/10 hover:text-white" />
            {access.all ? (
              <>
                <TestModeSwitch active={testMode} />
                <Link
                  href="/parametres/journal"
                  className="rounded-lg px-3 py-1.5 text-sm font-medium text-neutral-400 transition hover:bg-white/10 hover:text-white"
                >
                  Journal
                </Link>
                <Link
                  href="/parametres/acces"
                  className="rounded-lg px-3 py-1.5 text-sm font-medium text-neutral-400 transition hover:bg-white/10 hover:text-white"
                >
                  Accès de l&apos;équipe
                </Link>
                <Link
                  href="/parametres"
                  className="rounded-lg px-3 py-1.5 text-sm font-medium text-neutral-400 transition hover:bg-white/10 hover:text-white"
                >
                  Paramètres
                </Link>
              </>
            ) : null}
            {CLERK_ON ? (
              <span className="ml-1 inline-flex items-center">
                <Suspense>
                  <UserButton />
                </Suspense>
              </span>
            ) : accessPassword() ? (
              <form action={logout}>
                <button
                  type="submit"
                  className="rounded-lg px-3 py-1.5 text-sm font-medium text-neutral-400 transition hover:bg-white/10 hover:text-white"
                >
                  Se déconnecter
                </button>
              </form>
            ) : null}
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center py-10">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-neutral-500">
          Espace de gestion
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-5xl">
          {unset ? "Votre accès n'est pas encore réglé" : "Que souhaitez-vous gérer ?"}
        </h1>
        {refused && !unset ? (
          <p data-acces-refuse role="status" className="mt-4 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-sm text-amber-200">
            Cette page ne fait pas partie de vos accès. Voici ce que vous pouvez ouvrir.
          </p>
        ) : null}
        {unset ? (
          <p data-aucun-acces className="mt-4 max-w-xl text-base leading-relaxed text-neutral-400">
            Votre compte est bien connecté. Pour l&apos;instant, il n&apos;ouvre que votre planning, le pointage et les numéros utiles : demandez à la direction de régler votre accès.
          </p>
        ) : null}

        <Link
          href="/pointage"
          data-accueil-pointage
          className="palette-keep mt-8 flex items-center gap-4 rounded-2xl bg-emerald-600 px-5 py-4 text-white transition hover:bg-emerald-500 sm:px-6"
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white/15">
            <Clock size={24} strokeWidth={1.8} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-lg font-semibold tracking-tight">Pointage</span>
            <span className="block text-sm text-emerald-50">Pointer mon arrivée ou mon départ, et voir mes heures</span>
          </span>
          <ArrowUpRight size={22} className="shrink-0" />
        </Link>

        {/* Trois espaces par ligne sur grand écran, deux sur tablette, un sur téléphone. */}
        <div data-espaces className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {spaces.map(({ href, title, description, icon: Icon, ...rest }) => {
            // Une application à part (pas une page de ce logiciel) s'ouvre par un chargement complet de la page.
            const Tile = ("plain" in rest ? "a" : Link) as typeof Link;
            return (
              <Tile
                key={href}
                href={href}
                className="group flex min-h-40 flex-col justify-between gap-6 rounded-2xl border border-white/10 bg-neutral-950 p-6 transition duration-200 hover:border-white hover:bg-white hover:text-black active:scale-[0.99] sm:min-h-48 sm:p-7"
              >
                <div className="flex items-start justify-between">
                  <span className="grid h-12 w-12 place-items-center rounded-xl bg-white/10 transition group-hover:bg-black group-hover:text-white">
                    <Icon size={22} strokeWidth={1.7} />
                  </span>
                  <ArrowUpRight
                    size={22}
                    className="text-neutral-600 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-black"
                  />
                </div>
                <div>
                  <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
                    {title}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-neutral-400 transition group-hover:text-neutral-600">
                    {description}
                  </p>
                </div>
              </Tile>
            );
          })}
        </div>
      </div>
    </main>
    </>
  );
}
