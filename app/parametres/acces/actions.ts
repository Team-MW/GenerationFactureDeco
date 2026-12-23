"use server";

import { auth, clerkClient } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { ACCESS_COOKIE, accessPassword, accessToken } from "@/lib/access";
import { CLERK_ON } from "@/lib/clerk";
import type { Result } from "@/lib/orders/types";
import { readAccess, writeAccess } from "@/lib/roles";
import { accessOfUser, forgetAccess } from "@/lib/roles-server";

/**
 * Qui demande, et pour quel compte ? Renvoie l'identifiant de la personne de la Direction qui demande, ou le message
 * à afficher. Son accès est relu dans Clerk à l'instant, sans passer par la mémoire.
 */
async function directionOnly(userId: unknown): Promise<{ me: string } | { error: string }> {
  if (!CLERK_ON) return { error: "Les comptes ne sont pas activés sur cette installation." };
  const password = accessPassword();
  if (password && (await cookies()).get(ACCESS_COOKIE)?.value !== (await accessToken(password))) return { error: "Session expirée : reconnectez-vous." };
  const { userId: me } = await auth();
  if (!me || !(await accessOfUser(me, true)).all) return { error: "Seule la direction peut changer les accès." };
  if (typeof userId !== "string" || !/^user_[A-Za-z0-9]+$/.test(userId)) return { error: "Compte introuvable." };
  return { me };
}

const refresh = () => {
  revalidatePath("/parametres/acces");
  revalidatePath("/planning/acces");
};

/**
 * Change ce qu'un compte peut ouvrir dans le logiciel. Réservé à la Direction.
 * `value` : "tout" (Direction) ou la liste des espaces (voir lib/roles.ts) ; l'accès est rangé dans Clerk.
 */
export async function setUserAccess(userId: string, value: unknown): Promise<Result> {
  try {
    const who = await directionOnly(userId);
    if ("error" in who) return { ok: false, error: who.error };
    const { me } = who;

    const access = readAccess(value);
    if (userId === me && !access.all) return { ok: false, error: "Vous ne pouvez pas retirer votre propre accès Direction. Un autre compte Direction peut le faire." };

    await (await clerkClient()).users.updateUserMetadata(userId, { publicMetadata: { acces: writeAccess(access) } });
    forgetAccess(userId);
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    console.error("[acces]", error);
    return { ok: false, error: "L'accès n'a pas pu être enregistré. Réessayez." };
  }
}

/**
 * Supprime un compte : la personne ne peut plus se connecter au logiciel. Réservé à la Direction, définitif
 * (le compte est supprimé dans Clerk). On ne supprime pas son propre compte.
 */
export async function deleteUserAccount(userId: string): Promise<Result> {
  try {
    const who = await directionOnly(userId);
    if ("error" in who) return { ok: false, error: who.error };
    if (userId === who.me) return { ok: false, error: "Vous ne pouvez pas supprimer votre propre compte. Un autre compte Direction peut le faire." };

    await (await clerkClient()).users.deleteUser(userId);
    forgetAccess(userId);
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    // Déjà supprimé par quelqu'un d'autre : le résultat voulu est atteint.
    if ((error as { status?: number })?.status === 404) {
      refresh();
      return { ok: true, data: undefined };
    }
    console.error("[acces]", error);
    return { ok: false, error: "Le compte n'a pas pu être supprimé. Réessayez." };
  }
}
