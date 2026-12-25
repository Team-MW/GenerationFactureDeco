import CampaignBoard from "@/components/clients/CampaignBoard";
import { PageHeader } from "@/components/ui";
import { summarize } from "@/lib/campaigns/logic";
import { getCampaigns, getUnsubscribed } from "@/lib/campaigns/store";
import { buildCustomers, emailKey } from "@/lib/customers";
import { MAIL_CONFIGURED, mailStatus } from "@/lib/mail";
import { currentScope, loadDb } from "@/lib/orders/store";
import { getSav } from "@/lib/sav/store";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
// Un envoi par lot peut durer quelques dizaines de secondes.
export const maxDuration = 60;
export const metadata = { title: "Campagnes e-mail" };

const parisDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(iso));

/** Campagnes e-mail : un message HTML envoyé à beaucoup de clients. Réservé à la Direction. (La carte des clients a sa page : /clients/carte.) */
export default async function CampaignsPage() {
  const [db, sav, campaigns, unsubscribed, settings, scope] = await Promise.all([loadDb(), getSav(), getCampaigns(), getUnsubscribed(), getSettings(), currentScope()]);
  const customers = buildCustomers(db.orders, sav.tickets);
  const refused = new Set(unsubscribed.map((u) => u.email));

  // Un destinataire par adresse e-mail (deux fiches avec la même adresse ne reçoivent qu'un message).
  const seen = new Set<string>();
  const recipients = customers.flatMap((c) => {
    const email = emailKey(c.email);
    if (!email || seen.has(email)) return [];
    seen.add(email);
    return [{ email, name: c.name, city: c.city, lastDate: c.lastDate, orders: c.orders.length, unsubscribed: refused.has(email) }];
  });

  const today = parisDay(new Date().toISOString());
  const status = mailStatus();
  return (
    <>
      <PageHeader title="Campagnes e-mail" subtitle="Envoyez un même e-mail à tous vos clients, en collant son code HTML" />
      <CampaignBoard
        company={settings.companyName}
        test={scope === "test"}
        mail={{ configured: MAIL_CONFIGURED, from: status.from, gmail: /gmail|google/i.test(status.host) }}
        recipients={recipients}
        withoutEmail={customers.length - customers.filter((c) => emailKey(c.email)).length}
        campaigns={campaigns.map((c) => summarize(c))}
        sentToday={campaigns.reduce((total, c) => total + c.recipients.filter((r) => r.s === 1 && r.at && parisDay(r.at) === today).length, 0)}
      />
    </>
  );
}
