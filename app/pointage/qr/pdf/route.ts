import { pointageUrl, renderPointagePoster } from "@/lib/pointage-affiche";
import { currentAccess } from "@/lib/roles-server";
import { getLogo, getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

/**
 * L'affiche de pointage en fichier PDF (une feuille A4), avec le même QR code que la page « QR code à imprimer ».
 * Direction seulement : la règle « /pointage/qr » de lib/roles.ts couvre cette adresse, et on le revérifie ici,
 * parce que ce fichier contient le code secret qui permet de pointer.
 */
export async function GET() {
  if (!(await currentAccess()).all) return new Response("Réservé à la Direction", { status: 403 });
  const [settings, url, logo] = await Promise.all([getSettings(), pointageUrl(), getLogo()]);
  const pdf = await renderPointagePoster({ url, shop: settings.companyName, logo });
  const name = encodeURIComponent(`Affiche pointage ${settings.companyName.replace(/[\\/:*?"<>|]/g, " ")}`.trim() + ".pdf");
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="affiche-pointage.pdf"; filename*=UTF-8''${name}`,
      // Jamais gardé en mémoire : après « Changer le QR code », le fichier doit porter le nouveau code.
      "Cache-Control": "no-store",
    },
  });
}
