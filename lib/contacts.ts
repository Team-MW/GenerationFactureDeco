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

export async function getContacts(): Promise<Contact[]> {
  if (USES_SUPABASE) return cleanContacts(await readValue<Contact[]>(KEY));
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
