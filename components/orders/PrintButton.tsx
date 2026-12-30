"use client";

import { Loader2, Printer } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "@/lib/client";
import { buttonPrimary } from "../ui";

const isTouch = () => typeof navigator !== "undefined" && (navigator.maxTouchPoints > 1 || /iPhone|iPad|Android/i.test(navigator.userAgent));

/**
 * Imprime un PDF sans quitter la page : il est chargé dans un cadre invisible, puis la fenêtre d'impression s'ouvre.
 * Sur les appareils qui ne savent pas imprimer un PDF de cette façon (téléphones, tablettes), il s'ouvre dans un nouvel
 * onglet : le lecteur de l'appareil propose « Imprimer » (bouton Partager sur iPhone).
 */
export function usePrintPdf() {
  const [pending, setPending] = useState(false);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const address = useRef<string | null>(null);

  const cleanup = useCallback(() => {
    frame.current?.remove();
    frame.current = null;
    if (address.current) URL.revokeObjectURL(address.current);
    address.current = null;
  }, []);
  useEffect(() => cleanup, [cleanup]);

  const print = useCallback(
    async (href: string) => {
      if (isTouch()) {
        // Ouvert pendant le geste : sinon le téléphone bloque le nouvel onglet.
        window.open(href, "_blank", "noopener");
        return;
      }
      setPending(true);
      try {
        const response = await fetch(href, { cache: "no-store" });
        if (!response.ok) throw new Error(String(response.status));
        cleanup();
        // Un PDF chargé depuis la mémoire du navigateur s'imprime de façon fiable, quel que soit le lecteur PDF intégré.
        address.current = URL.createObjectURL(await response.blob());
        const element = document.createElement("iframe");
        element.title = "Impression du bon";
        element.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
        element.onload = () => {
          setPending(false);
          try {
            element.contentWindow?.focus();
            element.contentWindow?.print();
          } catch {
            window.open(href, "_blank", "noopener");
          }
        };
        element.src = address.current;
        document.body.appendChild(element);
        frame.current = element;
      } catch {
        setPending(false);
        toast("Le bon n'a pas pu être préparé pour l'impression : il s'ouvre dans un nouvel onglet.", "error");
        window.open(href, "_blank", "noopener");
      }
    },
    [cleanup],
  );

  return { pending, print };
}

type DataProps = { [key: `data-${string}`]: string | boolean | undefined };

export default function PrintButton({ href, label = "Imprimer", className = buttonPrimary, title, children, ...data }: { href: string; label?: string; className?: string; title?: string; children?: ReactNode } & DataProps) {
  const { pending, print } = usePrintPdf();
  return (
    <button type="button" onClick={() => void print(href)} disabled={pending} className={className} title={title} aria-busy={pending || undefined} {...data}>
      {children ?? (
        <>
          {pending ? <Loader2 size={16} className="shrink-0 animate-spin" /> : <Printer size={16} className="shrink-0" />} {label}
        </>
      )}
    </button>
  );
}
