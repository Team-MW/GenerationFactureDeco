import ContactsBoard from "@/components/contacts/ContactsBoard";
import SectionShell from "@/components/orders/SectionShell";
import { PageHeader } from "@/components/ui";
import { getContacts } from "@/lib/contacts";
import { getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";
export const metadata = { title: "Numéros utiles" };

/** Annuaire du magasin : l'équipe et les prestataires, à appeler d'un clic. */
export default async function ContactsPage() {
  const [settings, contacts] = await Promise.all([getSettings(), getContacts()]);
  return (
    <SectionShell companyName={settings.companyName} section="Numéros utiles" nav={[{ href: "/contacts", label: "Numéros utiles", short: "Numéros", icon: "phone", exact: true }]}>
      <PageHeader title="Numéros utiles" subtitle="L'équipe et les prestataires du magasin : un clic pour appeler" />
      <ContactsBoard contacts={contacts} />
    </SectionShell>
  );
}
