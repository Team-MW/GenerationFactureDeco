import AccessPanel from "@/components/AccessPanel";
import { PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Accès de l'équipe" };

/**
 * Le tableau des accès, à côté du planning du personnel. Même tableau que Paramètres › Accès de l'équipe ;
 * réservé à la Direction, même pour quelqu'un qui a accès au planning (voir lib/roles.ts).
 */
export default function PlanningAccessPage() {
  return (
    <>
      <PageHeader title="Accès de l'équipe" subtitle="Qui a accès à quoi : cliquez sur une case pour donner ou retirer un espace" />
      <AccessPanel />
    </>
  );
}
