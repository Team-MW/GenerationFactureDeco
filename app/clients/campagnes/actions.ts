"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { ACCESS_COOKIE, accessPassword, accessToken } from "@/lib/access";
import { BATCH_SIZE, HTML_MAX, looksLikeHtml, renderHtml, renderSubject, renderText, summarize, type Campaign, type CampaignSummary } from "@/lib/campaigns/logic";
import { customerMap, findPlace } from "@/lib/campaigns/map";
import { getCampaigns, getPlaces, getUnsubscribed, saveCampaign, savePlaces, setUnsubscribed, unsubscribeToken } from "@/lib/campaigns/store";
import { buildCustomers, emailKey } from "@/lib/customers";
import { MAIL_CONFIGURED, MailError, isEmail, sendMail } from "@/lib/mail";
import { siteUrl } from "@/lib/orders/signature";
import { currentScope, loadDb } from "@/lib/orders/store";
import type { Result } from "@/lib/orders/types";
import { currentAccess } from "@/lib/roles-server";
import { getSav } from "@/lib/sav/store";
import { getSettings } from "@/lib/settings";
import { StoreError } from "@/lib/supabase";

class UserError extends Error {}

/** Toutes les actions de cette page sont réservées à la Direction : un envoi en nombre ne se lance pas par erreur. */
async function run<T>(work: () => Promise<T>, refresh = true): Promise<Result<T>> {
  try {
    const password = accessPassword();
    if (password && (await cookies()).get(ACCESS_COOKIE)?.value !== (await accessToken(password))) return { ok: false, error: "Session expirée : reconnectez-vous." };
    if (!(await currentAccess()).all) return { ok: false, error: "Les campagnes e-mail sont réservées à la Direction." };
    const data = await work();
    if (refresh) revalidatePath("/clients/campagnes");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof UserError || error instanceof StoreError || error instanceof MailError) return { ok: false, error: error.message };
    console.error("[campagnes]", error);
    return { ok: false, error: "Une erreur est survenue. Réessayez." };
  }
}

function checkMessage(subject: string, html: string) {
  if (!String(subject ?? "").trim()) throw new UserError("Écrivez l'objet de l'e-mail.");
  if (String(subject).length > 200) throw new UserError("L'objet est trop long (200 caractères au plus).");
  if (!String(html ?? "").trim()) throw new UserError("Collez le code HTML de l'e-mail.");
  if (!looksLikeHtml(html)) throw new UserError("Ce texte ne ressemble pas à du code HTML : il doit contenir des balises (<html>, <table>, <p>…).");
  if (html.length > HTML_MAX) throw new UserError("Ce code HTML est trop lourd (400 Ko au plus). Mettez les images en ligne et gardez seulement leur adresse dans le code.");
}

/** Envoie un message à une adresse. En mode test, rien ne part : l'envoi est seulement simulé. */
async function deliver(message: { subject: string; html: string }, to: { email: string; name: string }, context: { site: string; company: string; test: boolean; prefix?: string }) {
  const unsubscribeUrl = `${context.site}/desinscription/${unsubscribeToken(to.email)}`;
  const mail = {
    to: to.email,
    subject: `${context.prefix ?? ""}${renderSubject(message.subject, to.name)}`,
    html: renderHtml(message.html, { name: to.name, unsubscribeUrl, company: context.company }),
    text: renderText(message.html, { name: to.name, unsubscribeUrl }),
    headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` },
    bulk: true,
  };
  if (context.test) return void (await new Promise((resolve) => setTimeout(resolve, 40)));
  await sendMail(mail);
}

const context = async () => ({ site: await siteUrl(), company: (await getSettings()).companyName, test: (await currentScope()) === "test" });

/** Envoie le message à une seule adresse, pour le relire dans une vraie messagerie avant l'envoi à tous. */
export async function sendCampaignTest(subject: string, html: string, to: string) {
  return run(async () => {
    checkMessage(subject, html);
    const email = String(to ?? "").trim();
    if (!isEmail(email)) throw new UserError("Adresse e-mail d'essai invalide.");
    const ctx = await context();
    if (!ctx.test && !MAIL_CONFIGURED) throw new UserError("L'envoi d'e-mails n'est pas configuré (voir Paramètres).");
    await deliver({ subject, html }, { email, name: "Prénom Nom" }, { ...ctx, prefix: "[Essai] " });
    return { simulated: ctx.test };
  }, false);
}

/** Crée la campagne : la liste des destinataires est refaite côté serveur (clients avec e-mail, non désinscrits). */
export async function startCampaign(subject: string, html: string, emails: string[]) {
  return run(async () => {
    checkMessage(subject, html);
    const ctx = await context();
    if (!ctx.test && !MAIL_CONFIGURED) throw new UserError("L'envoi d'e-mails n'est pas configuré (voir Paramètres).");
    const wanted = new Set((Array.isArray(emails) ? emails : []).slice(0, 20000).map((e) => emailKey(String(e))).filter(Boolean));
    const [db, sav, unsubscribed] = await Promise.all([loadDb(), getSav(), getUnsubscribed()]);
    const refused = new Set(unsubscribed.map((u) => u.email));
    const seen = new Set<string>();
    const recipients: Campaign["recipients"] = [];
    for (const customer of buildCustomers(db.orders, sav.tickets)) {
      const email = emailKey(customer.email);
      if (!email || !wanted.has(email) || refused.has(email) || seen.has(email)) continue;
      seen.add(email);
      recipients.push({ email, name: customer.name, s: 0 });
    }
    if (recipients.length === 0) throw new UserError("Aucun destinataire : cochez au moins un client qui a une adresse e-mail.");
    const campaign: Campaign = { id: randomUUID().replace(/-/g, "").slice(0, 16), subject: subject.trim(), html, createdAt: new Date().toISOString(), recipients };
    await saveCampaign(campaign);
    return summarize(campaign);
  });
}

/**
 * Envoie les e-mails suivants d'une campagne (quelques-uns par appel : l'écran rappelle jusqu'à la fin).
 * Chaque envoi est noté aussitôt : une campagne interrompue reprend où elle s'était arrêtée, sans doublon.
 */
export async function sendCampaignBatch(campaignId: string): Promise<Result<CampaignSummary>> {
  return run(async () => {
    const campaign = (await getCampaigns()).find((c) => c.id === campaignId);
    if (!campaign) throw new UserError("Campagne introuvable.");
    if ((campaign.busyUntil ?? 0) > Date.now()) return summarize(campaign);
    if (!campaign.html) throw new UserError("Le message de cette ancienne campagne n'est plus conservé.");
    const ctx = await context();
    // Les clients désinscrits depuis la création de la campagne ne reçoivent rien.
    const refused = new Set((await getUnsubscribed()).map((u) => u.email));
    for (const r of campaign.recipients) if (r.s === 0 && refused.has(r.email)) Object.assign(r, { s: 2, e: "Client désinscrit" });
    const batch = campaign.recipients.filter((r) => r.s === 0).slice(0, BATCH_SIZE);
    if (batch.length === 0) {
      campaign.paused = "";
      await saveCampaign(campaign);
      return summarize(campaign);
    }
    campaign.paused = "";
    campaign.busyUntil = Date.now() + 60_000;
    await saveCampaign(campaign);
    try {
      for (const recipient of batch) {
        try {
          await deliver(campaign, recipient, ctx);
          Object.assign(recipient, { s: 1, at: new Date().toISOString() });
        } catch (error) {
          // Une adresse refusée n'arrête pas les autres ; une panne ou une limite arrête tout (rien n'est perdu).
          if (error instanceof MailError && error.kind === "recipient") Object.assign(recipient, { s: 2, e: "Adresse refusée par le serveur d'e-mail" });
          else {
            campaign.paused = error instanceof MailError ? error.message : "L'envoi s'est interrompu. Reprenez-le dans un instant.";
            if (!(error instanceof MailError)) console.error("[campagnes]", error);
            break;
          }
        }
      }
    } finally {
      campaign.busyUntil = 0;
      await saveCampaign(campaign);
    }
    return summarize(campaign);
  }, false);
}

/** Code HTML d'une campagne passée, pour le réutiliser. */
export async function campaignMessage(campaignId: string) {
  return run(async () => {
    const campaign = (await getCampaigns()).find((c) => c.id === campaignId);
    if (!campaign?.html) throw new UserError("Le message de cette campagne n'est plus conservé.");
    return { subject: campaign.subject, html: campaign.html };
  }, false);
}

/** Remet un client dans les envois (désinscription faite par erreur) ou l'en retire à sa demande. */
export async function setCustomerUnsubscribed(email: string, unsubscribed: boolean) {
  return run(async () => {
    if (!emailKey(String(email ?? ""))) throw new UserError("Adresse e-mail invalide.");
    await setUnsubscribed(email, unsubscribed);
    return undefined;
  });
}

/**
 * Carte de la clientèle : cherche la position des adresses pas encore placées (quelques dizaines par appel).
 * Renvoie ce qu'il reste à chercher ; l'écran rappelle jusqu'à zéro.
 */
export async function placeCustomers() {
  return run(async () => {
    const [db, sav, places] = await Promise.all([loadDb(), getSav(), getPlaces()]);
    const { missing } = customerMap(buildCustomers(db.orders, sav.tickets), db.orders, places);
    const batch = missing.slice(0, 24);
    let found = 0;
    // Six recherches à la fois : rapide, sans surcharger le service d'adresses.
    for (let i = 0; i < batch.length; i += 6) {
      const results = await Promise.all(batch.slice(i, i + 6).map((wanted) => findPlace(wanted).then((place) => ({ wanted, place, ok: true as const }), () => ({ wanted, place: null, ok: false as const }))));
      for (const result of results) {
        if (!result.ok) continue; // service injoignable : on réessaiera
        places[result.wanted.key] = result.place;
        found += 1;
      }
    }
    if (found) await savePlaces(places);
    return { remaining: missing.length - found, progressed: found > 0 };
  });
}
