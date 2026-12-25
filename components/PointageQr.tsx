"use client";

import { Printer, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { changeCode } from "@/app/pointage/actions";
import { toast } from "@/lib/client";
import { confirmDialog } from "./ConfirmDialog";
import { buttonPrimary, buttonSecondary } from "./ui";

/** Boutons de l'affiche du QR code : imprimer, et changer le code. */
export default function QrActions() {
  const router = useRouter();
  const [pending, start] = useTransition();

  const renew = async () => {
    const ok = await confirmDialog({
      title: "Changer le QR code ?",
      message: "L'affiche actuelle ne permettra plus de pointer : il faudra imprimer la nouvelle et la coller à la place.",
      confirmLabel: "Changer le code",
    });
    if (!ok) return;
    start(async () => {
      const result = await changeCode();
      if (!result.ok) return void toast(result.error, "error");
      toast("Nouveau QR code : imprimez-le et remplacez l'affiche");
      router.refresh();
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" data-changer-qr disabled={pending} onClick={renew} className={buttonSecondary}>
        <RefreshCw size={16} className={pending ? "animate-spin" : ""} /> Changer le QR code
      </button>
      <button type="button" onClick={() => window.print()} className={buttonPrimary}>
        <Printer size={16} /> Imprimer
      </button>
    </div>
  );
}
