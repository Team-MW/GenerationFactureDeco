import { createHmac, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { emailKey } from "../customers";
import { currentScope } from "../orders/store";
import { DATA_DIR, READ_ONLY, ensureDataDir } from "../settings";
import { USES_SUPABASE, readValue, writeValue } from "../supabase";
import { prune, type Campaign } from "./logic";

/**
 * Rangement des campagnes e-mail, côté serveur. Trois valeurs dans la table des paramètres (ou dans data/ en local) :
 *   - « campagnes »              : les campagnes et l'état de chaque envoi (le mode test a sa copie, « campagnes_test ») ;
 *   - « campagnes_desinscrits »  : les adresses qui ne veulent plus recevoir d'e-mails du magasin ;
 *   - « carte_clients »          : position des adresses déjà cherchées, pour la carte de la clientèle.
 * Elles sont séparées pour qu'une désinscription reçue pendant un envoi n'écrase pas l'avancement de la campagne.
 */
const memory = globalThis as unknown as { __campaigns?: Record<string, unknown> };
const file = (name: string) => path.join(DATA_DIR, `${name}.json`);

async function read<T>(name: string, fallback: T): Promise<T> {
  if (USES_SUPABASE) return (await readValue<T>(name)) ?? fallback;
  if (READ_ONLY) return (memory.__campaigns?.[name] as T | undefined) ?? fallback;
  try {
    return JSON.parse(fs.readFileSync(file(name), "utf8")) as T;
  } catch {
    return fallback;
  }
}

async function write(name: string, value: unknown): Promise<void> {
  if (USES_SUPABASE) await writeValue(name, value);
  else if (READ_ONLY) (memory.__campaigns ??= {})[name] = value;
  else {
    ensureDataDir();
    fs.writeFileSync(file(name), JSON.stringify(value));
  }
}

const campaignsKey = async () => ((await currentScope()) === "test" ? "campagnes_test" : "campagnes");

export async function getCampaigns(): Promise<Campaign[]> {
  const value = await read<{ list?: Campaign[] }>(await campaignsKey(), {});
  return Array.isArray(value?.list) ? value.list : [];
}

export async function saveCampaigns(list: Campaign[]): Promise<void> {
  await write(await campaignsKey(), { list: prune(list) });
}

/** Enregistre une campagne sans toucher aux autres (relit la liste juste avant d'écrire). */
export async function saveCampaign(campaign: Campaign): Promise<void> {
  const list = await getCampaigns();
  const at = list.findIndex((c) => c.id === campaign.id);
  if (at >= 0) list[at] = campaign;
  else list.unshift(campaign);
  await saveCampaigns(list);
}

/* ───────────────────────── Désinscriptions ───────────────────────── */

export interface Unsubscribed {
  email: string;
  at: string;
}

export async function getUnsubscribed(): Promise<Unsubscribed[]> {
  const value = await read<{ list?: Unsubscribed[] }>("campagnes_desinscrits", {});
  return Array.isArray(value?.list) ? value.list.filter((u) => u && typeof u.email === "string") : [];
}

/** Ajoute (ou retire) une adresse de la liste des désinscrits. Renvoie false si rien n'a changé. */
export async function setUnsubscribed(email: string, unsubscribed: boolean): Promise<boolean> {
  const key = emailKey(email);
  if (!key) return false;
  const list = await getUnsubscribed();
  const known = list.some((u) => u.email === key);
  if (known === unsubscribed) return false;
  await write("campagnes_desinscrits", { list: unsubscribed ? [...list, { email: key, at: new Date().toISOString() }] : list.filter((u) => u.email !== key) });
  return true;
}

/**
 * Jeton du lien de désinscription : l'adresse e-mail et une empreinte que seul le serveur sait calculer.
 * Personne ne peut donc désinscrire quelqu'un d'autre en devinant un lien.
 */
const secret = () => process.env.CAMPAIGN_SECRET || process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.CLERK_SECRET_KEY || "campagnes-local";
const mark = (email: string) => createHmac("sha256", secret()).update(`desinscription:${email}`).digest("hex").slice(0, 32);

export function unsubscribeToken(email: string): string {
  const key = emailKey(email);
  return `${Buffer.from(key, "utf8").toString("base64url")}.${mark(key)}`;
}

/** Adresse e-mail d'un jeton valable, sinon null. */
export function emailOfToken(token: string): string | null {
  const [encoded, given] = String(token ?? "").split(".");
  if (!encoded || !given || !/^[0-9a-f]{32}$/.test(given)) return null;
  let email = "";
  try {
    email = Buffer.from(encoded, "base64url").toString("utf8");
  } catch {
    return null;
  }
  if (!emailKey(email) || emailKey(email) !== email) return null;
  return timingSafeEqual(Buffer.from(given), Buffer.from(mark(email))) ? email : null;
}

/* ───────────────────────── Carte de la clientèle ───────────────────────── */

/** Position d'une adresse déjà cherchée : [latitude, longitude, 1 si c'est l'adresse exacte / 0 si c'est le centre de la ville], ou null si introuvable. */
export type Place = [number, number, 0 | 1] | null;

export async function getPlaces(): Promise<Record<string, Place>> {
  const value = await read<{ places?: Record<string, Place> }>("carte_clients", {});
  return value?.places && typeof value.places === "object" ? value.places : {};
}

export async function savePlaces(places: Record<string, Place>): Promise<void> {
  await write("carte_clients", { places });
}
