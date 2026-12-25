/**
 * L'affiche de pointage en fichier PDF : une feuille A4 en hauteur, à imprimer et à coller à l'entrée du magasin.
 * Même dessin et même QR code que la page Pointage › « QR code à imprimer » (app/pointage/qr/page.tsx).
 */
import { Document, Image, Page, Path, Rect, Svg, Text, View, renderToBuffer } from "@react-pdf/renderer";
import QRCode from "qrcode";
import { siteUrl } from "./orders/signature";
import { getCode } from "./pointage-store";
import type { Logo } from "./settings";

/** Les couleurs du logo DECOSHOP (les mêmes que sur la page). */
const BLUE = "#00308c";
const YELLOW = "#fddb00";
const NAVY = "#001a4d";

/** Largeur d'une feuille A4, en points. Toutes les tailles sont en centièmes de cette largeur, comme sur la page. */
const A4_WIDTH = 595.28;
const u = (hundredths: number) => (hundredths * A4_WIDTH) / 100;

/** L'adresse ouverte par le QR code : la page Pointage avec le code secret du magasin. */
export async function pointageUrl(): Promise<string> {
  const [site, code] = await Promise.all([siteUrl(), getCode()]);
  return `${site}/pointage?c=${code}`;
}

/**
 * Le dessin du QR code : un seul tracé, une bande par suite de cases noires.
 * Chaque bande déborde d'un cheveu sur la ligne du dessous : sans cela, certains lecteurs de PDF montrent un fin
 * trait blanc entre deux lignes de cases.
 */
export function qrPath(url: string): { size: number; d: string } {
  const { size, data } = QRCode.create(url, { errorCorrectionLevel: "Q" }).modules;
  let d = "";
  for (let row = 0; row < size; row++) {
    let col = 0;
    while (col < size) {
      if (!data[row * size + col]) {
        col += 1;
        continue;
      }
      let end = col;
      while (end < size && data[row * size + end]) end += 1;
      const height = row < size - 1 && data[(row + 1) * size + col] ? 1.04 : 1;
      d += `M${col} ${row}h${end - col}v${height}h${col - end}z`;
      col = end;
    }
  }
  return { size, d };
}

/** Les trois pictogrammes des moments où l'on pointe (tracés de 24 × 24). */
const ICONS = {
  arrivee: ["m10 17 5-5-5-5", "M15 12H3", "M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"],
  pause: ["M10 2v2", "M14 2v2", "M6 2v2", "M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"],
  depart: ["m16 17 5-5-5-5", "M21 12H9", "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"],
} as const;

function Moment({ icon, title, hint }: { icon: keyof typeof ICONS; title: string; hint: string }) {
  return (
    <View style={{ flex: 1, alignItems: "center", backgroundColor: "#eef2fb", borderRadius: u(2.4), paddingVertical: u(1.8), paddingHorizontal: u(1) }}>
      <View style={{ width: u(6.5), height: u(6.5), borderRadius: u(3.25), backgroundColor: BLUE, alignItems: "center", justifyContent: "center" }}>
        <Svg viewBox="0 0 24 24" style={{ width: u(3.5), height: u(3.5) }}>
          {ICONS[icon].map((d) => (
            <Path key={d} d={d} stroke={YELLOW} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          ))}
        </Svg>
      </View>
      <Text style={{ marginTop: u(1.2), fontFamily: "Helvetica-Bold", fontSize: u(3.4), color: BLUE }}>{title}</Text>
      <Text style={{ marginTop: u(0.3), fontSize: u(2.5), color: "#33415c" }}>{hint}</Text>
    </View>
  );
}

export interface PosterInput {
  /** L'adresse écrite dans le QR code. */
  url: string;
  /** Le nom du magasin, écrit en bas. */
  shop: string;
  /** Le logo des paramètres ; sans logo, le nom du magasin prend sa place. */
  logo: Logo | null;
}

function Poster({ url, shop, logo }: PosterInput) {
  const qr = qrPath(url);
  const strong = { fontFamily: "Helvetica-Bold", color: BLUE } as const;
  return (
    <Document title={`Affiche de pointage ${shop}`.trim()} author={shop} subject="Affiche à coller à l'entrée du magasin">
      <Page size="A4" style={{ backgroundColor: "#ffffff", fontFamily: "Helvetica" }}>
        {/* Haut bleu : logo, titre, consigne. */}
        <View style={{ height: u(61.5), backgroundColor: BLUE, alignItems: "center", paddingTop: u(3.2) }}>
          <View style={{ width: u(15.6), height: u(15.6), borderRadius: u(7.8), backgroundColor: YELLOW, alignItems: "center", justifyContent: "center" }}>
            {logo ? (
              // eslint-disable-next-line jsx-a11y/alt-text
              <Image src={{ data: logo.data, format: logo.format }} style={{ width: u(14), height: u(14), borderRadius: u(7), objectFit: "cover" }} />
            ) : (
              <View style={{ width: u(14), height: u(14), borderRadius: u(7), backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: "Helvetica-Bold", fontSize: u(7), color: BLUE }}>{shop.trim().charAt(0).toUpperCase()}</Text>
              </View>
            )}
          </View>
          <Text style={{ marginTop: u(2.8), fontFamily: "Helvetica-Bold", fontSize: u(11.5), lineHeight: 1, letterSpacing: -1.5, color: "#ffffff" }}>POINTAGE</Text>
          <Text style={{ marginTop: u(1.4), fontFamily: "Helvetica-Bold", fontSize: u(4), color: YELLOW }}>Je scanne en arrivant et en partant</Text>
        </View>

        {/* Mode d'emploi, sous la carte du QR code. */}
        <View style={{ flex: 1, justifyContent: "center", paddingTop: u(36.4), paddingHorizontal: u(7) }}>
          <Text style={{ textAlign: "center", fontSize: u(3.2), lineHeight: 1.4, color: "#1b2740" }}>
            Ouvrez l&apos;appareil photo, visez le code, puis touchez{"\n"}
            <Text style={strong}>« Pointer mon arrivée »</Text> ou <Text style={strong}>« Pointer mon départ »</Text>.
          </Text>
          <View style={{ flexDirection: "row", gap: u(2.2), marginTop: u(2.4) }}>
            <Moment icon="arrivee" title="En arrivant" hint="je scanne" />
            <Moment icon="pause" title="À la pause" hint="je scanne 2 fois" />
            <Moment icon="depart" title="En partant" hint="je scanne" />
          </View>
        </View>

        {/* Bas jaune. */}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: YELLOW, paddingHorizontal: u(7), paddingVertical: u(2.7) }}>
          <Text style={{ fontFamily: "Helvetica-Bold", fontSize: u(4.4), lineHeight: 1, letterSpacing: -0.4, color: BLUE }}>JE POINTE TOUS LES JOURS</Text>
          <Text style={{ fontFamily: "Helvetica-Bold", fontSize: u(2.8), lineHeight: 1, letterSpacing: u(0.5), color: BLUE }}>{shop.toUpperCase()}</Text>
        </View>

        {/* Le QR code, à cheval sur le bleu et le blanc. */}
        <View style={{ position: "absolute", top: u(42.5), left: u(25.4), width: u(49.2), alignItems: "center", backgroundColor: "#ffffff", borderWidth: u(1.1), borderColor: YELLOW, borderRadius: u(4), padding: u(3) }}>
          <Svg viewBox={`0 0 ${qr.size} ${qr.size}`} style={{ width: u(41), height: u(41) }}>
            <Path d={qr.d} fill={NAVY} />
          </Svg>
          <View style={{ flexDirection: "row", alignItems: "center", marginTop: u(1.6) }}>
            <Svg viewBox="0 0 24 24" style={{ width: u(3.6), height: u(3.6), marginRight: u(1.2) }}>
              <Rect x="5" y="2" width="14" height="20" rx="2" ry="2" stroke={BLUE} strokeWidth={2} fill="none" />
              <Path d="M12 18h.01" stroke={BLUE} strokeWidth={2} strokeLinecap="round" fill="none" />
            </Svg>
            <Text style={{ fontFamily: "Helvetica-Bold", fontSize: u(2.9), lineHeight: 1, letterSpacing: 0.6, color: BLUE }}>SCANNEZ CE CODE</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}

/** Le fichier PDF de l'affiche. */
export async function renderPointagePoster(input: PosterInput): Promise<Buffer> {
  return renderToBuffer(<Poster {...input} />);
}
