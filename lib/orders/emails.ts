import { dateLong, eur } from "../format";
import type { Settings } from "../types";
import { DELIVERY_MODES, PAYMENT_SENTENCE, fullAddress, handedOf, hourLabel, isPickup, orderBalance, piecesText, signatureMatches, takenAwayOf, windowLabel } from "./logic";
import type { Order } from "./types";

/** Les trois messages envoyés au client autour d'une commande. */
export type EmailKind = "bon" | "programmation" | "rappel";

export const EMAIL_KINDS: Record<EmailKind, { label: string; hint: string }> = {
  bon: { label: "Bon de commande", hint: "Confirmation de commande, avec le bon en pièce jointe (PDF)" },
  programmation: { label: "Date de livraison", hint: "Annonce la date et l'heure prévues" },
  rappel: { label: "Rappel de livraison", hint: "À envoyer la veille ou le jour même" },
};

export const isEmailKind = (value: unknown): value is EmailKind => typeof value === "string" && value in EMAIL_KINDS;

const escape = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

interface Content {
  subject: string;
  title: string;
  /** Paragraphes du message (texte simple). */
  lines: string[];
  /** Encadré de détails : libellé → valeur. */
  facts: [string, string][];
  /** Bouton d'action (lien de signature du bon). */
  action?: { label: string; url: string; hint: string };
}

function content(kind: EmailKind, order: Order, settings: Settings, signUrl: string): Content {
  const pickup = isPickup(order);
  const balance = orderBalance(order);
  const company = settings.companyName;
  const first = order.customer.name.trim().split(/\s+/).pop() ?? "";
  const hello = `Bonjour${first ? ` ${order.customer.name.trim()}` : ""},`;
  // Livraison : jamais une heure précise, toujours un créneau de 2 heures (« 24 novembre 2026 entre 9h et 11h »).
  // Retrait au magasin : l'heure du rendez-vous. Sans heure : « … dans la matinée », « … dans l'après-midi », ou la date seule.
  const moment = order.time ? (pickup ? ` à ${hourLabel(order.time)}` : ` ${windowLabel(order.time)}`) : order.slot === "matin" ? " dans la matinée" : order.slot === "apres-midi" ? " dans l'après-midi" : "";
  const when = order.scheduledDate ? `${dateLong(order.scheduledDate)}${moment}` : "";
  const mode = DELIVERY_MODES[order.delivery.mode].label;
  const articles = order.lines.map((l) => `${l.quantity} × ${l.name}`).join(", ");
  // Une partie est déjà partie (retrait direct au magasin, ou remise précédente) : la date ne concerne que le reste.
  const gone = order.status === "active" ? piecesText(order.lines, handedOf) : "";
  const goneWord = pickup ? "Déjà retiré" : order.lines.every((l) => takenAwayOf(l) === handedOf(l)) ? "Déjà emporté" : "Déjà remis";
  const rest: [string, string][] = gone
    ? [[pickup ? "À retirer" : "À livrer", piecesText(order.lines, (l) => l.quantity - handedOf(l))], [goneWord, gone]]
    : [["Articles", articles]];
  const money: [string, string][] = [
    ["Total TTC", eur(balance.total)],
    ...(balance.paid > 0 ? ([["Déjà réglé", eur(balance.paid)]] as [string, string][]) : []),
    ["Reste à payer", balance.settled ? "0,00 € · commande réglée" : eur(balance.rest)],
  ];
  const place: [string, string][] = pickup ? [["Lieu", "Au magasin"]] : [["Adresse", fullAddress(order) || "À préciser avec le magasin"], ["Formule", mode]];
  const contact = [settings.phone, settings.email].filter(Boolean).join(" · ");
  const question = contact ? `Pour toute question : ${contact}.` : "";

  // Le client est invité à signer tant que le bon actuel ne l'est pas (jamais signé, ou modifié depuis).
  const toSign = Boolean(signUrl) && !signatureMatches(order);

  switch (kind) {
    case "bon":
      return {
        subject: `Votre bon de commande ${order.number} – ${company}`,
        title: "Merci pour votre commande",
        lines: [
          hello,
          `Nous avons bien enregistré votre commande. Vous trouverez votre bon de commande en pièce jointe de ce message.`,
          toSign ? "Merci de le signer en ligne pour valider votre commande : cela ne prend qu'une minute, depuis votre téléphone ou votre ordinateur." : "",
          question,
        ],
        action: toSign ? { label: "Signer mon bon de commande", url: signUrl, hint: "Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :" } : undefined,
        facts: [["Commande", order.number], ["Articles", articles], ...place, ...(when ? ([[pickup ? "Retrait prévu" : "Livraison prévue", when]] as [string, string][]) : []), ...money],
      };
    case "programmation":
      return {
        subject: pickup ? `Votre retrait est prévu le ${when} – ${company}` : `Votre livraison est prévue le ${when} – ${company}`,
        title: pickup ? "Votre retrait est planifié" : "Votre livraison est programmée",
        lines: [
          hello,
          pickup ? `Votre commande ${order.number} sera prête au magasin le ${when}.` : `Votre commande ${order.number} vous sera livrée le ${when}.`,
          balance.settled ? "" : `Il restera ${eur(balance.rest)} à régler ${pickup ? "au retrait" : "à la livraison"} (${PAYMENT_SENTENCE}).`,
          `Si cette date ne vous convient pas, merci de nous prévenir au plus tôt. ${question}`.trim(),
        ],
        facts: [["Commande", order.number], [pickup ? "Retrait" : "Livraison", when], ...place, ...rest, ...money],
      };
    case "rappel":
      return {
        subject: pickup ? `Rappel : votre retrait du ${when} – ${company}` : `Rappel : votre livraison du ${when} – ${company}`,
        title: pickup ? "Rappel de votre retrait" : "Rappel de votre livraison",
        lines: [
          hello,
          pickup ? `Nous vous rappelons que votre commande ${order.number} vous attend au magasin le ${when}.` : `Nous vous rappelons que votre commande ${order.number} sera livrée le ${when}.`,
          pickup ? "" : "Merci de prévoir un accès dégagé et une personne présente à l'adresse de livraison.",
          balance.settled ? "" : `Montant à régler ${pickup ? "au retrait" : "à la livraison"} : ${eur(balance.rest)}.`,
          question,
        ],
        facts: [[pickup ? "Retrait" : "Livraison", when], ...place, ...rest, ...(balance.settled ? [] : ([["Reste à payer", eur(balance.rest)]] as [string, string][]))],
      };
  }
}

/** Construit l'objet, la version HTML et la version texte d'un message. */
export function buildEmail(kind: EmailKind, order: Order, settings: Settings, signUrl = ""): { subject: string; html: string; text: string } {
  const c = content(kind, order, settings, signUrl);
  const lines = c.lines.filter(Boolean);
  const accent = settings.accentColor;
  const footer = [settings.companyName, [settings.address, settings.postalCode, settings.city].filter(Boolean).join(" "), settings.phone, settings.email].filter(Boolean);

  const text = [c.title.toUpperCase(), "", ...lines.flatMap((l) => [l, ""]), ...(c.action ? [`${c.action.label} : ${c.action.url}`, ""] : []), ...c.facts.map(([k, v]) => `${k} : ${v}`), "", "—", ...footer].join("\n");

  const html = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(c.subject)}</title></head>
<body style="margin:0;padding:0;background:#f1f3f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;color:#0f172a;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f3f6;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;overflow:hidden;">
<tr><td style="background:${accent};padding:22px 28px;color:#ffffff;font-size:20px;font-weight:700;letter-spacing:.3px;">${escape(settings.companyName)}</td></tr>
<tr><td style="padding:28px 28px 8px;">
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#0f172a;">${escape(c.title)}</h1>
${lines.map((l) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#334155;">${escape(l)}</p>`).join("\n")}
${c.action ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 6px;"><tr><td style="background:${accent};border-radius:8px;"><a href="${escape(c.action.url)}" style="display:inline-block;padding:13px 22px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;">${escape(c.action.label)}</a></td></tr></table>
<p style="margin:0 0 12px;font-size:12px;line-height:1.5;color:#64748b;">${escape(c.action.hint)}<br><a href="${escape(c.action.url)}" style="color:#64748b;word-break:break-all;">${escape(c.action.url)}</a></p>` : ""}
</td></tr>
<tr><td style="padding:8px 28px 28px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
${c.facts.map(([k, v], i) => `<tr><td style="padding:10px 14px;font-size:13px;color:#64748b;white-space:nowrap;vertical-align:top;${i ? "border-top:1px solid #e2e8f0;" : ""}">${escape(k)}</td><td style="padding:10px 14px;font-size:14px;font-weight:600;color:#0f172a;text-align:right;${i ? "border-top:1px solid #e2e8f0;" : ""}">${escape(v)}</td></tr>`).join("\n")}
</table>
</td></tr>
<tr><td style="padding:18px 28px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.6;color:#64748b;">${footer.map(escape).join(" · ")}</td></tr>
</table>
</td></tr></table>
</body></html>`;

  return { subject: c.subject, html, text };
}
