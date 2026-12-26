/**
 * Envoi des notifications sur les téléphones (Web Push). Les deux clés VAPID viennent de l'environnement :
 *   NEXT_PUBLIC_VAPID_PUBLIC_KEY (lue aussi par le téléphone pour s'abonner) et VAPID_PRIVATE_KEY (secrète).
 * Sans elles, rien ne part et les rappels sont présentés comme indisponibles.
 */
import webpush from "web-push";
import type { PushDevice } from "./push-store";

export const PUSH_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
const PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY ?? "";
export const PUSH_ON = Boolean(PUSH_PUBLIC_KEY && PRIVATE_KEY);

let ready = false;
function setup() {
  if (ready || !PUSH_ON) return;
  // Contact demandé par les services de notification (Apple, Google) : l'adresse du site, jamais un e-mail personnel.
  const site = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || (site ? `https://${site}` : "https://localhost"), PUSH_PUBLIC_KEY, PRIVATE_KEY);
  ready = true;
}

export interface PushMessage {
  title: string;
  body: string;
  url: string;
}

/**
 * Envoie un message à un téléphone. « gone » : le téléphone s'est désabonné (application retirée, autorisation
 * enlevée) ; il faut l'oublier.
 */
export async function sendPush(device: PushDevice, message: PushMessage): Promise<"ok" | "gone" | "error"> {
  if (!PUSH_ON) return "error";
  setup();
  try {
    await webpush.sendNotification({ endpoint: device.endpoint, keys: device.keys }, JSON.stringify(message), { TTL: 1800, urgency: "high" });
    return "ok";
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return "gone";
    console.error("[rappels] notification non envoyée", status ?? error);
    return "error";
  }
}
