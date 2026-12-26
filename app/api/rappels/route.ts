import { timingSafeEqual } from "node:crypto";
import { makeResolver } from "@/lib/planning/logic";
import { teamAccounts } from "@/lib/planning/mine";
import { planningState } from "@/lib/planning/store";
import { monthOf, parisClock, parisDay } from "@/lib/pointage";
import { TEST_TEXT, dueReminders, oldSent, reminderText, testsDue } from "@/lib/pointage-rappels";
import { getPointageLinks, getPunches } from "@/lib/pointage-store";
import { PUSH_ON, sendPush } from "@/lib/push";
import { getPushState, updatePushState, type PushState } from "@/lib/push-store";

export const dynamic = "force-dynamic";

/**
 * Tâche de fond lancée par Vercel chaque minute (vercel.json, « crons ») : envoie le rappel « pensez à pointer
 * votre départ » aux personnes dont la journée prévue au planning vient de se terminer, et la notification d'essai
 * demandée une minute plus tôt par une personne qui vient d'activer ses rappels. Qui le reçoit : voir
 * lib/pointage-rappels.ts. Ouverte sans compte (proxy.ts), mais protégée par le secret CRON_SECRET que Vercel envoie.
 * Toujours les vraies données : la tâche n'a pas le témoin du mode test.
 */
function allowed(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function GET(request: Request) {
  if (!allowed(request)) return Response.json({ error: "Accès refusé." }, { status: 401 });
  if (!PUSH_ON) return Response.json({ sent: 0, reason: "rappels non configurés" });

  const now = Date.now();
  const today = parisDay(now);
  const [h, m] = parisClock(now).split(":").map(Number);
  const nowMinutes = h * 60 + m;

  const push = await getPushState();
  const forget = oldSent(push.sent, today);
  const gone = new Set<string>();

  // 1. Notifications d'essai demandées une minute plus tôt, à l'activation des rappels.
  const tests = testsDue(push.tests, now);
  const tested: string[] = [];
  await Promise.all(tests.send.map(async (endpoint) => {
    const device = push.devices.find((d) => d.endpoint === endpoint);
    if (device) {
      const answer = await sendPush(device, TEST_TEXT);
      if (answer === "gone") gone.add(endpoint);
    }
    // Envoyée, ratée ou téléphone retiré entre-temps : l'essai n'est tenté qu'une fois.
    tested.push(endpoint);
  }));

  // 2. Rappels de départ, à l'heure de fin prévue au planning.
  const due = push.devices.length ? await remindersNow(push, today, nowMinutes) : [];
  const delivered: string[] = [];
  for (const item of due) {
    const answers = await Promise.all(push.devices.filter((d) => d.who === item.who && !gone.has(d.endpoint)).map(async (device) => {
      const answer = await sendPush(device, reminderText(item));
      if (answer === "gone") gone.add(device.endpoint);
      return answer;
    }));
    if (answers.includes("ok")) delivered.push(item.key);
  }

  if (delivered.length || gone.size || forget.length || tested.length || tests.drop.length) {
    const at = new Date(now).toISOString();
    await updatePushState((next) => {
      for (const key of delivered) next.sent[key] = at;
      for (const key of forget) delete next.sent[key];
      // Un essai redemandé entre-temps (nouvelle activation) garde sa nouvelle heure.
      for (const endpoint of [...tested, ...tests.drop]) if (next.tests[endpoint] === push.tests[endpoint]) delete next.tests[endpoint];
      next.devices = next.devices.filter((d) => !gone.has(d.endpoint));
      for (const endpoint of gone) delete next.tests[endpoint];
      return true;
    });
  }
  return Response.json({ sent: delivered.length, due: due.length, tests: tests.send.length, removed: gone.size });
}

/** Les rappels de départ dus maintenant (voir lib/pointage-rappels.ts). */
async function remindersNow(push: PushState, today: string, nowMinutes: number) {
  const [state, links, accounts, punches] = await Promise.all([planningState(today, today), getPointageLinks(), teamAccounts(), getPunches([monthOf(today)])]);
  const resolve = makeResolver(state);
  const subscribed = push.devices.map((d) => ({ who: d.who, name: d.name }));
  return dueReminders({ today, nowMinutes, subscribed, accounts, employees: state.employees, links: links.links, planOf: (id) => resolve(id, today), punches, sent: push.sent });
}
