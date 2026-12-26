import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Qui fait l'action en cours (compte connecté), et ce qu'elle a changé, pour le journal.
 *
 * Ce fichier ne fait que porter l'information le temps d'une action du serveur : il n'a aucune dépendance, pour
 * pouvoir être lu partout (création des bons, enregistrement). La lecture du compte et le rangement du journal
 * sont dans lib/journal.ts.
 */
export interface Actor {
  /** Nom affiché dans le journal (prénom et nom du compte, sinon son adresse). */
  name: string;
  email: string;
}

/** Une ligne à écrire dans le journal : ce qui a été fait, et sur quoi. */
export interface Note {
  text: string;
  /** Ce qui est concerné, en clair (« Canapé Orion », « Arrivage 20/12 »). */
  target: string;
  /** Page à ouvrir pour voir l'élément, s'il y en a une. */
  link: string;
}

interface Context {
  actor: Actor;
  notes: Note[];
}

// Une seule instance pour tout le serveur, même si ce fichier est chargé par plusieurs paquets de code.
const globals = globalThis as unknown as { __actorStorage?: AsyncLocalStorage<Context> };
const storage = (globals.__actorStorage ??= new AsyncLocalStorage<Context>());

/** Nom de la personne qui fait l'action en cours ; vide hors d'une action (page publique, tâche automatique). */
export const actorName = (): string => storage.getStore()?.actor.name ?? "";

/** Note une action pour le journal (stock, arrivages…). Sans action en cours, ne fait rien. */
export function note(text: string, target = "", link = ""): void {
  storage.getStore()?.notes.push({ text, target, link });
}

/** Un enregistrement qui recommence (deux personnes en même temps) repart d'une liste vide : rien n'est noté deux fois. */
export function resetNotes(): void {
  const context = storage.getStore();
  if (context) context.notes.length = 0;
}

/** Exécute une action au nom d'une personne et rend, avec son résultat, ce qu'elle a noté pour le journal. */
export async function runAs<T>(actor: Actor, work: () => Promise<T>): Promise<{ data: T; notes: Note[] }> {
  const context: Context = { actor, notes: [] };
  const data = await storage.run(context, work);
  return { data, notes: context.notes };
}

/** Clé d'un compte dans le pointage et le planning : son adresse e-mail, sinon son nom, en minuscules. */
export const accountKey = (account: { name: string; email: string }) => (account.email || account.name).trim().toLowerCase();

/** Nom d'un compte : prénom et nom, sinon son identifiant, sinon le début de son adresse. */
export const accountName = (first: string | null, last: string | null, username: string | null, email: string) =>
  [first, last].filter(Boolean).join(" ").trim() || username || email.split("@")[0] || "Compte sans nom";
