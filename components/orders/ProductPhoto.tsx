"use client";

import { Camera, Loader2, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { setArticlePhoto } from "@/app/commandes/actions";
import { toast } from "@/lib/client";
import { buttonSecondary } from "../ui";

/**
 * Essais successifs, du plus net au plus léger : [plus grand côté en pixels, qualité JPEG].
 * Le premier qui tient dans la limite du serveur est gardé : une photo très détaillée n'est donc jamais refusée pour son poids.
 */
const STEPS: [number, number][] = [
  [800, 0.8],
  [800, 0.6],
  [640, 0.6],
  [480, 0.5],
];
/** Le serveur accepte 400 000 caractères par photo (voir lib/orders/photos.ts) : on garde une marge. */
const MAX_LENGTH = 380_000;

/**
 * Ouvre l'image choisie. Les photos d'iPhone (HEIC / HEIF) ne sont lues ni par Chrome, ni par Firefox, ni par Edge :
 * elles sont alors converties dans le navigateur, avec un outil chargé seulement à ce moment-là.
 */
async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file);
  } catch {
    const { heicTo } = await import("heic-to");
    return heicTo({ blob: file, type: "bitmap" });
  }
}

/** Réduit la photo choisie et la convertit en JPEG, dans le navigateur. */
async function shrink(file: File): Promise<string> {
  const bitmap = await decode(file);
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas");
    let dataUrl = "";
    for (const [side, quality] of STEPS) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      // Fond blanc : une image à fond transparent ne devient pas noire en JPEG.
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      dataUrl = canvas.toDataURL("image/jpeg", quality);
      if (dataUrl.length <= MAX_LENGTH) break;
    }
    return dataUrl;
  } finally {
    bitmap.close();
  }
}

/**
 * Petite photo d'un produit. Sans photo : un bouton appareil photo pour en ajouter une.
 * Avec photo : la vignette ; un clic l'ouvre en grand, avec de quoi la changer ou la retirer.
 */
export default function ProductPhoto({ id, name, version }: { id: string; name: string; version?: number }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const src = version ? `/api/photo/${id}?v=${version}` : "";

  const send = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const result = await setArticlePhoto(id, await shrink(file));
      if (result.ok) toast("Photo enregistrée");
      else toast(result.error, "error");
    } catch {
      toast("Cette image ne peut pas être lue. Choisissez une photo (JPEG, PNG ou photo d'iPhone).", "error");
    }
    setBusy(false);
    if (input.current) input.current.value = "";
  };

  const remove = async () => {
    setBusy(true);
    const result = await setArticlePhoto(id, "");
    if (result.ok) {
      toast("Photo retirée");
      setOpen(false);
    } else toast(result.error, "error");
    setBusy(false);
  };

  return (
    <>
      <input ref={input} type="file" accept="image/*,.heic,.heif" hidden aria-label={`Choisir une photo pour ${name}`} onChange={(e) => send(e.target.files?.[0])} />
      {src ? (
        <button type="button" data-photo onClick={() => setOpen(true)} aria-label={`Voir la photo de ${name}`} className="h-11 w-11 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-slate-50 transition hover:border-slate-400">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
        </button>
      ) : (
        <button
          type="button"
          data-photo-ajouter
          disabled={busy}
          onClick={() => input.current?.click()}
          aria-label={`Ajouter une photo à ${name}`}
          title="Ajouter une photo"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-dashed border-slate-300 text-slate-400 transition hover:border-slate-500 hover:text-slate-700"
        >
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Camera size={16} />}
        </button>
      )}
      {open && src ? (
        <div role="dialog" aria-modal="true" aria-label={`Photo de ${name}`} className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={() => setOpen(false)}>
          <div className="max-h-full w-full max-w-2xl overflow-auto rounded-xl bg-white p-3 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <p className="mb-2 px-1 text-sm font-semibold text-slate-900">{name}</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={`Photo de ${name}`} className="mx-auto max-h-[70vh] rounded-lg" />
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => input.current?.click()} className={buttonSecondary}>
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Camera size={16} />} Changer la photo
              </button>
              <button type="button" disabled={busy} onClick={remove} className={buttonSecondary}>
                <Trash2 size={16} /> Retirer
              </button>
              <button type="button" onClick={() => setOpen(false)} className={buttonSecondary}>
                <X size={16} /> Fermer
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
