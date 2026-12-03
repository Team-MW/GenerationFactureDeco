import { CLERK_ON } from "@/lib/clerk";

export const dynamic = "force-dynamic";

/**
 * Clé publique des comptes (la même que dans chaque page du logiciel, sans rien de secret), ou null si les comptes sont éteints.
 * L'écran « Chiffre d'affaires » s'en sert pour garder la session du compte en vie : sans cela elle expire au bout d'une
 * minute et les enregistrements sont refusés.
 */
export const GET = () => Response.json({ clerk: CLERK_ON ? process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY : null });
