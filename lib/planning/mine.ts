import { clerkClient } from "@clerk/nextjs/server";
import { accountKey, accountName } from "../actor";
import { CLERK_ON } from "../clerk";
import { currentActor } from "../journal";
import { personOfAccount, type Account, type SheetOwner } from "../pointage-absences";
import { getPointageLinks } from "../pointage-store";
import type { Employee } from "./logic";

/**
 * « Mon planning » : à quelle fiche du planning appartient le compte connecté.
 *
 * Le lien compte ↔ personne est le même que pour le pointage (`pointage_liens`) : la Direction le choisit dans
 * « Accès de l'équipe » (ou dans « Pointages et absences »). Tant qu'elle n'a rien choisi, le prénom du compte suffit
 * s'il désigne une seule personne du planning, sans le moindre doute (voir `personOfAccount`).
 */

const KEEP_MS = 60_000;
const memory = globalThis as unknown as { __teamAccounts?: { at: number; list: Account[] } };

/** Tous les comptes de l'équipe (leur clé et leur nom), lus dans Clerk et gardés une minute. null : liste illisible. */
export async function teamAccounts(): Promise<Account[] | null> {
  if (!CLERK_ON) return [];
  const known = memory.__teamAccounts;
  if (known && Date.now() - known.at < KEEP_MS) return known.list;
  try {
    const { data } = await (await clerkClient()).users.getUserList({ limit: 200 });
    const list = data.map((user) => {
      const email = user.primaryEmailAddress?.emailAddress ?? user.emailAddresses[0]?.emailAddress ?? "";
      const name = accountName(user.firstName, user.lastName, user.username, email);
      return { who: accountKey({ name, email }), name };
    });
    memory.__teamAccounts = { at: Date.now(), list };
    return list;
  } catch (error) {
    console.error("[mon planning] comptes illisibles", error);
    return known?.list ?? null;
  }
}

/** À appeler quand un compte est créé ou supprimé : la liste est relue au prochain affichage. */
export const forgetTeamAccounts = () => void delete memory.__teamAccounts;

export interface MySheet {
  /** La fiche du planning de la personne connectée ; null si on ne sait pas laquelle c'est. */
  person: Employee | null;
  by: SheetOwner["by"];
}

/** La fiche du planning du compte connecté, parmi `employees`. */
export async function mySheet(employees: Employee[]): Promise<MySheet> {
  const actor = await currentActor();
  const who = accountKey(actor);
  // Compte illisible (panne passagère de Clerk) : on ne montre le planning de personne.
  if (!who || (CLERK_ON && !actor.email)) return { person: null, by: "aucun" };
  const [links, accounts] = await Promise.all([getPointageLinks(), teamAccounts()]);
  const account = { who, name: actor.name };
  // Sans la liste des comptes (`accounts` vaut null), impossible de vérifier qu'un seul compte porte ce prénom :
  // seul un lien choisi par la Direction compte alors.
  const owner = personOfAccount(account, accounts, employees, links.links);
  const person = owner.id ? (employees.find((employee) => employee.id === owner.id && employee.active) ?? null) : null;
  return { person, by: person ? owner.by : owner.by === "exclu" ? "exclu" : "aucun" };
}
