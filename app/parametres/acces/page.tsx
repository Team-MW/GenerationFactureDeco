import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import AccessPanel from "@/components/AccessPanel";
import AdminTabs from "@/components/AdminTabs";
import SectionShell from "@/components/orders/SectionShell";
import { PageHeader } from "@/components/ui";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Accès de l'équipe" };

/** Pour chaque compte, ce qu'il peut ouvrir dans le logiciel. Page réservée à la Direction (comme tous les Paramètres). */
export default async function AccessPage() {
  const settings = await getSettings();
  return (
    <SectionShell companyName={settings.companyName} section="Paramètres" wide nav={[{ href: "/parametres", label: "Paramètres", short: "Paramètres", icon: "settings" }]}>
      <Link href="/parametres" className="mb-3 inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft size={15} /> Paramètres
      </Link>
      <AdminTabs current="acces" />
      <PageHeader title="Accès de l'équipe" subtitle="Qui a accès à quoi : cliquez sur une case pour donner ou retirer un espace" />
      <AccessPanel />
    </SectionShell>
  );
}
