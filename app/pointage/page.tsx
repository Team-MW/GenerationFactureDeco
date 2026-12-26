import PointageBoard from "@/components/PointageBoard";
import PushReminder from "@/components/PushReminder";
import SectionShell from "@/components/orders/SectionShell";
import { PageHeader } from "@/components/ui";
import { currentActor } from "@/lib/journal";
import { monthOf, nextKind, parisDay, summarize, summarizeDay, weekStart, type PersonSummary } from "@/lib/pointage";
import { getCode, getPunches } from "@/lib/pointage-store";
import { PUSH_ON, PUSH_PUBLIC_KEY } from "@/lib/push";
import { currentAccess } from "@/lib/roles-server";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pointage" };

/**
 * Pointage : ouvert à tout compte connecté. Chacun pointe son arrivée et son départ après avoir scanné le QR code
 * du magasin (l'adresse porte alors le code, `?c=…`), et voit ses heures. La Direction voit en plus toute l'équipe.
 */
export default async function PointagePage({ searchParams }: { searchParams: Promise<{ c?: string; mois?: string }> }) {
  const { c, mois } = await searchParams;
  const [settings, actor, access, code] = await Promise.all([getSettings(), currentActor(), currentAccess(), getCode()]);
  const now = Date.now();
  const today = parisDay(now);
  const currentMonth = monthOf(today);
  // La Direction peut regarder un mois passé ; chacun voit toujours son mois en cours.
  const month = access.all && mois && /^\d{4}-\d{2}$/.test(mois) && mois <= currentMonth ? mois : currentMonth;
  const punches = await getPunches([month, currentMonth, monthOf(weekStart(today))]);

  const who = (actor.email || actor.name).trim().toLowerCase();
  const own = punches.filter((p) => p.who === who);
  const empty: PersonSummary = { who, name: actor.name, today: summarizeDay([], today, now), week: 0, month: 0, days: [], forgotten: 0 };
  const mine = summarize(own, currentMonth, now)[0] ?? empty;
  const scanned = typeof c === "string" && c.length > 0;

  return (
    <SectionShell companyName={settings.companyName} section="Pointage" nav={[{ href: "/pointage", label: "Pointage", short: "Pointage", icon: "clock", exact: true }]}>
      <PageHeader title="Pointage" subtitle="Scannez le QR code du magasin à l'arrivée et au départ : votre temps de présence est calculé tout seul" />
      <PointageBoard
        name={actor.name}
        mine={mine}
        next={nextKind(own, who, now)}
        code={scanned && c === code ? c : ""}
        scanned={scanned}
        direction={access.all}
        team={access.all ? summarize(punches, month, now) : []}
        month={month}
        currentMonth={currentMonth}
        today={today}
        now={now}
      />
      {/* Rappel de départ sur le téléphone, à l'heure de fin prévue au planning (app/api/rappels). */}
      {PUSH_ON ? (
        <div className="mt-5">
          <PushReminder publicKey={PUSH_PUBLIC_KEY} />
        </div>
      ) : null}
    </SectionShell>
  );
}
