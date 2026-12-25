import QRCode from "qrcode";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import QrActions from "@/components/PointageQr";
import { siteUrl } from "@/lib/orders/signature";
import { getCode } from "@/lib/pointage-store";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "QR code de pointage" };

/**
 * Affiche à imprimer et à coller à l'entrée du magasin (Direction seulement, voir lib/roles.ts).
 * Le QR code ouvre la page Pointage avec le code secret : sans lui, on ne peut pas pointer.
 */
export default async function PointageQrPage() {
  const [settings, code, site] = await Promise.all([getSettings(), getCode(), siteUrl()]);
  const url = `${site}/pointage?c=${code}`;
  // Dessin fabriqué ici à partir de notre propre adresse : aucun contenu venu de l'extérieur.
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });

  return (
    <div className="h-full overflow-y-auto bg-slate-50 print:h-auto print:overflow-visible print:bg-white">
    <main className="mx-auto flex max-w-xl flex-col items-center px-5 py-6 text-center print:py-0">
      <div className="mb-6 flex w-full flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href="/pointage" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-950">
          <ArrowLeft size={16} /> Retour au pointage
        </Link>
        <QrActions />
      </div>

      <section data-affiche-pointage className="w-full rounded-2xl border border-slate-200 bg-white px-6 py-8 print:border-0 print:py-4">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">{settings.companyName}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">Pointage</h1>
        <p className="mt-2 text-base text-slate-600">Scannez ce code avec l&apos;appareil photo de votre téléphone</p>
        <div data-qr className="mx-auto mt-6 w-full max-w-[20rem] [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
        <ol className="mx-auto mt-6 max-w-sm space-y-1.5 text-left text-base text-slate-700">
          <li>
            <strong>1.</strong> En arrivant : scannez, puis touchez « Pointer mon arrivée ».
          </li>
          <li>
            <strong>2.</strong> En partant : scannez, puis touchez « Pointer mon départ ».
          </li>
          <li>
            <strong>3.</strong> Pause déjeuner : pointez le départ, puis l&apos;arrivée au retour.
          </li>
        </ol>
      </section>

      <p className="mt-4 max-w-md text-xs text-slate-500 print:hidden">
        Imprimez cette page et collez-la à l&apos;entrée du magasin. Si quelqu&apos;un pointe sans être sur place (photo du code gardée dans son téléphone), cliquez sur « Changer le QR code » puis
        réimprimez l&apos;affiche : l&apos;ancien code ne marche plus.
      </p>
      <p className="mt-2 max-w-md break-all text-[11px] text-slate-400 print:hidden">
        Adresse ouverte par ce code : <span data-lien-pointage>{url}</span>
      </p>
    </main>
    </div>
  );
}
