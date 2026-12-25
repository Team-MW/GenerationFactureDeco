"use client";

import { CircleCheck, Loader2, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Ce que répond la page à un QR code lu : `ok` ferme le scanner, sinon le message s'affiche et la lecture reprend. */
export interface ScanAnswer {
  ok: boolean;
  message: string;
}

type Detect = (video: HTMLVideoElement) => Promise<string>;
interface NativeDetector {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
interface NativeDetectorCtor {
  new (options: { formats: string[] }): NativeDetector;
  getSupportedFormats(): Promise<string[]>;
}

/** Lecteur de secours (tous les navigateurs) : chargé seulement quand le scanner s'ouvre. */
async function softwareDetector(): Promise<Detect> {
  const loaded = (await import("jsqr")) as unknown as { default: unknown };
  // Selon l'emballage du module, la fonction est sous « default » ou un cran plus bas.
  const inner = (loaded.default as { default?: unknown } | undefined)?.default;
  const jsQR = (typeof inner === "function" ? inner : loaded.default) as typeof import("jsqr").default;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  return async (video) => {
    if (!context || !video.videoWidth) return "";
    // Image réduite : la lecture reste sûre et devient bien plus rapide.
    const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    context.drawImage(video, 0, 0, width, height);
    return jsQR(context.getImageData(0, 0, width, height).data, width, height, { inversionAttempts: "dontInvert" })?.data ?? "";
  };
}

/** Le lecteur de QR code du téléphone quand il en a un (le plus rapide), sinon le lecteur de secours. */
async function makeDetector(): Promise<Detect> {
  const Native = (window as unknown as { BarcodeDetector?: NativeDetectorCtor }).BarcodeDetector;
  let native: NativeDetector | null = null;
  try {
    if (Native && (await Native.getSupportedFormats()).includes("qr_code")) native = new Native({ formats: ["qr_code"] });
  } catch {
    native = null;
  }
  if (!native) return softwareDetector();
  let software: Detect | null = null;
  return async (video) => {
    if (software) return software(video);
    try {
      return (await native.detect(video))[0]?.rawValue ?? "";
    } catch {
      // Le lecteur du téléphone est annoncé mais ne répond pas : on passe au lecteur de secours pour de bon.
      software = await softwareDetector();
      return software(video);
    }
  };
}

function cameraError(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "L'appareil photo est bloqué pour ce site. Autorisez-le dans les réglages du navigateur, puis réessayez.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "Aucun appareil photo trouvé sur cet appareil.";
  if (name === "NotReadableError") return "L'appareil photo est utilisé par une autre application. Fermez-la, puis réessayez.";
  return "Impossible d'ouvrir l'appareil photo ici.";
}

/** Temps d'affichage d'un refus avant que la lecture reprenne, et d'une réussite avant la fermeture. */
const ERROR_MS = 2600;
const SUCCESS_MS = 1300;
/** Après un refus, le même QR code n'est relu qu'au bout de ce délai. */
const RETRY_MS = 8000;

/**
 * Scanner de QR code plein écran : ouvre l'appareil photo arrière, lit le QR code dès qu'il passe devant
 * (plusieurs essais par seconde) et donne le texte lu à `onRead`.
 */
export default function QrScanner({ title, hint, onRead, onClose }: { title: string; hint: string; onRead: (text: string) => Promise<ScanAnswer>; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"starting" | "scanning" | "working" | "ok" | "error" | "blocked">("starting");
  const [message, setMessage] = useState("");
  // Le titre reste celui de l'ouverture : la page se met à jour derrière dès que le pointage est fait.
  const [heading] = useState(title);
  // Toujours la dernière version des fonctions de la page, sans relancer l'appareil photo.
  const read = useRef(onRead);
  const close = useRef(onClose);
  read.current = onRead;
  close.current = onClose;

  useEffect(() => {
    const element = video.current;
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer = 0;
    let paused = false;
    // Un QR code qui vient d'être refusé n'est pas renvoyé en boucle tant qu'il reste devant l'appareil photo.
    let refused = { text: "", until: 0 };
    const later = (work: () => void, ms: number) => {
      timer = window.setTimeout(() => {
        if (!stopped) work();
      }, ms);
    };

    (async () => {
      if (!element) return;
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("no-camera");
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (stopped) return void stream.getTracks().forEach((track) => track.stop());
      element.srcObject = stream;
      await element.play().catch(() => undefined);
      const detect = await makeDetector();
      if (stopped) return;
      setState("scanning");

      const tick = async () => {
        if (!paused && element.readyState >= 2) {
          const text = await detect(element).catch(() => "");
          if (stopped) return;
          if (text && !(text === refused.text && Date.now() < refused.until)) {
            paused = true;
            setState("working");
            const answer = await read.current(text).catch(() => ({ ok: false, message: "Le pointage n'a pas pu être enregistré. Vérifiez la connexion, puis réessayez." }));
            if (stopped) return;
            setMessage(answer.message);
            setState(answer.ok ? "ok" : "error");
            if (answer.ok) return later(() => close.current(), SUCCESS_MS);
            refused = { text, until: Date.now() + ERROR_MS + RETRY_MS };
            return later(() => {
              paused = false;
              setState("scanning");
              void tick();
            }, ERROR_MS);
          }
        }
        // Une quinzaine d'essais par seconde : le QR code est lu dès qu'il est dans l'image.
        later(() => void tick(), 60);
      };
      void tick();
    })().catch((error) => {
      if (stopped) return;
      setMessage(cameraError(error));
      setState("blocked");
    });

    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
      if (element) element.srcObject = null;
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return createPortal(
    <div data-scanner={state} role="dialog" aria-modal="true" aria-label={heading} className="palette-keep fixed inset-0 z-[70] flex flex-col bg-black text-white">
      <video ref={video} playsInline muted autoPlay className="absolute inset-0 h-full w-full object-cover" />
      <div className="relative z-10 flex items-center justify-between gap-3 bg-gradient-to-b from-black/70 to-transparent px-4 pb-8 pt-[max(1rem,env(safe-area-inset-top))]">
        <p className="text-base font-semibold">{heading}</p>
        <button type="button" data-fermer-scanner onClick={onClose} aria-label="Fermer le scanner" className="grid h-11 w-11 place-items-center rounded-full bg-white/15 backdrop-blur hover:bg-white/25">
          <X size={22} />
        </button>
      </div>

      <div className="relative z-10 grid flex-1 place-items-center px-6">
        {state === "blocked" ? (
          <div className="max-w-sm rounded-2xl bg-white px-5 py-5 text-center text-slate-900">
            <TriangleAlert size={28} className="mx-auto text-amber-600" />
            <p data-scanner-message className="mt-2 text-sm">
              {message}
            </p>
            <p className="mt-2 text-xs text-slate-500">Vous pouvez aussi scanner le QR code avec l&apos;appareil photo du téléphone.</p>
            <button type="button" onClick={onClose} className="mt-4 w-full rounded-lg bg-black px-4 py-2.5 text-sm font-semibold text-white">
              Fermer
            </button>
          </div>
        ) : state === "ok" ? (
          <div className="grid w-full max-w-sm place-items-center rounded-3xl bg-emerald-600 px-6 py-8 text-center shadow-xl">
            <CircleCheck size={64} />
            <p data-scanner-message className="mt-3 text-xl font-semibold">
              {message}
            </p>
          </div>
        ) : (
          // Le cadre où placer le QR code.
          <div className={`relative aspect-square w-full max-w-[17rem] rounded-3xl border-4 transition-colors ${state === "error" ? "border-rose-500" : "border-white/90"} shadow-[0_0_0_100vmax_rgba(0,0,0,0.45)]`}>
            {state === "starting" || state === "working" ? (
              <div className="absolute inset-0 grid place-items-center">
                <Loader2 size={40} className="animate-spin" />
              </div>
            ) : null}
          </div>
        )}
      </div>

      <div className="relative z-10 bg-gradient-to-t from-black/75 to-transparent px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-10 text-center">
        {state === "error" ? (
          <p data-scanner-message className="mx-auto max-w-md rounded-xl bg-rose-600 px-4 py-3 text-sm font-medium">
            {message}
          </p>
        ) : state === "ok" || state === "blocked" ? null : (
          <p className="text-sm text-white/90">{state === "starting" ? "Ouverture de l'appareil photo…" : state === "working" ? "QR code lu, enregistrement…" : hint}</p>
        )}
      </div>
    </div>,
    document.body,
  );
}
