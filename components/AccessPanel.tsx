import { auth, clerkClient } from "@clerk/nextjs/server";
import AccessBoard, { type Person, type Sheet } from "@/components/AccessBoard";
import { Card } from "@/components/ui";
import { accountKey, accountName } from "@/lib/actor";
import { CLERK_ON } from "@/lib/clerk";
import { parisToday } from "@/lib/orders/logic";
import { planningState } from "@/lib/planning/store";
import { personOfAccount } from "@/lib/pointage-absences";
import { getPointageLinks } from "@/lib/pointage-store";
import { readAccess } from "@/lib/roles";

const capital = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text);

/** « hajar hajar » → « Hajar » ; « Sofian dev » → « Sofian dev ». */
function displayName(first: string | null, last: string | null, username: string | null, email: string): string {
  const a = (first ?? "").trim();
  const b = (last ?? "").trim();
  const name = a && b && a.toLowerCase() !== b.toLowerCase() ? `${a} ${b}` : a || b;
  return capital(name || username || email.split("@")[0] || "Compte sans nom");
}

/** Les comptes de l'équipe, lus dans Clerk, du plus ancien au plus récent. */
async function people(): Promise<(Person & { fullName: string })[]> {
  const { userId: me } = await auth();
  const { data } = await (await clerkClient()).users.getUserList({ limit: 200, orderBy: "+created_at" });
  return data.map((user) => {
    const email = user.primaryEmailAddress?.emailAddress ?? user.emailAddresses[0]?.emailAddress ?? "";
    // `who` et `fullName` : la clé et le nom du compte tels que le pointage et « Mon planning » les lisent.
    const fullName = accountName(user.firstName, user.lastName, user.username, email);
    return { id: user.id, name: displayName(user.firstName, user.lastName, user.username, email), email, who: accountKey({ name: fullName, email }), fullName, access: readAccess(user.publicMetadata?.acces), lastSignInAt: user.lastSignInAt, me: user.id === me, sheet: null };
  });
}

/**
 * La fiche du planning de chaque compte (celle que la personne voit dans « Mon planning ») et la liste des fiches
 * à proposer. null si le planning n'a pas pu être lu : la colonne n'est alors pas affichée.
 */
async function sheets(list: (Person & { fullName: string })[]): Promise<{ id: number; name: string }[] | null> {
  try {
    const today = parisToday();
    const [{ employees }, links] = await Promise.all([planningState(today, today), getPointageLinks()]);
    const accounts = list.map(({ who, fullName }) => ({ who, name: fullName }));
    const nameOf = new Map(employees.map((employee) => [employee.id, employee.name]));
    for (const person of list) {
      const owner = personOfAccount({ who: person.who, name: person.fullName }, accounts, employees, links.links);
      person.sheet = { id: owner.id, by: owner.by, name: nameOf.get(owner.id) ?? "" } satisfies Sheet;
    }
    return employees.filter((employee) => employee.active).map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  } catch (error) {
    console.error("[acces] planning illisible", error);
    return null;
  }
}

/**
 * Le tableau « qui a accès à quoi », avec les comptes lus dans Clerk. Affiché dans les Paramètres et dans le Planning ;
 * les deux pages sont réservées à la Direction (voir lib/roles.ts).
 */
export default async function AccessPanel() {
  const list = CLERK_ON ? await people().catch(() => null) : null;
  if (list) {
    const team = await sheets(list);
    return <AccessBoard people={list.map(({ id, name, email, who, access, lastSignInAt, me, sheet }) => ({ id, name, email, who, access, lastSignInAt, me, sheet }))} team={team} />;
  }
  return (
    <Card className="px-5 py-4 text-sm text-slate-700">
      {CLERK_ON ? "La liste des comptes n'a pas pu être lue. Rechargez la page dans un instant." : "Les comptes par personne ne sont pas activés sur cette installation : seul le code d'accès protège le logiciel, et tout le monde voit tout."}
    </Card>
  );
}
