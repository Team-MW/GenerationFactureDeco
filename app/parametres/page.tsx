import Link from "next/link";
import MailSettings from "@/components/MailSettings";
import SectionShell from "@/components/orders/SectionShell";
import SettingsForm from "@/components/SettingsForm";
import { PageHeader } from "@/components/ui";
import { getDataset } from "@/lib/data";
import { mailStatus } from "@/lib/mail";
import { READ_ONLY, getLogo, getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Paramètres" };

/** Réglages communs à tout le logiciel : société, livraisons, factures, e-mails. */
export default async function SettingsPage() {
  const settings = await getSettings();
  const sample = (await getDataset()).invoices[0];
  return (
    <SectionShell companyName={settings.companyName} section="Paramètres" nav={[{ href: "/parametres", label: "Paramètres", short: "Paramètres", icon: "settings" }]}>
      <PageHeader title="Paramètres" subtitle="Votre société, les livraisons, les factures et l'envoi d'e-mails : ces réglages servent à tout le logiciel" />
      <SettingsForm initial={settings} hasLogo={(await getLogo()) !== null} sampleId={sample?.id ?? null} localDisk={!READ_ONLY} />
      <div className="mt-4 xl:max-w-[66%]">
        <MailSettings status={mailStatus()} />
      </div>
      <div className="mt-4 xl:max-w-[66%]">
        <Link href="/parametres/acces" className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:bg-slate-50">
          <span>
            <span className="block text-sm font-semibold text-slate-900">Accès de l&apos;équipe</span>
            <span className="mt-0.5 block text-xs text-slate-500">Pour chaque compte, ce qu&apos;il peut ouvrir dans le logiciel : vente, livraison, dépôt, direction…</span>
          </span>
          <span className="text-sm font-medium text-slate-700">Ouvrir →</span>
        </Link>
      </div>
      <div className="mt-4 xl:max-w-[66%]">
        <Link href="/parametres/journal" className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:bg-slate-50">
          <span>
            <span className="block text-sm font-semibold text-slate-900">Journal</span>
            <span className="mt-0.5 block text-xs text-slate-500">Qui a fait quoi, et à quelle heure : bons, paiements, livraisons, stock, prix et arrivages</span>
          </span>
          <span className="text-sm font-medium text-slate-700">Ouvrir →</span>
        </Link>
      </div>
      <div className="mt-4 xl:max-w-[66%]">
        <Link href="/parametres/base" className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:bg-slate-50">
          <span>
            <span className="block text-sm font-semibold text-slate-900">État de la base de données</span>
            <span className="mt-0.5 block text-xs text-slate-500">Contrôle des données : doublons, stock incohérent, paiements qui ne tombent pas juste, fiches à compléter</span>
          </span>
          <span className="text-sm font-medium text-slate-700">Ouvrir →</span>
        </Link>
      </div>
    </SectionShell>
  );
}
