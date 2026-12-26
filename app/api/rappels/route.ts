import { timingSafeEqual } from "node:crypto";
import { makeResolver } from "@/lib/planning/logic";
import { teamAccounts } from "@/lib/planning/mine";
import { planningState } from "@/lib/planning/store";
import { monthOf, parisClock, parisDay } from "@/lib/pointage";
import { dueReminders, oldSent, reminderText } from "@/lib/pointage-rappels";
import { getPointageLinks, getPunches } from "@/lib/pointage-store";
import { PUSH_ON, sendPush } from "@/lib/push";
import { getPushState, updatePushState } from "@/lib/push-store";

export const dynamic = "force-dynamic";

/**
 * Tâche de fond lancée par Vercel toutes les 5 minutes (vercel.json, « crons ») : envoie le rappel « pensez à pointer
 * votre départ » aux personnes dont la journée prévue au planning vient de se terminer. Qui le reçoit : voir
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
  if (push.devices.length === 0) {
    if (forget.length) await updatePushState((state) => (forget.forEach((key) => delete state.sent[key]), true));
    return Response.json({ sent: 0 });
  }

  const [state, links, accounts, punches] = await Promise.all([planningState(today, today), getPointageLinks(), teamAccounts(), getPunches([monthOf(today)])]);
  const resolve = makeResolver(state);
  const subscribed = push.devices.map((d) => ({ who: d.who, name: d.name }));
  const due = dueReminders({ today, nowMinutes, subscribed, accounts, employees: state.employees, links: links.links, planOf: (id) => resolve(id, today), punches, sent: push.sent });

  const gone = new Set<string>();
  const delivered: string[] = [];
  for (const item of due) {
    const answers = await Promise.all(push.devices.filter((d) => d.who === item.who).map(async (device) => {
      const answer = await sendPush(device, reminderText(item));
      if (answer === "gone") gone.add(device.endpoint);
      return answer;
    }));
    if (answers.includes("ok")) delivered.push(item.key);
  }

  if (delivered.length || gone.size || forget.length) {
    const at = new Date(now).toISOString();
    await updatePushState((next) => {
      for (const key of delivered) next.sent[key] = at;
      for (const key of forget) delete next.sent[key];
      next.devices = next.devices.filter((d) => !gone.has(d.endpoint));
      return true;
    });
  }
  return Response.json({ sent: delivered.length, due: due.length, removed: gone.size });
}
