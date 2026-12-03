"use client";

import { ChevronDown, Download, Eye, FileText, Loader2, Printer, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "@/lib/client";
import { buttonSecondary } from "../ui";

const item = "flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50";

/**
 * Un document PDF (facture…) et ce qu'on peut en faire : le partager (WhatsApp, e-mail, SMS… avec le fichier joint),
 * l'imprimer, l'ouvrir ou le télécharger.
 *
 * Le fichier est chargé dès l'ouverture du menu : au moment où l'on touche « Partager », il est déjà prêt. Un téléphone
 * refuse en effet d'ouvrir sa fenêtre de partage si elle n'est pas demandée immédiatement après le geste.
 */
export default function DocumentMenu({ label, href, fileName, startOpen = false }: { label: string; href: string; fileName: string; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [file, setFile] = useState<File | null>(null);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);

  // Chargement du PDF à l'ouverture du menu (toujours la dernière version : la facture suit la commande).
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setFile(null);
    setFailed(false);
    fetch(href, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error(String(response.status));
        const blob = await response.blob();
        if (!cancelled) setFile(new File([blob], fileName, { type: "application/pdf" }));
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [open, href, fileName]);

  // Un clic ailleurs ou la touche Échap referme le menu.
  useEffect(() => {
    if (!open) return;
    const outside = (event: MouseEvent | TouchEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", outside);
    document.addEventListener("touchstart", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("touchstart", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const download = () => {
    if (!file) return;
    const address = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = address;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(address), 10_000);
  };

  const share = async () => {
    if (!file) return;
    const data = { files: [file], title: label };
    if (typeof navigator.share === "function" && navigator.canShare?.(data)) {
      try {
        await navigator.share(data);
        setOpen(false);
      } catch (error) {
        // Fenêtre de partage refermée sans rien envoyer : ce n'est pas une erreur.
        if ((error as Error)?.name !== "AbortError") toast("Le partage n'a pas pu s'ouvrir. Téléchargez le fichier pour l'envoyer.", "error");
      }
      return;
    }
    // Appareil sans fenêtre de partage (certains ordinateurs) : le fichier est téléchargé, prêt à être joint à un message.
    download();
    toast("Fichier téléchargé : joignez-le à votre message (e-mail, WhatsApp…).");
    setOpen(false);
  };

  const print = () => {
    if (!file) return;
    const address = URL.createObjectURL(file);
    const touch = navigator.maxTouchPoints > 1 || /iPhone|iPad|Android/i.test(navigator.userAgent);
    // Téléphone : le PDF s'ouvre dans le lecteur de l'appareil, qui propose l'impression.
    if (touch) return void window.open(address, "_blank");
    const frame = document.createElement("iframe");
    frame.title = `Impression : ${label}`;
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    frame.onload = () => {
      try {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
      } catch {
        window.open(address, "_blank");
      }
    };
    frame.src = address;
    document.body.appendChild(frame);
    // Le cadre invisible est retiré plus tard : la fenêtre d'impression en a besoin tant qu'elle est ouverte.
    setTimeout(() => {
      frame.remove();
      URL.revokeObjectURL(address);
    }, 120_000);
    setOpen(false);
  };

  return (
    <div ref={box} className="relative">
      <button type="button" className={buttonSecondary} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <FileText size={16} /> {label} <ChevronDown size={14} className={open ? "rotate-180 transition-transform" : "transition-transform"} />
      </button>
      {open ? (
        <div role="menu" aria-label={label} className="absolute right-0 z-30 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl sm:left-0 sm:right-auto">
          {failed ? (
            <p className="px-3 py-2.5 text-sm text-red-700">Le document n&apos;a pas pu être chargé. Vérifiez la connexion puis rouvrez ce menu.</p>
          ) : (
            <>
              {!file ? (
                <p className="flex items-center gap-2 px-3 pb-1 pt-2 text-xs text-slate-500">
                  <Loader2 size={13} className="animate-spin" /> Préparation du document…
                </p>
              ) : null}
              <button type="button" role="menuitem" className={item} disabled={!file} onClick={share}>
                <Share2 size={16} /> Partager
              </button>
              <button type="button" role="menuitem" className={item} disabled={!file} onClick={print}>
                <Printer size={16} /> Imprimer
              </button>
              <a role="menuitem" className={item} href={href} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
                <Eye size={16} /> Ouvrir
              </a>
              <button
                type="button"
                role="menuitem"
                className={item}
                disabled={!file}
                onClick={() => {
                  download();
                  setOpen(false);
                }}
              >
                <Download size={16} /> Télécharger
              </button>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
