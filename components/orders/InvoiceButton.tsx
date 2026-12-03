"use client";

import { Download, FileText, Loader2 } from "lucide-react";
import { createInvoice } from "@/app/commandes/actions";
import { buttonSecondary } from "../ui";
import { useAction } from "./OrderActions";
import PrintButton from "./PrintButton";

/**
 * Facture d'une commande. Pas encore de facture : le bouton « Générer la facture » lui attribue son numéro et l'ouvre.
 * Ensuite : imprimer ou télécharger, toujours sous le même numéro.
 */
export default function InvoiceButton({ orderId, number, cancelled }: { orderId: string; number: string | null; cancelled: boolean }) {
  const { pending, run } = useAction();
  const href = `/api/commandes/${orderId}/facture`;

  if (number) {
    return (
      <>
        <PrintButton href={href} label={`Facture ${number}`} className={buttonSecondary} />
        <a href={`${href}?telecharger`} className={buttonSecondary} aria-label={`Télécharger la facture ${number}`} title="Télécharger la facture">
          <Download size={16} />
        </a>
      </>
    );
  }
  if (cancelled) return null;
  return (
    <button
      type="button"
      disabled={pending}
      className={buttonSecondary}
      onClick={() => {
        // L'onglet est ouvert tout de suite, pendant le clic : ouvert après coup, le navigateur le bloquerait.
        const tab = window.open("", "_blank");
        run(async () => {
          const result = await createInvoice(orderId);
          if (result.ok && tab) tab.location.href = href;
          else tab?.close();
          return result;
        }, "Facture générée");
      }}
    >
      {pending ? <Loader2 size={16} className="animate-spin" /> : <FileText size={16} />} Générer la facture
    </button>
  );
}
