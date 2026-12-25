"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { ACCESS_COOKIE, accessPassword, accessToken } from "@/lib/access";
import { note, type Actor } from "@/lib/actor";
import { CLERK_ON } from "@/lib/clerk";
import { currentActor, tracked } from "@/lib/journal";
import type { Result } from "@/lib/orders/types";
import { monthOf, parisClock, parisDay, parisIso, type Punch, type PunchKind } from "@/lib/pointage";
import { getCode, renewCode, updateMonth } from "@/lib/pointage-store";
import { currentAccess } from "@/lib/roles-server";
import { StoreError } from "@/lib/supabase";

class UserError extends Error {}

/** Deux pointages de la même personne à moins d'une minute : c'est un double scan, pas un départ. */
const DOUBLE_SCAN_MS = 60_000;

async function run<T>(work: () => Promise<T>): Promise<Result<T>> {
  try {
    // Deuxième verrou, en plus du contrôle à l'entrée du site : aucune action sans le code d'accès.
    const password = accessPassword();
    if (password && (await cookies()).get(ACCESS_COOKIE)?.value !== (await accessToken(password))) {
      return { ok: false, error: "Session expirée : reconnectez-vous." };
    }
    const data = await tracked(work);
    revalidatePath("/pointage", "layout");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof UserError || error instanceof StoreError) return { ok: false, error: error.message };
    console.error("[pointage]", error);
    return { ok: false, error: "Une erreur est survenue. Réessayez." };
  }
}

/** Qui pointe : l'adresse du compte, sinon son nom. */
const personKey = (actor: Actor) => (actor.email || actor.name).trim().toLowerCase();

const id = () => randomUUID().replace(/-/g, "").slice(0, 12);

async function direction(): Promise<void> {
  if (!(await currentAccess()).all) throw new UserError("Seule la Direction peut corriger les pointages.");
}

/**
 * Pointe l'arrivée ou le départ de la personne connectée. `code` : celui du QR code scanné au magasin.
 * Le sens (arrivée ou départ) est décidé ici, d'après son dernier pointage du jour.
 */
export async function punch(code: string) {
  return run(async () => {
    const actor = await currentActor();
    const who = personKey(actor);
    if (!who) throw new UserError("Connectez-vous avec votre compte pour pointer.");
    // Compte illisible (panne passagère) : on ne range pas le pointage sous un nom qui n'est pas le sien.
    if (CLERK_ON && !actor.email) throw new UserError("Votre compte n'a pas pu être reconnu. Réessayez dans un instant.");
    if (!code || String(code) !== (await getCode())) throw new UserError("Ce QR code n'est plus valable. Scannez celui affiché au magasin.");
    const now = Date.now();
    const today = parisDay(now);
    return updateMonth(monthOf(today), (punches) => {
      const last = punches.filter((p) => p.who === who && parisDay(p.at) === today).sort((a, b) => a.at.localeCompare(b.at)).at(-1);
      if (last && now - Date.parse(last.at) < DOUBLE_SCAN_MS) throw new UserError(`Vous venez de pointer votre ${last.kind === "in" ? "arrivée" : "départ"} à ${parisClock(last.at)}. Attendez une minute avant de pointer à nouveau.`);
      const kind: PunchKind = last?.kind === "in" ? "out" : "in";
      const entry: Punch = { id: id(), who, name: actor.name, at: new Date(now).toISOString(), kind };
      return { punches: [...punches, entry], result: { kind, time: parisClock(entry.at) } };
    });
  });
}

/** Direction : ajoute à la main un pointage oublié (ex. un départ non pointé). Jour et heure de Paris. */
export async function addPunch(input: { who: string; name: string; date: string; time: string; kind: PunchKind }) {
  return run(async () => {
    await direction();
    const who = String(input?.who ?? "").trim().toLowerCase().slice(0, 120);
    const name = String(input?.name ?? "").trim().slice(0, 80);
    if (!who || !name) throw new UserError("Personne introuvable.");
    const kind: PunchKind = input.kind === "out" ? "out" : "in";
    const at = parisIso(String(input.date ?? ""), String(input.time ?? ""));
    if (!at) throw new UserError("Indiquez le jour et l'heure du pointage.");
    if (Date.parse(at) > Date.now() + 60_000) throw new UserError("Ce pointage est dans le futur.");
    const actor = await currentActor();
    await updateMonth(monthOf(input.date), (punches) => {
      if (punches.some((p) => p.who === who && p.at === at)) throw new UserError("Un pointage existe déjà à cette heure pour cette personne.");
      return { punches: [...punches, { id: id(), who, name, at, kind, by: actor.name || "Direction" }], result: undefined };
    });
    note(`Pointage ajouté à la main : ${kind === "in" ? "arrivée" : "départ"} le ${input.date.split("-").reverse().join("/")} à ${input.time}`, name, "/pointage");
    return undefined;
  });
}

/** Direction : retire un pointage fait par erreur. `date` : le jour (de Paris) du pointage. */
export async function removePunch(input: { id: string; date: string }) {
  return run(async () => {
    await direction();
    const removed = await updateMonth(monthOf(String(input?.date ?? "")), (punches) => {
      const found = punches.find((p) => p.id === input.id);
      if (!found) throw new UserError("Ce pointage n'existe plus.");
      return { punches: punches.filter((p) => p.id !== input.id), result: found };
    });
    note(`Pointage retiré : ${removed.kind === "in" ? "arrivée" : "départ"} du ${parisDay(removed.at).split("-").reverse().join("/")} à ${parisClock(removed.at)}`, removed.name, "/pointage");
    return undefined;
  });
}

/** Direction : change le QR code. L'ancien (une photo gardée dans un téléphone, par exemple) ne permet plus de pointer. */
export async function changeCode() {
  return run(async () => {
    await direction();
    await renewCode();
    note("QR code de pointage changé", "Pointage", "/pointage/qr");
    return undefined;
  });
}
