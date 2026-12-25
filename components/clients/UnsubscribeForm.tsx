"use client";

import { CheckCircle2, Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { confirmUnsubscribe } from "@/app/desinscription/[jeton]/actions";

/** Bouton de désinscription de la page publique : un appui, une confirmation, et la possibilité de changer d'avis. */
export default function UnsubscribeForm({ token, email, company, already }: { token: string; email: string; company: string; already: boolean }) {
  const [done, setDone] = useState(already);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const change = (unsubscribed: boolean) =>
    start(async () => {
      const result = await confirmUnsubscribe(token, unsubscribed);
      setFailed(!result.ok);
      if (result.ok) setDone(unsubscribed);
    });
  const button = "inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-60";
  return done ? (
    <div data-desinscrit>
      <div className="flex items-start gap-3 rounded-xl bg-emerald-50 px-4 py-3 text-emerald-900">
        <CheckCircle2 size={22} className="mt-0.5 shrink-0" />
        <div>
          <h1 className="text-base font-semibold">Vous êtes désinscrit</h1>
          <p className="text-sm">
            {email} ne recevra plus les offres de {company}. Les e-mails liés à vos commandes (bon de commande, livraison) continuent d&apos;arriver.
          </p>
        </div>
      </div>
      <button type="button" disabled={pending} onClick={() => change(false)} className={`${button} mt-4 border border-slate-300 bg-white text-slate-700`}>
        {pending ? <Loader2 size={16} className="animate-spin" /> : null} C&apos;était une erreur : me réinscrire
      </button>
      {failed ? <p className="mt-3 text-sm text-rose-700">Une erreur est survenue. Réessayez dans un instant.</p> : null}
    </div>
  ) : (
    <div>
      <h1 className="text-xl font-semibold text-slate-900">Ne plus recevoir nos e-mails ?</h1>
      <p className="mt-2 text-sm text-slate-600">
        L&apos;adresse <span className="font-medium text-slate-900">{email}</span> ne recevra plus les offres et nouveautés de {company}.
      </p>
      <button type="button" data-confirmer-desinscription disabled={pending} onClick={() => change(true)} className={`${button} mt-5 bg-slate-900 text-white`}>
        {pending ? <Loader2 size={16} className="animate-spin" /> : null} Me désinscrire
      </button>
      {failed ? <p className="mt-3 text-sm text-rose-700">Une erreur est survenue. Réessayez dans un instant.</p> : null}
    </div>
  );
}
