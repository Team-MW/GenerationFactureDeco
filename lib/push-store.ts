/**
 * Téléphones abonnés aux rappels de pointage (notifications). Rangés dans la table des paramètres (Supabase), sous
 * « rappels_pointage » : { version, devices, sent }, ou dans data/rappels.json sans base (en mémoire sur un serveur sans disque).
 *
 *   - `devices` : un téléphone par entrée, avec le compte (sa clé, comme pour le pointage) qui l'a abonné ;
 *   - `sent`    : rappels déjà envoyés (« compte|jour » → instant), pour n'en envoyer qu'un par jour et par personne ;
 *   - `tests`   : notifications d'essai à envoyer (adresse du téléphone → instant prévu), une minute après l'activation.
 *
 * Toujours les vraies données, même en mode test : un téléphone est un vrai appareil, et les rappels portent sur le vrai planning.
 */
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, READ_ONLY, ensureDataDir } from "./settings";
import { StoreError, USES_SUPABASE, readValue, replaceValueIfVersion, writeValue } from "./supabase";

export interface PushDevice {
  /** Compte qui a abonné ce téléphone (même clé que pour le pointage). */
  who: string;
  name: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  /** Quand il a été abonné (instant ISO). */
  at: string;
}

export interface PushState {
  version: number;
  devices: PushDevice[];
  sent: Record<string, string>;
  tests: Record<string, string>;
}

const KEY = "rappels_pointage";
const FILE = path.join(DATA_DIR, "rappels.json");
const memory = globalThis as unknown as { __rappels?: PushState };

const text = (value: unknown, max = 2000) => (typeof value === "string" ? value.slice(0, max) : "");

/** Un abonnement envoyé par le téléphone : adresse https et deux clés, sinon rien. */
export function cleanDevice(value: unknown): Omit<PushDevice, "who" | "name" | "at"> | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const endpoint = text(raw.endpoint);
  const p256dh = text(raw.keys?.p256dh, 200);
  const auth = text(raw.keys?.auth, 100);
  if (!/^https:\/\/[^\s]+$/.test(endpoint) || !/^[A-Za-z0-9_-]+=*$/.test(p256dh) || !/^[A-Za-z0-9_-]+=*$/.test(auth)) return null;
  return { endpoint, keys: { p256dh, auth } };
}

function tidy(value: Partial<PushState> | null): PushState {
  const devices: PushDevice[] = [];
  for (const item of Array.isArray(value?.devices) ? value.devices : []) {
    const device = cleanDevice(item);
    if (device && typeof item.who === "string" && item.who) devices.push({ ...device, who: item.who, name: text(item.name, 200), at: text(item.at, 40) });
  }
  const sent: Record<string, string> = {};
  if (value?.sent && typeof value.sent === "object") for (const [key, at] of Object.entries(value.sent)) if (typeof at === "string") sent[key] = at;
  const tests: Record<string, string> = {};
  if (value?.tests && typeof value.tests === "object") for (const [endpoint, at] of Object.entries(value.tests)) if (typeof at === "string" && Number.isFinite(Date.parse(at))) tests[endpoint] = at;
  return { version: Number(value?.version) > 0 ? Number(value?.version) : 0, devices, sent, tests };
}

async function read(): Promise<PushState> {
  if (USES_SUPABASE) return tidy(await readValue<PushState>(KEY));
  if (READ_ONLY) return tidy(memory.__rappels ?? null);
  try {
    return tidy(JSON.parse(fs.readFileSync(FILE, "utf8")));
  } catch {
    return tidy(null);
  }
}

export const getPushState = read;

/**
 * Modifie la liste. `change` reçoit l'état à jour, le modifie et renvoie true s'il y a quelque chose à enregistrer.
 * Recommence si quelqu'un d'autre a écrit entre la lecture et l'écriture.
 */
export async function updatePushState(change: (state: PushState) => boolean): Promise<PushState> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const current = await read();
    const next: PushState = { ...current, devices: current.devices.map((d) => ({ ...d, keys: { ...d.keys } })), sent: { ...current.sent }, tests: { ...current.tests } };
    if (!change(next)) return current;
    next.version = current.version + 1;
    if (!USES_SUPABASE) {
      if (READ_ONLY) memory.__rappels = next;
      else {
        ensureDataDir();
        fs.writeFileSync(FILE, JSON.stringify(next));
      }
      return next;
    }
    if (current.version === 0) {
      // Première écriture : la ligne n'existe pas encore. On l'écrit, puis on vérifie que c'est bien la nôtre qui est restée.
      await writeValue(KEY, next);
      if ((await read()).version === next.version) return next;
    } else if (await replaceValueIfVersion(KEY, current.version, next)) return next;
    await new Promise((resolve) => setTimeout(resolve, 40 + Math.random() * 120));
  }
  throw new StoreError("Le réglage des rappels n'a pas pu être enregistré. Réessayez dans un instant.");
}
