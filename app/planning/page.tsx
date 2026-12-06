import PlanningApp from "@/components/planning/PlanningApp";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Planning du personnel" };

/** Planning de l'équipe : semaine type de chacun, modifications ponctuelles, agenda et camions. */
export default function PlanningPage() {
  return (
    <>
      <div className="no-print">
        <PageHeader title="Planning du personnel" subtitle="Horaires de l'équipe, agenda du magasin et camions attendus" />
      </div>
      <PlanningApp />
    </>
  );
}
