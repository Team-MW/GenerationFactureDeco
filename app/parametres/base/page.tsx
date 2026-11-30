import { AlertTriangle, ArrowLeft, CheckCircle2, Database, Info } from "lucide-react";
import Link from "next/link";
import SectionShell from "@/components/orders/SectionShell";
import { Card, PageHeader } from "@/components/ui";
import { healthReport, type HealthCheck } from "@/lib/health";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "État de la base" };

const STYLE = {
  ok: { icon: CheckCircle2, color: "text-emerald-600", badge: "bg-emerald-50 text-emerald-700", text: "Rien à signaler" },
  alerte: { icon: AlertTriangle, color: "text-rose-600", badge: "bg-rose-50 text-rose-700", text: "À corriger" },
  info: { icon: Info, color: "text-amber-600", badge: "bg-amber-50 text-amber-800", text: "À compléter" },
} as const;

function Row({ check }: { check: HealthCheck }) {
  const style = STYLE[check.level];
  const Icon = style.icon;
  return (
    <li className="flex items-start gap-3 px-4 py-3 sm:px-5">
      <Icon size={18} className={`mt-0.5 shrink-0 ${style.color}`} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-sm font-medium text-slate-900">{check.label}</span>
          <span className={`tabular rounded-full px-2 py-0.5 text-xs font-medium ${style.badge}`}>{check.count === 0 ? style.text : `${check.count} · ${style.text.toLowerCase()}`}</span>
        </div>
        {check.count > 0 ? (
          <>
            {check.help ? <p className="mt-0.5 text-xs text-slate-500">{check.help}</p> : null}
            <ul className="mt-1 list-inside list-disc text-xs text-slate-600">
              {check.examples.map((example) => (
                <li key={example}>{example}</li>
              ))}
              {check.count > check.examples.length ? <li className="list-none text-slate-400">… et {check.count - check.examples.length} autre{check.count - check.examples.length > 1 ? "s" : ""}</li> : null}
            </ul>
          </>
        ) : null}
      </div>
    </li>
  );
}

/** Contrôle des vraies données, en lecture seule : où elles sont rangées et ce qui est incohérent ou incomplet. */
export default async function DatabaseHealthPage() {
  const [settings, report] = await Promise.all([getSettings(), healthReport()]);
  const alerts = report.checks.filter((c) => c.level === "alerte");
  const infos = report.checks.filter((c) => c.level === "info");
  const groups = [...new Set(report.checks.map((c) => c.group))];
  const upToDate = report.storage.database && report.storage.sheetColumns && report.storage.sav === "table";
  return (
    <SectionShell companyName={settings.companyName} section="Paramètres" nav={[{ href: "/parametres", label: "Paramètres", short: "Paramètres", icon: "settings" }]}>
      <Link href="/parametres" className="mb-3 inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft size={15} /> Paramètres
      </Link>
      <PageHeader title="État de la base" subtitle="Contrôle des vraies données, en lecture seule : rien n'est modifié par cette page" />

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Produits", String(report.totals.articles), `${report.totals.suppliers} fournisseur${report.totals.suppliers > 1 ? "s" : ""}`],
          ["Pièces disponibles", String(report.totals.pieces), `dont ${report.totals.showroom} au showroom`],
          ["Commandes", String(report.totals.orders), `${report.totals.active} en cours`],
          ["Demandes de SAV", String(report.totals.tickets), "vraies demandes"],
        ].map(([label, value, hint]) => (
          <Card key={label} className="px-4 py-3">
            <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</div>
            <div className="tabular mt-1 text-xl font-semibold text-slate-900">{value}</div>
            <div className="mt-0.5 text-xs text-slate-500">{hint}</div>
          </Card>
        ))}
      </div>

      <Card className="mb-4 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <Database size={20} className={`mt-0.5 shrink-0 ${upToDate ? "text-emerald-600" : "text-amber-600"}`} />
          <div className="text-sm">
            <h2 className="font-semibold text-slate-900">{!report.storage.database ? "Aucune base de données : les données sont dans des fichiers" : upToDate ? "Base de données à jour" : "Base de données à mettre à niveau"}</h2>
            <ul className="mt-1.5 space-y-1 text-slate-700">
              <li>Fiches produits (fournisseur, tissu, code couleur, showroom, prix d&apos;achat…) : {report.storage.sheetColumns ? "dans les colonnes de la table des produits" : "encore dans l'ancien bloc « gestion_fiches »"}</li>
              <li>Demandes de SAV : {report.storage.sav === "table" ? "dans la table deco_sav, une ligne par demande" : report.storage.sav === "bloc" ? "encore dans l'ancien bloc « gestion_sav »" : "dans un fichier local"}</li>
            </ul>
            {report.storage.database && !upToDate ? <p className="mt-2 text-slate-600">Pour passer au nouveau rangement : dans Supabase, SQL Editor, collez tout le fichier DB/07_fiches_produits_et_sav.sql puis Run. Le logiciel fonctionne avant comme après.</p> : null}
          </div>
        </div>
      </Card>

      <Card className="mb-4 p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-slate-900">
          {alerts.length === 0 ? "Aucune incohérence dans les données" : `${alerts.length} point${alerts.length > 1 ? "s" : ""} à corriger`}
          {infos.length ? ` · ${infos.length} à compléter` : ""}
        </h2>
        <p className="mt-1 text-xs text-slate-500">« À corriger » : une donnée contredit une autre. « À compléter » : une information manque, sans rien fausser.</p>
      </Card>

      {groups.map((group) => (
        <Card key={group} className="mb-4 overflow-hidden">
          <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900 sm:px-5">{group}</h2>
          <ul className="divide-y divide-slate-100">
            {report.checks
              .filter((c) => c.group === group)
              .map((check) => (
                <Row key={check.label} check={check} />
              ))}
          </ul>
        </Card>
      ))}
    </SectionShell>
  );
}
