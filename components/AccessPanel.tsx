import { auth, clerkClient } from "@clerk/nextjs/server";
import AccessBoard, { type Person } from "@/components/AccessBoard";
import { Card } from "@/components/ui";
import { CLERK_ON } from "@/lib/clerk";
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
async function people(): Promise<Person[]> {
  const { userId: me } = await auth();
  const { data } = await (await clerkClient()).users.getUserList({ limit: 200, orderBy: "+created_at" });
  return data.map((user) => {
    const email = user.primaryEmailAddress?.emailAddress ?? user.emailAddresses[0]?.emailAddress ?? "";
    return { id: user.id, name: displayName(user.firstName, user.lastName, user.username, email), email, access: readAccess(user.publicMetadata?.acces), lastSignInAt: user.lastSignInAt, me: user.id === me };
  });
}

/**
 * Le tableau « qui a accès à quoi », avec les comptes lus dans Clerk. Affiché dans les Paramètres et dans le Planning ;
 * les deux pages sont réservées à la Direction (voir lib/roles.ts).
 */
export default async function AccessPanel() {
  const list = CLERK_ON ? await people().catch(() => null) : null;
  if (list) return <AccessBoard people={list} />;
  return (
    <Card className="px-5 py-4 text-sm text-slate-700">
      {CLERK_ON ? "La liste des comptes n'a pas pu être lue. Rechargez la page dans un instant." : "Les comptes par personne ne sont pas activés sur cette installation : seul le code d'accès protège le logiciel, et tout le monde voit tout."}
    </Card>
  );
}
