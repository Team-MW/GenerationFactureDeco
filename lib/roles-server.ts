import { auth, clerkClient } from "@clerk/nextjs/server";
import { CLERK_ON } from "./clerk";
import { FULL_ACCESS, NO_ACCESS, readAccess, type Access } from "./roles";

/**
 * Accès du compte connecté, lu dans Clerk (voir lib/roles.ts).
 *
 * L'accès est gardé quelques secondes en mémoire : le contrôle se fait à chaque page, on n'interroge pas Clerk à
 * chaque fois. Un changement d'accès est donc pris en compte en moins d'une demi-minute.
 */
const KEEP_MS = 20_000;
const cache = new Map<string, { at: number; access: Access }>();

export async function accessOfUser(userId: string, fresh = false): Promise<Access> {
  const known = cache.get(userId);
  if (!fresh && known && Date.now() - known.at < KEEP_MS) return known.access;
  try {
    const user = await (await clerkClient()).users.getUser(userId);
    const access = readAccess(user.publicMetadata?.acces);
    cache.set(userId, { at: Date.now(), access });
    return access;
  } catch (error) {
    // Compte supprimé (Clerk répond « introuvable ») : plus aucun accès, même s'il en avait un en mémoire.
    if ((error as { status?: number })?.status === 404) {
      cache.delete(userId);
      return NO_ACCESS;
    }
    // Clerk injoignable : on garde le dernier accès connu ; sans rien de connu, on n'ouvre rien.
    console.error("[acces]", error);
    return known?.access ?? NO_ACCESS;
  }
}

/** À appeler après un changement d'accès : la prochaine page relit Clerk. */
export const forgetAccess = (userId: string) => void cache.delete(userId);

/**
 * Sans comptes Clerk (seul le code d'accès protège le site), tout le monde a le même accès : tout, sauf si la
 * variable ACCES_SANS_COMPTE donne une liste d'espaces (« livreur,sav »).
 */
export function accessWithoutAccounts(): Access {
  const list = process.env.ACCES_SANS_COMPTE;
  return list === undefined ? FULL_ACCESS : readAccess(list.split(",").map((key) => key.trim()));
}

/** Accès de la personne qui regarde la page (pages et actions du serveur). */
export async function currentAccess(): Promise<Access> {
  if (!CLERK_ON) return accessWithoutAccounts();
  const { userId } = await auth();
  return userId ? accessOfUser(userId) : NO_ACCESS;
}
