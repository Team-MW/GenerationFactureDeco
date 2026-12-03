"use client";

import { FileText, Loader2 } from "lucide-react";
import { useState } from "react";
import { createInvoice } from "@/app/commandes/actions";
import { buttonSecondary } from "../ui";
import DocumentMenu from "./DocumentMenu";
import { useAction } from "./OrderActions";

/**
 * Facture d'une commande. Pas encore de facture : le bouton « Générer la facture » lui attribue son numéro.
 * Ensuite : un menu pour la partager, l'imprimer, l'ouvrir ou la télécharger, toujours sous le même numéro.
 */
export default function InvoiceButton({ orderId, number, customer, cancelled }: { orderId: string; number: string | null; customer: string; cancelled: boolean }) {
  const { pending, run } = useAction();
  // Juste après la génération, le menu s'ouvre tout seul : on choisit tout de suite quoi faire de la facture.
  const [justCreated, setJustCreated] = useState(false);

  if (number) {
    const fileName = `Facture ${number} - ${customer.replace(/[\\/:*?"<>|]/g, " ").trim()}.pdf`;
    return <DocumentMenu label={`Facture ${number}`} href={`/api/commandes/${orderId}/facture`} fileName={fileName} startOpen={justCreated} />;
  }
  if (cancelled) return null;
  return (
    <button
      type="button"
      disabled={pending}
      className={buttonSecondary}
      onClick={() =>
        run(async () => {
          const result = await createInvoice(orderId);
          if (result.ok) setJustCreated(true);
          return result;
        }, "Facture générée")
      }
    >
      {pending ? <Loader2 size={16} className="animate-spin" /> : <FileText size={16} />} Générer la facture
    </button>
  );
}
