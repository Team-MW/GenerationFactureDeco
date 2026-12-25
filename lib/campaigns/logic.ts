/**
 * Campagnes e-mail : envoi d'un même message (code HTML collé) à beaucoup de clients.
 *
 * Ce fichier ne contient que des règles, sans dépendance : il sert au serveur (envoi) et à l'écran (aperçu),
 * pour que l'aperçu montre exactement ce qui partira.
 *
 * Dans le code HTML et dans l'objet :
 *   {{nom}}             → nom du client ;
 *   {{desinscription}}  → adresse du lien de désinscription (facultatif : sans lui, un pied de page est ajouté d'office).
 */

/** Taille maximale du code HTML collé (caractères). Un e-mail soigné pèse 30 à 150 Ko ; au-delà, les messageries le coupent. */
export const HTML_MAX = 400_000;
/** E-mails envoyés par appel au serveur : peu, pour qu'un appel reste court et que la progression s'affiche. */
export const BATCH_SIZE = 5;
/** Campagnes gardées dans l'historique ; le code HTML n'est conservé que pour les plus récentes. */
export const KEPT = 20;
export const KEPT_WITH_HTML = 4;

export interface CampaignRecipient {
  email: string;
  name: string;
  /** 0 = à envoyer, 1 = envoyé, 2 = non envoyé (adresse refusée, client désinscrit). */
  s: 0 | 1 | 2;
  /** Pourquoi il n'est pas parti. */
  e?: string;
  /** Date de l'envoi. */
  at?: string;
}

export interface Campaign {
  id: string;
  subject: string;
  /** Code HTML du message ; vidé pour les anciennes campagnes terminées. */
  html: string;
  createdAt: string;
  recipients: CampaignRecipient[];
  /** Envoi arrêté par le serveur d'e-mail (limite atteinte, panne) : le message à afficher. Vide = rien à signaler. */
  paused?: string;
  /** Un envoi de ce lot est en cours jusqu'à cette heure (ms) : évite que deux onglets envoient les mêmes e-mails. */
  busyUntil?: number;
}

/** Ce que l'écran a besoin de savoir d'une campagne (jamais la liste complète des adresses). */
export interface CampaignSummary {
  id: string;
  subject: string;
  createdAt: string;
  total: number;
  sent: number;
  failed: number;
  pending: number;
  paused: string;
  busy: boolean;
  hasHtml: boolean;
  failures: { email: string; name: string; error: string }[];
}

export function summarize(campaign: Campaign, now = Date.now()): CampaignSummary {
  const count = (s: 0 | 1 | 2) => campaign.recipients.filter((r) => r.s === s).length;
  return {
    id: campaign.id,
    subject: campaign.subject,
    createdAt: campaign.createdAt,
    total: campaign.recipients.length,
    sent: count(1),
    failed: count(2),
    pending: count(0),
    paused: campaign.paused ?? "",
    busy: (campaign.busyUntil ?? 0) > now,
    hasHtml: Boolean(campaign.html),
    failures: campaign.recipients.filter((r) => r.s === 2).slice(0, 100).map((r) => ({ email: r.email, name: r.name, error: r.e ?? "Non envoyé" })),
  };
}

/** Garde les campagnes les plus récentes, et le code HTML des dernières et de celles qui ne sont pas finies. */
export function prune(list: Campaign[]): Campaign[] {
  const sorted = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, KEPT);
  return sorted.map((campaign, index) => (index < KEPT_WITH_HTML || campaign.recipients.some((r) => r.s === 0) ? campaign : { ...campaign, html: "" }));
}

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Objet du message pour ce client. */
export const renderSubject = (subject: string, name: string) => subject.replace(/\{\{\s*nom\s*\}\}/gi, name).replace(/\s+/g, " ").trim();

/** Pied de page ajouté d'office quand le message n'a pas son propre lien de désinscription. */
const footer = (company: string, url: string) =>
  `<div style="max-width:600px;margin:24px auto 0;padding:16px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#64748b;text-align:center">Vous recevez cet e-mail car vous êtes client de ${escapeHtml(company)}.<br><a href="${escapeHtml(url)}" style="color:#64748b;text-decoration:underline">Se désinscrire</a></div>`;

/** Le message tel qu'il part chez ce client : nom remplacé, lien de désinscription en place. */
export function renderHtml(html: string, { name, unsubscribeUrl, company }: { name: string; unsubscribeUrl: string; company: string }): string {
  const ownLink = /\{\{\s*desinscription\s*\}\}/i.test(html);
  let out = html.replace(/\{\{\s*nom\s*\}\}/gi, escapeHtml(name)).replace(/\{\{\s*desinscription\s*\}\}/gi, escapeHtml(unsubscribeUrl));
  if (!ownLink) {
    const at = out.toLowerCase().lastIndexOf("</body>");
    out = at >= 0 ? `${out.slice(0, at)}${footer(company, unsubscribeUrl)}${out.slice(at)}` : `${out}${footer(company, unsubscribeUrl)}`;
  }
  return out;
}

/** Version « texte seul » du message, pour les messageries qui n'affichent pas le HTML. */
export function renderText(html: string, { name, unsubscribeUrl }: { name: string; unsubscribeUrl: string }): string {
  const text = html
    .replace(/<(style|script|head|title)[\s\S]*?<\/\1>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|h[1-6]|li|table)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/\{\{\s*nom\s*\}\}/gi, name)
    .replace(/\{\{\s*desinscription\s*\}\}/gi, unsubscribeUrl)
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&rsquo;/g, "'")
    .replace(/&euro;/g, "€")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return `${text}\n\nSe désinscrire : ${unsubscribeUrl}`;
}

/** Le code collé ressemble-t-il à du HTML ? (au moins une balise) */
export const looksLikeHtml = (html: string) => /<[a-z][\s\S]*>/i.test(html);
