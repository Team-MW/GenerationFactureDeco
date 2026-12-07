"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { ACCESS_COOKIE, accessPassword, accessToken } from "@/lib/access";
import { getContacts, saveContacts, tidyPhone } from "@/lib/contacts";
import type { Result } from "@/lib/orders/types";
import { StoreError } from "@/lib/supabase";

class UserError extends Error {}

async function run<T>(work: () => Promise<T>): Promise<Result<T>> {
  try {
    // Deuxième verrou, en plus du contrôle à l'entrée du site : aucune action sans le code d'accès.
    const password = accessPassword();
    if (password && (await cookies()).get(ACCESS_COOKIE)?.value !== (await accessToken(password))) {
      return { ok: false, error: "Session expirée : reconnectez-vous." };
    }
    const data = await work();
    revalidatePath("/contacts");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof UserError || error instanceof StoreError) return { ok: false, error: error.message };
    console.error("[contacts]", error);
    return { ok: false, error: "Une erreur est survenue. Réessayez." };
  }
}

/** Ajoute un numéro utile, ou modifie celui dont l'identifiant est donné. */
export async function saveContact(input: { id?: string; name: string; role: string; phone: string; note: string; group: string }) {
  return run(async () => {
    const name = String(input?.name ?? "").trim();
    if (!name) throw new UserError("Indiquez le nom de la personne.");
    const phone = tidyPhone(input.phone);
    const digits = phone.replace(/\D/g, "");
    if (phone && !(phone.startsWith("+") ? digits.length >= 8 : digits.length === 10 && digits.startsWith("0"))) throw new UserError("Le numéro doit avoir 10 chiffres (ou commencer par + pour l'étranger).");
    const list = await getContacts();
    const fields = { name, role: input.role, phone, note: input.note, group: String(input.group ?? "") };
    const existing = input.id ? list.find((c) => c.id === input.id) : undefined;
    if (input.id && !existing) throw new UserError("Ce contact n'existe plus.");
    if (existing) Object.assign(existing, fields);
    else list.push({ id: randomUUID().replace(/-/g, "").slice(0, 12), ...fields });
    await saveContacts(list);
    return undefined;
  });
}

/** Range un contact sous un titre (vide = le sortir de son titre). */
export async function setContactGroup(contactId: string, group: string) {
  return run(async () => {
    const list = await getContacts();
    const contact = list.find((c) => c.id === contactId);
    if (!contact) throw new UserError("Ce contact n'existe plus.");
    contact.group = String(group ?? "");
    await saveContacts(list);
    return undefined;
  });
}

export async function deleteContact(contactId: string) {
  return run(async () => {
    const list = await getContacts();
    await saveContacts(list.filter((c) => c.id !== contactId));
    return undefined;
  });
}
