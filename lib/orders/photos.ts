/**
 * Photos des produits. Chaque photo est une petite image JPEG (réduite dans le navigateur avant l'envoi),
 * rangée à part des produits pour ne pas alourdir le chargement du stock :
 *
 *   « gestion_photos »   → la liste : identifiant du produit → date de la photo (sert aussi à rafraîchir l'image)
 *   « photo_<produit> »  → l'image elle-même
 *
 * Dans la table des paramètres (Supabase), ou dans data/photos.json en local.
 */
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR, READ_ONLY, ensureDataDir } from "../settings";
import { USES_SUPABASE, readValue, writeValue } from "../supabase";

/** Identifiant du produit → date d'enregistrement de sa photo (millisecondes). */
export type PhotoIndex = Record<string, number>;

const INDEX_KEY = "gestion_photos";
const PREFIX = "data:image/jpeg;base64,";
/** Taille maximale du texte de l'image (environ 300 Ko d'image) : une photo réduite en fait 30 à 80. */
const MAX_LENGTH = 400_000;

const FILE = path.join(DATA_DIR, "photos.json");
const memory = globalThis as unknown as { __photos?: Record<string, unknown> };

const validId = (id: string) => /^[A-Za-z0-9_-]{1,64}$/.test(id);

function localAll(): Record<string, unknown> {
  if (READ_ONLY) return (memory.__photos ??= {});
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return {};
  }
}

async function read<T>(key: string): Promise<T | null> {
  if (USES_SUPABASE) return readValue<T>(key);
  return (localAll()[key] as T | undefined) ?? null;
}

async function write(key: string, value: unknown): Promise<void> {
  if (USES_SUPABASE) return writeValue(key, value);
  const all = localAll();
  all[key] = value;
  if (!READ_ONLY) {
    ensureDataDir();
    fs.writeFileSync(FILE, JSON.stringify(all));
  }
}

/** Les produits qui ont une photo. */
export async function getPhotoIndex(): Promise<PhotoIndex> {
  const raw = await read<PhotoIndex>(INDEX_KEY);
  const index: PhotoIndex = {};
  for (const [id, at] of Object.entries(raw ?? {})) if (validId(id) && Number(at) > 0) index[id] = Number(at);
  return index;
}

/** L'image d'un produit, prête à être envoyée au navigateur. null s'il n'en a pas. */
export async function getPhoto(id: string): Promise<Buffer | null> {
  if (!validId(id)) return null;
  const stored = await read<{ data?: string }>(`photo_${id}`);
  const data = stored?.data;
  return typeof data === "string" && data.startsWith(PREFIX) ? Buffer.from(data.slice(PREFIX.length), "base64") : null;
}

/** Enregistre (ou remplace) la photo d'un produit. `dataUrl` : image JPEG encodée par le navigateur. */
export async function savePhoto(id: string, dataUrl: string): Promise<number> {
  if (!validId(id)) throw new Error("Produit introuvable.");
  if (typeof dataUrl !== "string" || !dataUrl.startsWith(PREFIX) || dataUrl.length > MAX_LENGTH || !/^[A-Za-z0-9+/=]+$/.test(dataUrl.slice(PREFIX.length))) throw new Error("Photo illisible.");
  const at = Date.now();
  await write(`photo_${id}`, { data: dataUrl, at });
  await write(INDEX_KEY, { ...(await getPhotoIndex()), [id]: at });
  return at;
}

/** Retire la photo d'un produit. */
export async function removePhoto(id: string): Promise<void> {
  if (!validId(id)) return;
  const index = await getPhotoIndex();
  delete index[id];
  await write(INDEX_KEY, index);
  await write(`photo_${id}`, { data: "", at: 0 });
}
