import PointageAbsences from "@/components/planning/PointageAbsences";
import { PageHeader } from "@/components/ui";
import { monthOf, parisDay } from "@/lib/pointage";
import { absenceReport, withoutEmails } from "@/lib/pointage-report";
import { currentAccess } from "@/lib/roles-server";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pointages et absences" };

/**
 * Pointages et absences : pour un mois, ce que le planning prévoyait et ce que chacun a pointé, donc ses heures
 * d'absence, ses retards et ses heures en plus, pour préparer les salaires. Les règles : lib/pointage-absences.ts.
 * Réservé à la Direction (lib/roles.ts) : ce sont les retards, les absences et les maladies de toute l'équipe.
 */
export default async function PointagesAbsencesPage({ searchParams }: { searchParams: Promise<{ mois?: string }> }) {
  const [{ mois }, access] = await Promise.all([searchParams, currentAccess()]);
  const now = Date.now();
  const currentMonth = monthOf(parisDay(now));
  // De la mise en service (décembre 2026) au mois en cours.
  const month = typeof mois === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(mois) && mois >= "2026-12" && mois <= currentMonth ? mois : currentMonth;
  const report = await absenceReport(month, now);
  return (
    <>
      <div className="no-print">
        <PageHeader title="Pointages et absences" subtitle="Qui a pointé, et les heures d'absence de chacun dans le mois, pour préparer les salaires" />
      </div>
      <PointageAbsences key={month} report={access.all ? report : withoutEmails(report)} direction={access.all} />
    </>
  );
}
