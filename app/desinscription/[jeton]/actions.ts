"use server";

import { emailOfToken, setUnsubscribed } from "@/lib/campaigns/store";

/** Le client confirme qu'il ne veut plus recevoir les e-mails du magasin (ou change d'avis). */
export async function confirmUnsubscribe(token: string, unsubscribed: boolean): Promise<{ ok: boolean }> {
  const email = emailOfToken(token);
  if (!email) return { ok: false };
  try {
    await setUnsubscribed(email, unsubscribed);
    return { ok: true };
  } catch (error) {
    console.error("[desinscription]", error);
    return { ok: false };
  }
}
