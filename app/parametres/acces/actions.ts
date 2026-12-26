"use server";

import { auth, clerkClient } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { ACCESS_COOKIE, accessPassword, accessToken } from "@/lib/access";
import { CLERK_ON } from "@/lib/clerk";
import type { Result } from "@/lib/orders/types";
import { forgetTeamAccounts } from "@/lib/planning/mine";
import { PROFILES, readAccess, writeAccess } from "@/lib/roles";
import { accessOfUser, forgetAccess } from "@/lib/roles-server";

/**
 * Qui demande, et pour quel compte ? Renvoie l'identifiant de la personne de la Direction qui demande, ou le message
 * à afficher. Son accès est relu dans Clerk à l'instant, sans passer par la mémoire.
 */
async function directionOnly(userId?: unknown): Promise<{ me: string } | { error: string }> {
  if (!CLERK_ON) return { error: "Les comptes ne sont pas activés sur cette installation." };
  const password = accessPassword();
  if (password && (await cookies()).get(ACCESS_COOKIE)?.value !== (await accessToken(password))) return { error: "Session expirée : reconnectez-vous." };
  const { userId: me } = await auth();
  if (!me || !(await accessOfUser(me, true)).all) return { error: "Seule la direction peut changer les accès." };
  if (userId !== undefined && (typeof userId !== "string" || !/^user_[A-Za-z0-9]+$/.test(userId))) return { error: "Compte introuvable." };
  return { me };
}

/** Longueur minimale d'un mot de passe, réglée dans Clerk (c'est Clerk qui tranche ; ici on prévient avant). */
const MIN_PASSWORD = 15;

const refresh = () => {
  // Un compte créé ou supprimé change qui porte quel prénom : « Mon planning » relit la liste des comptes.
  forgetTeamAccounts();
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

/** Première erreur renvoyée par Clerk (code et champ concerné), s'il y en a une. */
function clerkError(error: unknown): { code: string; field: string } | null {
  const first = (error as { errors?: { code?: string; meta?: { paramName?: string } }[] })?.errors?.[0];
  return first?.code ? { code: first.code, field: first.meta?.paramName ?? "" } : null;
}

/** Identifiant Clerk tiré de l'adresse e-mail : lettres, chiffres, tirets, 4 caractères au moins, jamais que des chiffres. */
function usernameFrom(email: string, attempt: number): string {
  const base = email.split("@")[0].toLowerCase().normalize("NFD").replace(/[^a-z0-9_-]/g, "").slice(0, 40);
  const safe = base.length >= 4 && /[a-z]/.test(base) ? base : `${base}-deco`;
  return attempt === 0 ? safe : `${safe}-${Math.floor(100 + Math.random() * 900)}`;
}

/**
 * Crée le compte d'une personne, avec son profil d'accès. Réservé à la Direction.
 * La personne se connecte ensuite avec son adresse e-mail et le mot de passe choisi ici.
 */
export async function createUserAccount(input: { name: string; email: string; password: string; profile: string }): Promise<Result> {
  try {
    const who = await directionOnly();
    if ("error" in who) return { ok: false, error: who.error };

    const name = String(input?.name ?? "").trim().replace(/\s+/g, " ");
    const email = String(input?.email ?? "").trim().toLowerCase();
    const password = String(input?.password ?? "");
    const profile = PROFILES.find((p) => p.key === input?.profile);
    if (!name || name.length > 60) return { ok: false, error: "Indiquez le prénom de la personne." };
    if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "L'adresse e-mail n'est pas valide." };
    if (password.length < MIN_PASSWORD) return { ok: false, error: `Le mot de passe doit faire au moins ${MIN_PASSWORD} caractères. Le bouton « Générer » en propose un.` };
    if (!profile) return { ok: false, error: "Choisissez un profil." };

    const [firstName, ...rest] = name.split(" ");
    const users = (await clerkClient()).users;
    // L'identifiant (tiré de l'e-mail) peut déjà être pris par un autre compte : on réessaie avec un autre.
    for (let attempt = 0; ; attempt++) {
      try {
        await users.createUser({ emailAddress: [email], username: usernameFrom(email, attempt), password, firstName, lastName: rest.join(" ") || undefined, publicMetadata: { acces: writeAccess(profile.access) } });
        break;
      } catch (error) {
        const problem = clerkError(error);
        if (problem?.code === "form_identifier_exists" && problem.field === "username" && attempt < 3) continue;
        throw error;
      }
    }
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    const problem = clerkError(error);
    if (problem?.code === "form_identifier_exists") return { ok: false, error: "Un compte existe déjà avec cette adresse e-mail." };
    if (problem?.code === "form_password_pwned") return { ok: false, error: "Ce mot de passe est trop connu (il figure dans des listes de mots de passe volés). Choisissez-en un autre, ou cliquez sur « Générer »." };
    if (problem?.field === "password") return { ok: false, error: `Mot de passe refusé : il doit faire au moins ${MIN_PASSWORD} caractères. Le bouton « Générer » en propose un.` };
    if (problem?.field === "email_address") return { ok: false, error: "L'adresse e-mail n'est pas acceptée." };
    console.error("[acces]", error);
    return { ok: false, error: "Le compte n'a pas pu être créé. Réessayez." };
  }
}
