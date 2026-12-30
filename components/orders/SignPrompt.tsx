"use client";

import { CheckCircle2, Loader2, PenLine, Printer } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { usePrintPdf } from "./PrintButton";

/**
 * Fenêtre affichée juste après la création d'un bon : faire signer le client, puis imprimer le bon.
 *   1. « Faire signer maintenant » ouvre l'écran de signature (nouvel onglet) ; « Imprimer le bon » imprime tout de suite.
 *   2. Après « Faire signer », la fenêtre reste ouverte : une fois le client passé, « Imprimer le bon signé » imprime le
 *      bon avec sa signature (il est relu au moment de l'impression).
 * La fenêtre ne revient pas si on recharge la page (l'adresse est nettoyée dès l'affichage).
 */
export default function SignPrompt({ number, customer, href, bon }: { number: string; customer: string; href: string; bon: string }) {
  const [open, setOpen] = useState(true);
  const [signing, setSigning] = useState(false);
  const { pending, print } = usePrintPdf();
  const main = useRef<HTMLAnchorElement & HTMLButtonElement>(null);
  const close = () => setOpen(false);

  // L'adresse perd tout de suite son « ?nouveau=1 » (sans recharger) : recharger la page ne rouvre pas la fenêtre.
  useEffect(() => {
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  useEffect(() => {
    if (!open) return;
    main.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
    };
  }, [open, signing]);

  if (!open) return null;
  // La fenêtre reste ouverte pendant l'impression (la fermer arrêterait l'impression en cours) : « Fermer » ensuite.
  const printButton = (text: string, primary: boolean) => (
    <button
      ref={primary ? main : undefined}
      type="button"
      data-imprimer-bon-nouveau={signing ? "signe" : "direct"}
      disabled={pending}
      onClick={() => void print(bon)}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm disabled:cursor-wait disabled:opacity-60 ${primary ? "bg-black font-semibold text-white hover:bg-neutral-800" : "border border-slate-300 bg-white font-medium text-slate-700 hover:bg-slate-50"}`}
    >
      {pending ? <Loader2 size={16} className="shrink-0 animate-spin" /> : <Printer size={16} className="shrink-0" />} {text}
    </button>
  );

  return (
    <div className="fixed inset-0 z-[2500] flex items-end justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:items-center sm:p-6">
      <div data-rappel-signature={signing ? "apres" : "avant"} role="dialog" aria-modal="true" aria-labelledby="rappel-signature-titre" className="toast-in w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex gap-4 p-5 sm:p-6">
          <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${signing ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
            {signing ? <CheckCircle2 size={22} strokeWidth={1.8} /> : <PenLine size={22} strokeWidth={1.8} />}
          </span>
          <div className="min-w-0 pt-0.5">
            <h2 id="rappel-signature-titre" className="text-base font-semibold text-slate-900">
              {signing ? "Le client a signé ? Imprimez le bon" : "Faites signer le bon au client"}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
              {signing ? (
                <>Quand {customer || "le client"} a fini de signer, imprimez le bon : sa signature y sera.</>
              ) : (
                <>
                  Le bon {number}
                  {customer ? ` de ${customer}` : ""} est créé, mais il n&apos;est pas encore signé. Donnez l&apos;écran au client pour qu&apos;il signe, puis imprimez le bon.
                </>
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50 px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
          <button type="button" data-signer-plus-tard onClick={close} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
            {signing ? "Fermer" : "Plus tard"}
          </button>
          {signing ? (
            printButton("Imprimer le bon signé", true)
          ) : (
            <>
              {printButton("Imprimer le bon", false)}
              <a ref={main} data-signer-maintenant href={href} target="_blank" rel="noreferrer" onClick={() => setSigning(true)} className="inline-flex items-center justify-center gap-2 rounded-lg bg-black px-4 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800">
                <PenLine size={16} /> Faire signer maintenant
              </a>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
