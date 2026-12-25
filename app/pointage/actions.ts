"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { ACCESS_COOKIE, accessPassword, accessToken } from "@/lib/access";
import { note, type Actor } from "@/lib/actor";
import { CLERK_ON } from "@/lib/clerk";
import { currentActor, tracked } from "@/lib/journal";
import { currentScope } from "@/lib/orders/store";
import type { Result } from "@/lib/orders/types";
import { monthOf, parisClock, parisDay, parisIso, type Punch, type PunchKind } from "@/lib/pointage";
import { planningState } from "@/lib/planning/store";
import { POINTAGE_START, hoursText, manualId } from "@/lib/pointage-absences";
import { frozenPart, liveReport } from "@/lib/pointage-report";
import { forgetFirstPunch, getClosure, getCode, noteFirstPunch, renewCode, setClosure, updateMonth, updatePointageLinks } from "@/lib/pointage-store";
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
    revalidatePath("/planning/pointages");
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
    const date = String(input?.date ?? "");
    const at = isDay(date) ? parisIso(date, String(input?.time ?? "")) : "";
    if (!at || parisDay(at) !== date) throw new UserError("Indiquez le jour et l'heure du pointage.");
    if (Date.parse(at) > Date.now() + 60_000) throw new UserError("Ce pointage est dans le futur.");
    const actor = await currentActor();
    await updateMonth(monthOf(date), (punches) => {
      if (punches.some((p) => p.who === who && p.at === at)) throw new UserError("Un pointage existe déjà à cette heure pour cette personne.");
      return { punches: [...punches, { id: id(), who, name, at, kind, by: actor.name || "Direction" }], result: undefined };
    });
    await noteFirstPunch(who, name, parisDay(at));
    note(`Pointage ajouté à la main : ${kind === "in" ? "arrivée" : "départ"} le ${frDay(date)} à ${parisClock(at)}`, name, "/pointage");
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
    await forgetFirstPunch(removed.who, parisDay(removed.at));
    note(`Pointage retiré : ${removed.kind === "in" ? "arrivée" : "départ"} du ${parisDay(removed.at).split("-").reverse().join("/")} à ${parisClock(removed.at)}`, removed.name, "/pointage");
    return undefined;
  });
}

/* ───────────── Page Planning › « Pointages et absences » (Direction seulement) ───────────── */

const frDay = (date: string) => date.split("-").reverse().join("/");
/** Un jour qui existe vraiment : « 2027-01-32 » ou « 2027-02-30 » sont refusés. */
function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T12:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

/**
 * Direction : la personne était là mais n'a pas pointé. Ajoute d'un coup son arrivée et son départ (les deux ou rien).
 * `who`, `name` : le compte de la personne (ou « planning:12 » si elle n'a pas de compte).
 */
export async function addDay(input: { who: string; name: string; date: string; start: string; end: string }) {
  return run(async () => {
    await direction();
    const who = String(input?.who ?? "").trim().toLowerCase().slice(0, 120);
    const name = String(input?.name ?? "").trim().slice(0, 80);
    if (!who || !name) throw new UserError("Personne introuvable.");
    const date = String(input?.date ?? "");
    const from = isDay(date) ? parisIso(date, String(input?.start ?? "")) : "";
    const to = isDay(date) ? parisIso(date, String(input?.end ?? "")) : "";
    if (!from || !to || parisDay(from) !== date || parisDay(to) !== date) throw new UserError("Indiquez le jour, l'heure d'arrivée et l'heure de départ.");
    if (Date.parse(to) <= Date.parse(from)) throw new UserError("Le départ doit être après l'arrivée.");
    if (Date.parse(to) > Date.now() + 60_000) throw new UserError("Ce pointage est dans le futur.");
    const actor = await currentActor();
    const by = actor.name || "Direction";
    await updateMonth(monthOf(date), (punches) => {
      if (punches.some((p) => p.who === who && parisDay(p.at) === date)) throw new UserError("Cette personne a déjà des pointages ce jour-là : corrigez-les un par un.");
      return { punches: [...punches, { id: id(), who, name, at: from, kind: "in" as PunchKind, by }, { id: id(), who, name, at: to, kind: "out" as PunchKind, by }], result: undefined };
    });
    await noteFirstPunch(who, name, date);
    note(`Journée ajoutée à la main le ${frDay(date)} : arrivée ${parisClock(from)}, départ ${parisClock(to)}`, name, "/planning/pointages");
    return undefined;
  });
}

/**
 * Direction : dit à quelle personne du planning appartient un compte qui pointe.
 * `employeeId` : la personne ; 0 = ce compte ne compte pour personne ; -1 = retirer le lien.
 */
export async function linkAccounts(input: { who: string; employeeId: number }[]) {
  return run(async () => {
    await direction();
    const today = parisDay(Date.now());
    const employees = (await planningState(today, today)).employees;
    const wanted = (Array.isArray(input) ? input : []).slice(0, 200).map((item) => ({ who: String(item?.who ?? "").trim().toLowerCase().slice(0, 120), employeeId: typeof item?.employeeId === "number" ? item.employeeId : Number.NaN }));
    if (wanted.length === 0) throw new UserError("Aucun compte à relier.");
    for (const { who, employeeId } of wanted) {
      if (!who || !Number.isInteger(employeeId) || employeeId < -1) throw new UserError("Compte ou personne introuvable.");
      if (manualId(who)) throw new UserError("Ce compte a été créé pour une personne du planning : il lui reste relié.");
      if (employeeId > 0 && !employees.some((employee) => employee.id === employeeId)) throw new UserError("Cette personne n'est plus au planning.");
    }
    const state = await updatePointageLinks((links) => {
      let changed = false;
      for (const { who, employeeId } of wanted) {
        if (employeeId === -1 ? who in links.links : links.links[who] !== employeeId) changed = true;
        if (employeeId === -1) delete links.links[who];
        else links.links[who] = employeeId;
      }
      return changed;
    });
    for (const { who, employeeId } of wanted) {
      const person = employeeId > 0 ? (employees.find((employee) => employee.id === employeeId)?.name ?? "") : "";
      note(employeeId === -1 ? "Compte de pointage délié" : employeeId === 0 ? "Compte de pointage noté « ne fait pas partie du planning »" : `Compte de pointage relié à ${person}`, state.names[who] || who, "/planning/pointages");
    }
    return undefined;
  });
}

/** Direction : choisit le jour à partir duquel on compte les absences d'une personne. Date vide : retour au réglage automatique. */
export async function setTrackingStart(input: { employeeId: number; date: string }) {
  return run(async () => {
    await direction();
    const employeeId = Number(input?.employeeId);
    const date = String(input?.date ?? "");
    const today = parisDay(Date.now());
    const person = (await planningState(today, today)).employees.find((employee) => employee.id === employeeId);
    if (!person) throw new UserError("Cette personne n'est plus au planning.");
    if (date && !isDay(date)) throw new UserError("Date invalide.");
    if (date && date < POINTAGE_START) throw new UserError(`Le pointage a été mis en service le ${frDay(POINTAGE_START)} : choisissez une date à partir de ce jour.`);
    if (date && date > today) throw new UserError("Choisissez une date passée, ou aujourd'hui.");
    await updatePointageLinks((links) => {
      if ((links.from[String(employeeId)] ?? "") === date) return false;
      if (date) links.from[String(employeeId)] = date;
      else delete links.from[String(employeeId)];
      return true;
    });
    note(date ? `Absences comptées à partir du ${frDay(date)}` : "Absences comptées à partir du lendemain du premier pointage (réglage automatique)", person.name, "/planning/pointages");
    return undefined;
  });
}

/** Direction : note qu'un jour le magasin était fermé (personne n'était attendu), ou l'inverse. */
export async function setClosedDay(input: { date: string; closed: boolean }) {
  return run(async () => {
    await direction();
    const date = String(input?.date ?? "");
    if (!isDay(date) || date < POINTAGE_START || date > parisDay(Date.now())) throw new UserError("Date invalide.");
    const closed = Boolean(input?.closed);
    await updatePointageLinks((links) => {
      if (links.closed.includes(date) === closed && !(closed && links.opened.includes(date))) return false;
      links.closed = closed ? [...new Set([...links.closed, date])].sort() : links.closed.filter((day) => day !== date);
      // Un jour ne peut pas être à la fois fermé et confirmé ouvert.
      if (closed) links.opened = links.opened.filter((day) => day !== date);
      return true;
    });
    note(closed ? `Magasin noté fermé le ${frDay(date)} (aucune absence comptée ce jour-là)` : `Le ${frDay(date)} n'est plus noté « magasin fermé »`, "Pointages et absences", "/planning/pointages");
    return undefined;
  });
}

/**
 * Direction : un jour où personne n'a scanné, confirme que le magasin était bien ouvert. Ceux qui n'ont aucun pointage
 * ce jour-là sont alors comptés absents (la Direction ajoute à la main la journée de ceux qui étaient là).
 */
export async function setOpenDay(input: { date: string; open: boolean }) {
  return run(async () => {
    await direction();
    const date = String(input?.date ?? "");
    if (!isDay(date) || date < POINTAGE_START || date >= parisDay(Date.now())) throw new UserError("Date invalide.");
    const open = Boolean(input?.open);
    await updatePointageLinks((links) => {
      if (links.opened.includes(date) === open && !(open && links.closed.includes(date))) return false;
      links.opened = open ? [...new Set([...links.opened, date])].sort() : links.opened.filter((day) => day !== date);
      if (open) links.closed = links.closed.filter((day) => day !== date);
      return true;
    });
    note(open ? `Le ${frDay(date)}, personne n'avait scanné : magasin confirmé ouvert (ceux qui n'ont pas pointé sont comptés absents)` : `Le ${frDay(date)} n'est plus noté « magasin ouvert »`, "Pointages et absences", "/planning/pointages");
    return undefined;
  });
}

const frMonth = (month: string) => month.split("-").reverse().join("/");
/** Un mois terminé, depuis la mise en service du pointage. */
function finishedMonth(value: unknown): string {
  const month = String(value ?? "");
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month < POINTAGE_START.slice(0, 7)) throw new UserError("Mois invalide.");
  if (month >= monthOf(parisDay(Date.now()))) throw new UserError("Ce mois n'est pas terminé : il ne peut pas encore être clôturé.");
  return month;
}

/**
 * Direction : clôture un mois terminé. Ses chiffres sont recalculés ici, puis figés : ils ne bougent plus si le
 * planning, un lien de compte ou un pointage change ensuite (la page signale alors l'écart). Clôturer un mois déjà
 * clôturé le fige de nouveau, avec les chiffres du moment.
 */
export async function closeMonth(input: { month: string }) {
  return run(async () => {
    await direction();
    const month = finishedMonth(input?.month);
    const report = await liveReport(month, Date.now());
    const actor = await currentActor();
    await setClosure(month, { at: new Date().toISOString(), by: actor.name || "Direction", data: frozenPart(report) });
    note(`Mois ${frMonth(month)} clôturé : chiffres figés (${hoursText(report.totals.absence, "0h00")} d'absence, ${report.trackedCount} personne${report.trackedCount > 1 ? "s" : ""} suivie${report.trackedCount > 1 ? "s" : ""})`, "Pointages et absences", `/planning/pointages?mois=${month}`);
    return undefined;
  });
}

/** Direction : rouvre un mois clôturé. Ses chiffres sont de nouveau recalculés à chaque affichage. */
export async function reopenMonth(input: { month: string }) {
  return run(async () => {
    await direction();
    const month = finishedMonth(input?.month);
    if (!(await getClosure(month))) return undefined;
    await setClosure(month, null);
    note(`Mois ${frMonth(month)} rouvert : ses chiffres ne sont plus figés`, "Pointages et absences", `/planning/pointages?mois=${month}`);
    return undefined;
  });
}

/** Direction : change le QR code. L'ancien (une photo gardée dans un téléphone, par exemple) ne permet plus de pointer. */
export async function changeCode() {
  return run(async () => {
    await direction();
    // Le code est commun au mode test et au vrai site : le changer ici rendrait l'affiche du magasin inutilisable.
    if ((await currentScope()) === "test") throw new UserError("Quittez le mode test pour changer le QR code.");
    await renewCode();
    note("QR code de pointage changé", "Pointage", "/pointage/qr");
    return undefined;
  });
}
