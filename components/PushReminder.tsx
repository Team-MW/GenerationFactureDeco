"use client";

import { Bell, BellOff, BellRing, Loader2, Share, Smartphone } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { reminderStatus, subscribeReminders, testReminder, unsubscribeReminders } from "@/app/pointage/rappels";
import { toast } from "@/lib/client";
import { Card, buttonPrimary, buttonSecondary } from "./ui";

/**
 * « Rappel de pointage » : chacun active, sur son téléphone, une vraie notification qui lui rappelle de pointer son
 * départ à l'heure de fin prévue au planning (envoyée par app/api/rappels). Sur iPhone, Apple n'autorise les
 * notifications qu'une fois le logiciel ajouté à l'écran d'accueil : on explique comment faire.
 */

type Status = "chargement" | "installer" | "impossible" | "refuse" | "inactif" | "actif";

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const standalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** Clé publique (base64 « url ») → octets, comme le demande le téléphone pour s'abonner. */
function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function registration() {
  await navigator.serviceWorker.register("/sw.js");
  return navigator.serviceWorker.ready;
}

export default function PushReminder({ publicKey }: { publicKey: string }) {
  const [status, setStatus] = useState<Status>("chargement");
  const [endpoint, setEndpoint] = useState("");
  const [pending, start] = useTransition();
  // Heure prévue de la notification d'essai qui suit l'activation (0 : aucune en attente).
  const [testAt, setTestAt] = useState(0);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!testAt) return;
    const timer = window.setInterval(() => (Date.now() > testAt + 30_000 ? setTestAt(0) : setTick((t) => t + 1)), 1000);
    return () => window.clearInterval(timer);
  }, [testAt]);
  const waiting = testAt ? Math.max(0, Math.ceil((testAt - Date.now()) / 1000)) : -1;

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!supported()) return setStatus(isIos() && !standalone() ? "installer" : "impossible");
      if (Notification.permission === "denied") return setStatus("refuse");
      try {
        const existing = await (await registration()).pushManager.getSubscription();
        if (!existing) return alive && setStatus("inactif");
        const mine = await reminderStatus(existing.endpoint);
        if (!alive) return;
        setEndpoint(existing.endpoint);
        setStatus(mine.ok && mine.data ? "actif" : "inactif");
      } catch {
        if (alive) setStatus("inactif");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const activate = () =>
    start(async () => {
      // Demandé pendant l'appui sur le bouton : l'iPhone refuse la question en dehors d'un geste.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus(permission === "denied" ? "refuse" : "inactif");
        return void toast("Les notifications n'ont pas été autorisées.", "error");
      }
      try {
        const reg = await registration();
        const subscription = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
        const result = await subscribeReminders(subscription.toJSON());
        if (!result.ok) return void toast(result.error, "error");
        setEndpoint(subscription.endpoint);
        setStatus("actif");
        setTestAt(Date.now() + 60_000);
        // La notification d'essai part une minute plus tard (app/api/rappels) : le temps de fermer l'application.
        toast("Rappels activés. Une notification d'essai arrive dans 1 minute : vous pouvez fermer l'application.");
      } catch {
        toast("Ce téléphone n'a pas pu être abonné. Réessayez.", "error");
      }
    });

  const test = () =>
    start(async () => {
      const result = await testReminder(endpoint);
      if (!result.ok) return void toast(result.error, "error");
      toast("Notification d'essai envoyée");
    });

  const deactivate = () =>
    start(async () => {
      const result = await unsubscribeReminders(endpoint);
      if (!result.ok) return void toast(result.error, "error");
      try {
        await (await (await registration()).pushManager.getSubscription())?.unsubscribe();
      } catch {
        // Le téléphone est déjà retiré de la liste : il ne recevra plus rien.
      }
      setEndpoint("");
      setStatus("inactif");
      toast("Rappels désactivés sur ce téléphone");
    });

  if (status === "chargement") return null;

  const icon = status === "actif" ? <BellRing size={20} /> : status === "refuse" ? <BellOff size={20} /> : <Bell size={20} />;
  return (
    <Card className="mx-auto w-full max-w-xl px-4 py-4 sm:px-6">
      <div data-rappels={status} className="flex items-start gap-3">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${status === "actif" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{icon}</span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">{status === "actif" ? "Rappel de départ activé" : "Rappel pour pointer votre départ"}</p>
          <p className="mt-0.5 text-sm text-slate-600">
            {status === "actif"
              ? "Ce téléphone recevra une notification à l'heure de fin prévue sur votre planning, si votre départ n'est pas encore pointé."
              : "Recevez une notification sur ce téléphone à l'heure de fin prévue sur votre planning, pour ne pas oublier de pointer."}
          </p>

          {status === "inactif" ? (
            <button type="button" data-activer-rappels disabled={pending} onClick={activate} className={`${buttonPrimary} mt-3 max-sm:w-full max-sm:justify-center`}>
              {pending ? <Loader2 size={16} className="animate-spin" /> : <Bell size={16} />} Activer les rappels
            </button>
          ) : null}

          {status === "actif" && waiting >= 0 ? (
            <p data-essai-attendu className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-900">
              {waiting > 0 ? `Notification d'essai dans ${waiting} s. Vous pouvez fermer l'application ou verrouiller le téléphone.` : "La notification d'essai arrive."}
            </p>
          ) : null}

          {status === "actif" ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" data-essai-rappel disabled={pending} onClick={test} className={buttonSecondary}>
                {pending ? <Loader2 size={16} className="animate-spin" /> : <BellRing size={16} />} Envoyer un essai
              </button>
              <button type="button" data-desactiver-rappels disabled={pending} onClick={deactivate} className={buttonSecondary}>
                <BellOff size={16} /> Désactiver
              </button>
            </div>
          ) : null}

          {status === "installer" ? (
            <div data-installer-iphone className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-700">
              <p className="font-medium text-slate-900">Sur iPhone, ajoutez d&apos;abord le logiciel à l&apos;écran d&apos;accueil :</p>
              <ol className="mt-1.5 list-inside list-decimal space-y-1">
                <li>
                  Touchez le bouton Partager <Share size={14} className="inline align-[-2px]" /> en bas de Safari.
                </li>
                <li>Choisissez « Sur l&apos;écran d&apos;accueil », puis « Ajouter ».</li>
                <li>Ouvrez DECOSHOP depuis la nouvelle icône, connectez-vous, et revenez ici.</li>
              </ol>
            </div>
          ) : null}

          {status === "refuse" ? (
            <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
              Les notifications sont bloquées pour DECOSHOP. Sur iPhone : Réglages › Notifications › DECOSHOP › Autoriser les notifications. Revenez ensuite sur cette page.
            </p>
          ) : null}

          {status === "impossible" ? (
            <p className="mt-3 flex items-start gap-2 text-sm text-slate-500">
              <Smartphone size={16} className="mt-0.5 shrink-0" /> Ce navigateur ne reçoit pas de notifications. Ouvrez le logiciel sur votre téléphone (Safari sur iPhone, Chrome sur Android).
            </p>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
