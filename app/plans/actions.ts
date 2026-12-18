"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { ACCESS_COOKIE, accessPassword, accessToken } from "@/lib/access";
import type { Result } from "@/lib/orders/types";
import { savePlans, type Plan } from "@/lib/plans";
import { StoreError } from "@/lib/supabase";

/** Enregistre tous les plans du magasin (ils sont nettoyés et bornés côté serveur). */
export async function storePlans(plans: Plan[]): Promise<Result<Plan[]>> {
  try {
    // Deuxième verrou, en plus du contrôle à l'entrée du site : aucune action sans le code d'accès.
    const password = accessPassword();
    if (password && (await cookies()).get(ACCESS_COOKIE)?.value !== (await accessToken(password))) {
      return { ok: false, error: "Session expirée : reconnectez-vous." };
    }
    if (!Array.isArray(plans) || plans.length === 0) return { ok: false, error: "Gardez au moins un plan." };
    const data = await savePlans(plans);
    revalidatePath("/plans");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof StoreError) return { ok: false, error: error.message };
    console.error("[plans]", error);
    return { ok: false, error: "Une erreur est survenue. Réessayez." };
  }
}
