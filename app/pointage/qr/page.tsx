import QRCode from "qrcode";
import Link from "next/link";
import { ArrowLeft, Coffee, LogIn, LogOut, Smartphone } from "lucide-react";
import QrActions from "@/components/PointageQr";
import { siteUrl } from "@/lib/orders/signature";
import { getCode } from "@/lib/pointage-store";
import { getLogo, getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Affiche de pointage" };

/** Les couleurs du logo DECOSHOP. Écrites en dur : l'affiche ne change pas avec le mode sombre. */
const BLUE = "#00308c";
const YELLOW = "#fddb00";

/**
 * L'affiche tient sur une feuille A4 en hauteur, sans marge, couleurs imprimées telles quelles.
 * Cette règle `@page` vient après celle du planning (A4 en largeur) : c'est elle qui s'applique sur cette page.
 */
const PRINT = `
@page { size: A4 portrait; margin: 0; }
[data-affiche-pointage], [data-affiche-pointage] * { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
@media print {
  /* Toute la feuille, en gardant les proportions de l'A4 même sur un autre papier. */
  [data-affiche-pointage] { width: min(100vw, 70.707vh) !important; height: min(100vh, 141.428vw) !important; max-width: none !important; aspect-ratio: auto !important; margin: 0 auto !important; }
  /* Le bandeau du mode test ne s'imprime pas sur l'affiche. */
  body:has([data-affiche-pointage]) [data-mode-test] { display: none !important; }
  /* Une ombre floue sort mal sur certaines imprimantes (rectangle gris) : pas d'ombre sur le papier. */
  [data-carte-qr] { box-shadow: none !important; }
}
`;

/** Un des trois moments où l'on pointe. */
function Moment({ icon, title, hint }: { icon: React.ReactNode; title: string; hint: string }) {
  return (
    <li className="flex flex-1 flex-col items-center rounded-[2.4cqw] px-[1cqw] py-[1.8cqw] text-center" style={{ background: "#eef2fb" }}>
      <span className="flex h-[6.5cqw] w-[6.5cqw] items-center justify-center rounded-full [&>svg]:h-[3.5cqw] [&>svg]:w-[3.5cqw]" style={{ background: BLUE, color: YELLOW }}>
        {icon}
      </span>
      <span className="mt-[1.2cqw] text-[3.4cqw] font-extrabold leading-tight" style={{ color: BLUE }}>
        {title}
      </span>
      <span className="mt-[0.3cqw] whitespace-nowrap text-[2.5cqw] leading-snug" style={{ color: "#33415c" }}>
        {hint}
      </span>
    </li>
  );
}

/**
 * Affiche à imprimer et à coller à l'entrée du magasin (Direction seulement, voir lib/roles.ts).
 * Le QR code ouvre la page Pointage avec le code secret : sans lui, on ne peut pas pointer.
 *
 * Toutes les tailles de l'affiche sont en « cqw » (centièmes de sa largeur) : elle a exactement le même dessin
 * à l'écran, sur une feuille A4 et sur une feuille plus petite.
 */
export default async function PointageQrPage() {
  const [settings, code, site, logo] = await Promise.all([getSettings(), getCode(), siteUrl(), getLogo()]);
  const url = `${site}/pointage?c=${code}`;
  // Dessin fabriqué ici à partir de notre propre adresse : aucun contenu venu de l'extérieur.
  const svg = await QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "Q", color: { dark: "#001a4d", light: "#ffffff" } });
  // Le logo des paramètres (celui des bons de commande) ; à défaut, l'icône du logiciel.
  const logoSrc = logo ? `data:image/${logo.format === "png" ? "png" : "jpeg"};base64,${logo.data.toString("base64")}` : "/icon-512.png";

  return (
    <div className="h-full overflow-y-auto bg-slate-50 print:h-auto print:overflow-visible print:bg-white">
      <style>{PRINT}</style>
      <main className="mx-auto flex max-w-2xl flex-col items-center px-4 py-6 print:max-w-none print:p-0">
        <div className="mb-5 flex w-full flex-wrap items-center justify-between gap-2 print:hidden">
          <Link href="/pointage" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-950">
            <ArrowLeft size={16} /> Retour au pointage
          </Link>
          <QrActions />
        </div>

        <section
          data-affiche-pointage
          className="palette-keep relative flex aspect-[210/297] w-full max-w-[600px] flex-col overflow-hidden rounded-xl shadow-xl ring-1 ring-black/10 [container-type:inline-size] print:rounded-none print:shadow-none print:ring-0"
          style={{ background: "#ffffff" }}
        >
          {/* Haut bleu : logo, titre, consigne. */}
          <div className="relative flex flex-col items-center px-[6cqw] pb-[22cqw] pt-[3.2cqw] text-center" style={{ background: BLUE }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img data-logo-affiche src={logoSrc} alt={settings.companyName} className="h-[15.6cqw] w-[15.6cqw] rounded-full object-cover" style={{ border: `0.8cqw solid ${YELLOW}` }} />
            <h1 className="mt-[2.8cqw] text-[11.5cqw] font-black uppercase leading-none tracking-tight" style={{ color: "#ffffff" }}>
              Pointage
            </h1>
            <p className="mt-[1.4cqw] text-[4cqw] font-bold leading-tight" style={{ color: YELLOW }}>
              Je scanne en arrivant et en partant
            </p>
          </div>

          {/* Le QR code, à cheval sur le bleu et le blanc. */}
          <div data-carte-qr className="relative z-10 mx-auto -mt-[19cqw] flex w-[49.2cqw] flex-col items-center rounded-[4cqw] p-[3cqw]" style={{ background: "#ffffff", border: `1.1cqw solid ${YELLOW}`, boxShadow: "0 2cqw 5cqw rgba(0, 20, 70, 0.28)" }}>
            <div data-qr className="w-[41cqw] [&>svg]:block [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
            <p className="mt-[1.6cqw] inline-flex items-center gap-[1.2cqw] whitespace-nowrap text-[2.9cqw] font-bold uppercase leading-normal tracking-wide [&>svg]:h-[3.6cqw] [&>svg]:w-[3.6cqw]" style={{ color: BLUE }}>
              <Smartphone /> Scannez ce code
            </p>
          </div>

          {/* Mode d'emploi. */}
          <div className="flex min-h-0 flex-1 flex-col justify-center px-[7cqw] py-[1.5cqw]">
            <p className="text-center text-[3.2cqw] font-medium leading-snug" style={{ color: "#1b2740" }}>
              Ouvrez l&apos;appareil photo, visez le code, puis touchez
              <br />
              <strong style={{ color: BLUE }}>« Pointer mon arrivée »</strong> ou <strong style={{ color: BLUE }}>« Pointer mon départ »</strong>.
            </p>
            <ul className="mt-[2.4cqw] flex gap-[2.2cqw]">
              <Moment icon={<LogIn />} title="En arrivant" hint="je scanne" />
              <Moment icon={<Coffee />} title="À la pause" hint="je scanne 2 fois" />
              <Moment icon={<LogOut />} title="En partant" hint="je scanne" />
            </ul>
          </div>

          {/* Bas jaune. */}
          <div className="flex items-center justify-between gap-[2cqw] px-[7cqw] py-[2.5cqw]" style={{ background: YELLOW, color: BLUE }}>
            <p className="text-[4.4cqw] font-black uppercase leading-none tracking-tight">Je pointe tous les jours</p>
            <p className="text-[2.8cqw] font-bold uppercase tracking-[0.18em]">{settings.companyName}</p>
          </div>
        </section>

        <p className="mt-5 max-w-md text-center text-xs text-slate-500 print:hidden">
          Cliquez sur « Imprimer » et collez l&apos;affiche à l&apos;entrée du magasin. Pour une affiche plus petite, choisissez « 2 pages par feuille » ou le papier A5 dans la fenêtre d&apos;impression. Si
          quelqu&apos;un pointe sans être sur place (photo du code gardée dans son téléphone), cliquez sur « Changer le QR code » puis réimprimez l&apos;affiche : l&apos;ancien code ne marche plus.
        </p>
        <p className="mt-2 max-w-md break-all text-center text-[11px] text-slate-400 print:hidden">
          Adresse ouverte par ce code : <span data-lien-pointage>{url}</span>
        </p>
      </main>
    </div>
  );
}
