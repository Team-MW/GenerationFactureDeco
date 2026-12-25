import CampaignBoard from "@/components/clients/CampaignBoard";
import { PageHeader } from "@/components/ui";
import { summarize } from "@/lib/campaigns/logic";
import { customerMap } from "@/lib/campaigns/map";
import { getCampaigns, getPlaces, getUnsubscribed } from "@/lib/campaigns/store";
import { buildCustomers, emailKey } from "@/lib/customers";
import { MAIL_CONFIGURED, mailStatus } from "@/lib/mail";
import { currentScope, loadDb } from "@/lib/orders/store";
import { getSav } from "@/lib/sav/store";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
// Un envoi par lot et la recherche des adresses de la carte peuvent durer quelques dizaines de secondes.
export const maxDuration = 60;
export const metadata = { title: "Campagnes e-mail" };

const parisDay = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(iso));

/** Campagnes e-mail (un message HTML envoyé à beaucoup de clients) et carte de la clientèle. Réservé à la Direction. */
export default async function CampaignsPage() {
  const [db, sav, campaigns, unsubscribed, places, settings, scope] = await Promise.all([loadDb(), getSav(), getCampaigns(), getUnsubscribed(), getPlaces(), getSettings(), currentScope()]);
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

  // Villes de la clientèle, de la plus représentée à la moins représentée (même écriture pour « TOULOUSE » et « Toulouse »).
  const cityKey = (city: string) => city.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const cities = new Map<string, { label: string; count: number }>();
  for (const c of customers) {
    const key = cityKey(c.city);
    if (!key) continue;
    const entry = cities.get(key) ?? { label: c.city.trim().toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase()), count: 0 };
    entry.count += 1;
    cities.set(key, entry);
  }

  const today = parisDay(new Date().toISOString());
  const map = customerMap(customers, db.orders, places);
  const status = mailStatus();
  return (
    <>
      <PageHeader title="Campagnes e-mail" subtitle="Envoyez un e-mail à tous vos clients, et voyez sur la carte où ils habitent" />
      <CampaignBoard
        company={settings.companyName}
        test={scope === "test"}
        mail={{ configured: MAIL_CONFIGURED, from: status.from, gmail: /gmail|google/i.test(status.host) }}
        recipients={recipients}
        withoutEmail={customers.length - customers.filter((c) => emailKey(c.email)).length}
        campaigns={campaigns.map((c) => summarize(c))}
        sentToday={campaigns.reduce((total, c) => total + c.recipients.filter((r) => r.s === 1 && r.at && parisDay(r.at) === today).length, 0)}
        map={{ points: map.points, missing: map.missing.length, unplaced: map.unplaced, total: map.total }}
        cities={[...cities.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "fr")).slice(0, 10)}
        shop={db.depot ? { lat: db.depot.lat, lon: db.depot.lon } : null}
      />
    </>
  );
}
