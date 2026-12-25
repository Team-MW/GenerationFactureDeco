import UnsubscribeForm from "@/components/clients/UnsubscribeForm";
import { emailOfToken, getUnsubscribed } from "@/lib/campaigns/store";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Désinscription", robots: { index: false, follow: false } };

/**
 * Page ouverte au client par le lien « Se désinscrire » d'un e-mail du magasin. Ouvrir le lien ne désinscrit pas
 * (les messageries ouvrent parfois les liens toutes seules) : il faut appuyer sur le bouton.
 */
export default async function UnsubscribePage({ params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const token = decodeURIComponent(jeton);
  const email = emailOfToken(token);
  const settings = await getSettings();
  const contact = [settings.phone, settings.email].filter(Boolean).join(" · ");
  const already = email ? (await getUnsubscribed()).some((u) => u.email === email) : false;
  return (
    <main className="palette-keep min-h-full bg-slate-100 px-4 py-6 sm:py-10">
      <div className="mx-auto w-full max-w-lg">
        <div className="rounded-t-2xl px-5 py-4 text-lg font-bold tracking-wide text-white" style={{ background: settings.accentColor }}>
          {settings.companyName}
        </div>
        <div className="rounded-b-2xl bg-white px-5 py-6 shadow-sm">
          {email ? (
            <UnsubscribeForm token={token} email={email} company={settings.companyName} already={already} />
          ) : (
            <>
              <h1 className="text-xl font-semibold text-slate-900">Lien non valable</h1>
              <p className="mt-2 text-sm text-slate-600">Ce lien de désinscription est incomplet. Répondez simplement à l&apos;e-mail reçu pour demander à ne plus en recevoir.</p>
            </>
          )}
        </div>
        {contact ? <p className="mt-4 text-center text-xs text-slate-500">Une question ? {contact}</p> : null}
      </div>
    </main>
  );
}
