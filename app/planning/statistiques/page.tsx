import PlanningStats from "@/components/planning/PlanningStats";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Statistiques du planning" };

/** Bilan du planning par personne : heures travaillées, jours, absences, écart avec le contrat. */
export default function PlanningStatsPage() {
  return (
    <>
      <div className="no-print">
        <PageHeader title="Statistiques" subtitle="Temps de travail, jours travaillés et absences de chaque personne, d'après le planning" />
      </div>
      <PlanningStats />
    </>
  );
}
