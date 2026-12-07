import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, READ_ONLY, ensureDataDir } from "./settings";
import { USES_SUPABASE, readValue, writeValue } from "./supabase";

/**
 * Numéros utiles du magasin (équipe, prestataires…). Enregistrés dans la base (table des paramètres,
 * clé « gestion_contacts »), ou dans data/contacts.json sans base de données. Jamais écrits dans le code :
 * ce sont des numéros personnels. La liste est la même en mode réel et en mode test.
 */
export interface Contact {
  id: string;
  /** Nom et prénom. */
  name: string;
  /** Rôle ou raison d'appeler (« Livreur », « Poubelle »…), facultatif. */
  role: string;
  /** Numéro tel qu'on l'affiche : « 06 12 34 56 78 ». Vide = à compléter. */
  phone: string;
  note: string;
  /** Titre sous lequel le contact est rangé (« Bazar », « Livreurs »…). Vide = pas encore rangé. */
  group: string;
}

const KEY = "gestion_contacts";
const FILE = path.join(DATA_DIR, "contacts.json");
const memory = globalThis as unknown as { __contacts?: Contact[] };
const text = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);

/** « 0612345678 », « 06.12.34.56.78 » → « 06 12 34 56 78 ». Un numéro étranger (« + ») garde ses chiffres. */
export function tidyPhone(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (raw.startsWith("+")) return `+${raw.replace(/\D/g, "").slice(0, 15)}`;
  return raw.replace(/\D/g, "").slice(0, 10).replace(/(\d{2})(?=\d)/g, "$1 ");
}

/**
 * Premier rangement, donné par le magasin. Il passe une seule fois (voir `getContacts`) et ne touche que les fiches
 * sans titre : ensuite, tout se règle à la main sur la page.
 * [début du prénom, titre, rôle mis si le rôle est vide, prénom corrigé]
 */
const FIRST_GROUPS: [string, string, string, string?][] = [
  ["nadia", "Stagiaires", "Stagiaire"],
  ["zia", "Livreurs", "Livreur"],
  ["bassir", "Livreurs", "Livreur"],
  ["fayssal", "Direction", "PDG"],
  ["aziz", "Prestataires", "Intervenant travaux"],
  ["hasar", "Bazar", "Vendeuse", "Hajar"],
  ["hajar", "Bazar", "Vendeuse"],
  ["myriam", "Bazar", ""],
  ["mariam", "Bazar", ""],
  ["mehdi", "Meuble", ""],
];

export function firstGroups(list: Contact[]): Contact[] {
  return list.map((contact) => {
    if (contact.group) return contact;
    const key = contact.name.toLowerCase();
    const found = FIRST_GROUPS.find(([start]) => key.startsWith(start));
    if (found) return { ...contact, name: found[3] ?? contact.name, role: contact.role || found[2], group: found[1] };
    // Le manager : le « Sami / Samy » qui n'est pas le contact des poubelles.
    if (/^sam[iy]\b/.test(key) && !/poubelle/i.test(contact.role)) return { ...contact, role: /pilotage/i.test(contact.role) || !contact.role ? "Manager" : contact.role, group: "Administration" };
    return contact;
  });
}

export function cleanContacts(input: unknown): Contact[] {
  return (Array.isArray(input) ? input : [])
    .slice(0, 500)
    .map((c, index) => ({
      id: text(c?.id, 24).replace(/[^A-Za-z0-9_-]/g, "") || `c${index + 1}`,
      name: text(c?.name, 80),
      role: text(c?.role, 60),
      phone: tidyPhone(c?.phone),
      note: text(c?.note, 200),
      group: text(c?.group, 40),
    }))
    .filter((c) => c.name !== "");
}

/** Témoin du premier rangement : une fois posé, le rangement automatique ne repasse plus jamais. */
const SORTED_KEY = "gestion_contacts_ranges";

export async function getContacts(): Promise<Contact[]> {
  if (USES_SUPABASE) {
    const list = cleanContacts(await readValue<Contact[]>(KEY));
    if (list.length === 0 || (await readValue<boolean>(SORTED_KEY))) return list;
    const sorted = firstGroups(list);
    await writeValue(KEY, sorted);
    await writeValue(SORTED_KEY, true);
    return sorted;
  }
  if (READ_ONLY) return cleanContacts(memory.__contacts);
  try {
    return cleanContacts(JSON.parse(fs.readFileSync(FILE, "utf8")));
  } catch {
    return [];
  }
}

export async function saveContacts(input: unknown): Promise<Contact[]> {
  const value = cleanContacts(input);
  if (USES_SUPABASE) await writeValue(KEY, value);
  else if (READ_ONLY) memory.__contacts = value;
  else {
    ensureDataDir();
    fs.writeFileSync(FILE, JSON.stringify(value, null, 2));
  }
  return value;
}
