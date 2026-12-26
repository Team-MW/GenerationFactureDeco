"use server";

import { cookies } from "next/headers";
import { ACCESS_COOKIE, accessPassword, accessToken } from "@/lib/access";
import { accountKey } from "@/lib/actor";
import { CLERK_ON } from "@/lib/clerk";
import { currentActor } from "@/lib/journal";
import type { Result } from "@/lib/orders/types";
import { TEST_TEXT } from "@/lib/pointage-rappels";
import { PUSH_ON, sendPush } from "@/lib/push";
import { cleanDevice, getPushState, updatePushState } from "@/lib/push-store";
import { StoreError } from "@/lib/supabase";

/**
 * Rappels de pointage : chacun abonne son propre téléphone (ou le désabonne), et peut s'envoyer une notification
 * d'essai. Le rappel lui-même part tout seul (app/api/rappels/route.ts) à l'heure de fin prévue au planning.
 */

class UserError extends Error {}

/** Téléphones gardés par compte : au-delà, les plus anciens sont oubliés. */
const MAX_DEVICES = 4;
/** Délai de la notification d'essai envoyée après l'activation. */
const TEST_DELAY_MS = 60_000;

async function run<T>(work: (who: string, name: string) => Promise<T>): Promise<Result<T>> {
  try {
    const password = accessPassword();
    if (password && (await cookies()).get(ACCESS_COOKIE)?.value !== (await accessToken(password))) {
      return { ok: false, error: "Session expirée : reconnectez-vous." };
    }
    if (!PUSH_ON) throw new UserError("Les rappels ne sont pas encore activés sur le logiciel.");
    const actor = await currentActor();
    const who = accountKey(actor);
    if (!who || (CLERK_ON && !actor.email)) throw new UserError("Votre compte n'a pas pu être reconnu. Réessayez dans un instant.");
    return { ok: true, data: await work(who, actor.name) };
  } catch (error) {
    if (error instanceof UserError || error instanceof StoreError) return { ok: false, error: error.message };
    console.error("[rappels]", error);
    return { ok: false, error: "Une erreur est survenue. Réessayez." };
  }
}

/** Abonne ce téléphone aux rappels du compte connecté. */
export async function subscribeReminders(subscription: unknown) {
  return run(async (who, name) => {
    const device = cleanDevice(subscription);
    if (!device) throw new UserError("Ce téléphone n'a pas pu être abonné. Réessayez.");
    await updatePushState((state) => {
      // Un téléphone n'appartient qu'à un compte : celui qui vient de s'y abonner.
      const others = state.devices.filter((d) => d.endpoint !== device.endpoint);
      const mine = others.filter((d) => d.who === who).sort((a, b) => a.at.localeCompare(b.at));
      const dropped = new Set(mine.slice(0, Math.max(0, mine.length - (MAX_DEVICES - 1))).map((d) => d.endpoint));
      state.devices = [...others.filter((d) => !dropped.has(d.endpoint)), { ...device, who, name, at: new Date().toISOString() }];
      for (const endpoint of dropped) delete state.tests[endpoint];
      // Notification d'essai une minute plus tard (envoyée par app/api/rappels) : le temps de fermer l'application
      // et de voir arriver la notification comme un vrai rappel.
      state.tests[device.endpoint] = new Date(Date.now() + TEST_DELAY_MS).toISOString();
      return true;
    });
    return true;
  });
}

/** Désabonne ce téléphone. */
export async function unsubscribeReminders(endpoint: string) {
  return run(async (who) => {
    await updatePushState((state) => {
      const before = state.devices.length;
      state.devices = state.devices.filter((d) => !(d.endpoint === endpoint && d.who === who));
      if (state.devices.length === before) return false;
      delete state.tests[endpoint];
      return true;
    });
    return true;
  });
}

/** Ce téléphone est-il bien abonné pour ce compte ? (Il a pu l'être par un autre compte.) */
export async function reminderStatus(endpoint: string) {
  return run(async (who) => {
    return (await getPushState()).devices.some((d) => d.endpoint === endpoint && d.who === who);
  });
}

/** Envoie une notification d'essai sur ce téléphone. */
export async function testReminder(endpoint: string) {
  return run(async (who) => {
    const device = (await getPushState()).devices.find((d) => d.endpoint === endpoint && d.who === who);
    if (!device) throw new UserError("Ce téléphone n'est pas abonné. Activez d'abord les rappels.");
    const answer = await sendPush(device, TEST_TEXT);
    if (answer === "gone") {
      await updatePushState((state) => {
        state.devices = state.devices.filter((d) => d.endpoint !== endpoint);
        return true;
      });
      throw new UserError("Ce téléphone n'accepte plus les notifications. Réactivez les rappels.");
    }
    if (answer === "error") throw new UserError("La notification n'a pas pu partir. Réessayez dans un instant.");
    return true;
  });
}
