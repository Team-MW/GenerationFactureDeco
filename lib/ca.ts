import fs from "node:fs";
import path from "node:path";
import { currentScope } from "./orders/store";
import { DATA_DIR, READ_ONLY, ensureDataDir } from "./settings";
import { StoreError, USES_SUPABASE, table } from "./supabase";

/**
 * Saisies de l'application « Chiffre d'affaires » (bouton de l'accueil, dossier chiffre-affaire-app/).
 * En base : table deco_ca (script DB/09_chiffre_affaires.sql). Sans base : data/ca.json.
 * Le mode test a ses propres saisies.
 */
export const CA_METHODS = ["CB", "ESPECE", "FLOA", "VIREMENT", "CA"] as const;
export type CaMethod = (typeof CA_METHODS)[number];

/** Une saisie, telle que l'application l'attend. */
export interface CaSale {
  id: string;
  date: string;
  clientName: string;
  description: string;
  amount: number;
  paymentMethod: CaMethod;
  orderNumber: string;
}

interface Row {
  id: string;
  date: string;
  amount: number | string;
  payment_method: CaMethod;
  client_name: string;
  description: string;
  order_number: string;
}

const fromRow = (r: Row): CaSale => ({ id: r.id, date: r.date, clientName: r.client_name, description: r.description, amount: Number(r.amount), paymentMethod: r.payment_method, orderNumber: r.order_number });
const text = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);

/** Vérifie une saisie venue du navigateur. */
export function cleanSale(input: unknown): Omit<CaSale, "id"> {
  const raw = (input ?? {}) as Record<string, unknown>;
  const date = text(raw.date, 10);
  const amount = Math.round(Number(raw.amount) * 100) / 100;
  const paymentMethod = raw.paymentMethod as CaMethod;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(`${date}T12:00:00Z`).getTime())) throw new StoreError("Date invalide.");
  // On peut rattraper un jour passé (oubli de la veille), jamais saisir un jour qui n'est pas encore arrivé.
  if (date > new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date())) throw new StoreError("La date ne peut pas être dans le futur.");
  if (!Number.isFinite(amount) || amount < 0 || amount > 99_999_999) throw new StoreError("Montant invalide.");
  if (!CA_METHODS.includes(paymentMethod)) throw new StoreError("Mode de paiement inconnu.");
  return { date, amount, paymentMethod, clientName: text(raw.clientName, 120) || "Client", description: text(raw.description, 300) || (paymentMethod === "CA" ? "Chiffre d'Affaires" : "Vente"), orderNumber: text(raw.orderNumber, 40) };
}

/* ───────────────────────── Sans base : fichier local ───────────────────────── */
const memory = globalThis as unknown as { __ca?: Record<string, CaSale[]> };
const file = (scope: string) => path.join(DATA_DIR, scope === "test" ? "ca_test.json" : "ca.json");
function readLocal(scope: string): CaSale[] {
  if (READ_ONLY) return memory.__ca?.[scope] ?? [];
  try {
    return JSON.parse(fs.readFileSync(file(scope), "utf8"));
  } catch {
    return [];
  }
}
function writeLocal(scope: string, sales: CaSale[]) {
  if (READ_ONLY) return void ((memory.__ca ??= {})[scope] = sales);
  ensureDataDir();
  fs.writeFileSync(file(scope), JSON.stringify(sales, null, 2));
}

/** Toutes les saisies, de la plus récente à la plus ancienne. */
export async function listSales(): Promise<CaSale[]> {
  const scope = await currentScope();
  if (!USES_SUPABASE) return readLocal(scope).sort((a, b) => b.date.localeCompare(a.date));
  // Supabase renvoie au plus 1 000 lignes par appel : on lit page par page.
  const rows: Row[] = [];
  for (let page = 0; page < 50; page++) {
    const part = await table<Row[]>(`deco_ca?select=*&scope=eq.${scope}&order=date.desc,created_at.desc,id.desc&limit=1000&offset=${page * 1000}`, { method: "GET" });
    rows.push(...part);
    if (part.length < 1000) break;
  }
  return rows.map(fromRow);
}

export async function addSale(input: unknown): Promise<CaSale> {
  const scope = await currentScope();
  const sale = cleanSale(input);
  if (!USES_SUPABASE) {
    const created = { id: crypto.randomUUID(), ...sale };
    writeLocal(scope, [created, ...readLocal(scope)]);
    return created;
  }
  const rows = await table<Row[]>("deco_ca", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify([{ scope, date: sale.date, amount: sale.amount, payment_method: sale.paymentMethod, client_name: sale.clientName, description: sale.description, order_number: sale.orderNumber }]),
  });
  return fromRow(rows[0]);
}

/** Supprime une saisie, ou toutes (id = null). Seules celles du mode en cours sont touchées. */
export async function removeSales(id: string | null): Promise<void> {
  const scope = await currentScope();
  if (id !== null && !/^[0-9a-f-]{36}$/i.test(id)) throw new StoreError("Saisie introuvable.");
  if (!USES_SUPABASE) return writeLocal(scope, id === null ? [] : readLocal(scope).filter((sale) => sale.id !== id));
  await table<null>(`deco_ca?scope=eq.${scope}${id === null ? "" : `&id=eq.${id}`}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
}
