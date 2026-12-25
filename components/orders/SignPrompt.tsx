"use client";

import { PenLine } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/**
 * Rappel affiché juste après la création d'un bon : « Faites signer le bon au client ». Le bouton principal ouvre
 * l'écran de signature du bon. Le rappel ne revient pas si on recharge la page (l'adresse est nettoyée dès l'affichage).
 */
export default function SignPrompt({ number, customer, href }: { number: string; customer: string; href: string }) {
  const [open, setOpen] = useState(true);
  const sign = useRef<HTMLAnchorElement>(null);
  const close = () => setOpen(false);

  // L'adresse perd tout de suite son « ?nouveau=1 » (sans recharger) : recharger la page ne rouvre pas le rappel.
  useEffect(() => {
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  useEffect(() => {
    if (!open) return;
    sign.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[2500] flex items-end justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:items-center sm:p-6">
      <div data-rappel-signature role="dialog" aria-modal="true" aria-labelledby="rappel-signature-titre" className="toast-in w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex gap-4 p-5 sm:p-6">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-amber-100 text-amber-700">
            <PenLine size={22} strokeWidth={1.8} />
          </span>
          <div className="min-w-0 pt-0.5">
            <h2 id="rappel-signature-titre" className="text-base font-semibold text-slate-900">
              Faites signer le bon au client
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              Le bon {number}
              {customer ? ` de ${customer}` : ""} est créé, mais il n&apos;est pas encore signé. Donnez l&apos;écran au client pour qu&apos;il signe maintenant.
            </p>
          </div>
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50 px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
          <button type="button" data-signer-plus-tard onClick={close} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Plus tard
          </button>
          <a ref={sign} data-signer-maintenant href={href} target="_blank" rel="noreferrer" onClick={close} className="inline-flex items-center justify-center gap-2 rounded-lg bg-black px-4 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800">
            <PenLine size={16} /> Faire signer maintenant
          </a>
        </div>
      </div>
    </div>
  );
}
