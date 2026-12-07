"use client";

import { Loader2, MessageCircle, PencilLine, Phone, Plus, Save, Search, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { deleteContact, saveContact, setContactGroup } from "@/app/contacts/actions";
import type { Contact } from "@/lib/contacts";
import { confirmDialog } from "../ConfirmDialog";
import { PhoneInput } from "../ContactInputs";
import { useAction } from "../orders/OrderActions";
import { EmptyState, inputClass } from "../orders/bits";
import { Card, buttonPrimary, buttonSecondary } from "../ui";

/** Titres proposés d'office, dans l'ordre d'affichage. On peut en taper d'autres : ils s'ajoutent à la suite. */
const CONTACT_GROUPS = ["Direction", "Administration", "Bazar", "Meuble", "Livreurs", "Alternants", "Stagiaires", "Prestataires"];
const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const labelClass = "mb-1 block text-xs font-medium text-slate-700";
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]?.toUpperCase() ?? "").join("");
/** Numéro au format international pour WhatsApp : « 06 12 34 56 78 » → « 33612345678 ». */
const whatsapp = (phone: string) => (phone.startsWith("+") ? phone.slice(1) : `33${phone.replace(/\D/g, "").slice(1)}`);

function ContactForm({ contact, groups, defaultGroup = "", onClose }: { contact?: Contact; groups: string[]; defaultGroup?: string; onClose: () => void }) {
  const { pending, run } = useAction();
  const [name, setName] = useState(contact?.name ?? "");
  const [role, setRole] = useState(contact?.role ?? "");
  const [phone, setPhone] = useState(contact?.phone ?? "");
  const [note, setNote] = useState(contact?.note ?? "");
  const [group, setGroup] = useState(contact?.group ?? defaultGroup);
  return (
    <form
      className="border-b border-slate-100 bg-slate-50 p-4 sm:p-5"
      onSubmit={(event) => {
        event.preventDefault();
        run(async () => {
          const result = await saveContact({ id: contact?.id, name, role, phone, note, group });
          if (result.ok) onClose();
          return result;
        }, contact ? "Contact modifié" : "Contact ajouté");
      }}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-900">{contact ? `Modifier ${contact.name}` : "Nouveau numéro utile"}</h2>
        <button type="button" onClick={onClose} aria-label="Fermer le formulaire" className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-200">
          <X size={16} />
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label>
          <span className={labelClass}>Nom et prénom</span>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required autoFocus={!contact} />
        </label>
        <label>
          <span className={labelClass}>Titre (où le ranger)</span>
          <input className={inputClass} aria-label="Titre" list="contacts-titres" placeholder="Bazar, Livreurs…" maxLength={40} value={group} onChange={(e) => setGroup(e.target.value)} />
          <datalist id="contacts-titres">
            {groups.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </label>
        <label>
          <span className={labelClass}>Rôle (facultatif)</span>
          <input className={inputClass} placeholder="Ex. : livreur, vendeuse, plombier" value={role} onChange={(e) => setRole(e.target.value)} />
        </label>
        <label>
          <span className={labelClass}>Téléphone</span>
          <PhoneInput className={inputClass} value={phone} onChange={setPhone} />
        </label>
        <label>
          <span className={labelClass}>Note (facultatif)</span>
          <input className={inputClass} placeholder="Horaires, précision…" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className={buttonSecondary}>
          Annuler
        </button>
        <button type="submit" disabled={pending} className={buttonPrimary}>
          {pending ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Enregistrer
        </button>
      </div>
    </form>
  );
}

function ContactCard({ contact, groups }: { contact: Contact; groups: string[] }) {
  const { pending, run } = useAction();
  const [editing, setEditing] = useState(false);
  if (editing) {
    return (
      <Card className="overflow-hidden sm:col-span-2 xl:col-span-3">
        <ContactForm contact={contact} groups={groups} onClose={() => setEditing(false)} />
      </Card>
    );
  }
  return (
    <Card className="flex flex-col p-4">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-black text-sm font-semibold text-white">{initials(contact.name)}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-base font-semibold text-slate-900">{contact.name}</div>
          {contact.role ? <div className="truncate text-xs font-medium uppercase tracking-wide text-slate-500">{contact.role}</div> : null}
          {contact.phone ? <div className="tabular mt-1 text-lg font-semibold text-slate-900">{contact.phone}</div> : <div className="mt-1 inline-flex rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">Numéro à compléter</div>}
          {contact.note ? <p className="mt-0.5 text-xs text-slate-500">{contact.note}</p> : null}
        </div>
        <div className="flex shrink-0 gap-1">
          <button type="button" onClick={() => setEditing(true)} aria-label={`Modifier ${contact.name}`} className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <PencilLine size={15} />
          </button>
          <button
            type="button"
            disabled={pending}
            aria-label={`Supprimer ${contact.name}`}
            onClick={async () => {
              if (await confirmDialog({ title: `Supprimer ${contact.name} ?`, message: "Son numéro sera retiré de la liste.", confirmLabel: "Supprimer", tone: "danger" })) run(() => deleteContact(contact.id), "Contact supprimé");
            }}
            className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700"
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>
      {contact.group ? null : (
        <select
          data-ranger
          aria-label={`Ranger ${contact.name} sous un titre`}
          disabled={pending}
          value=""
          onChange={(e) => {
            const group = e.target.value;
            if (group) run(() => setContactGroup(contact.id, group), `${contact.name} rangé(e) dans « ${group} »`);
          }}
          className="mt-3 w-full rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900"
        >
          <option value="">Ranger sous un titre…</option>
          {groups.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      )}
      {contact.phone ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <a href={`tel:${contact.phone.replace(/\s/g, "")}`} className={`${buttonPrimary} justify-center py-2.5`}>
            <Phone size={16} /> Appeler
          </a>
          <a href={`https://wa.me/${whatsapp(contact.phone)}`} target="_blank" rel="noreferrer" className={`${buttonSecondary} justify-center`}>
            <MessageCircle size={16} /> WhatsApp
          </a>
        </div>
      ) : null}
    </Card>
  );
}

/** Annuaire : recherche, cartes à appeler d'un clic, ajout et modification. */
export default function ContactsBoard({ contacts }: { contacts: Contact[] }) {
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  // Les titres proposés d'office, puis ceux tapés à la main, sans doublon (« bazar » = « Bazar »).
  const groups = useMemo(() => {
    const seen = new Map(CONTACT_GROUPS.map((name) => [normalize(name), name]));
    for (const name of contacts.map((c) => c.group).filter(Boolean).sort((a, b) => a.localeCompare(b, "fr"))) if (!seen.has(normalize(name))) seen.set(normalize(name), name);
    return [...seen.values()];
  }, [contacts]);
  const list = useMemo(() => {
    const words = normalize(query.trim()).split(/\s+/).filter(Boolean);
    return contacts.filter((c) => words.every((word) => normalize(`${c.name} ${c.role} ${c.group} ${c.phone} ${c.phone.replace(/\s/g, "")} ${c.note}`).includes(word))).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  }, [contacts, query]);
  // Un bloc par titre ; les contacts pas encore rangés passent en premier pour qu'on pense à les ranger.
  const sections = useMemo(() => {
    const of = (name: string) => list.filter((c) => normalize(c.group) === normalize(name));
    return [{ title: "", items: list.filter((c) => !c.group) }, ...groups.map((title) => ({ title, items: of(title) }))].filter((section) => section.items.length > 0 && (!filter || (filter === "-" ? section.title === "" : section.title === filter)));
  }, [list, groups, filter]);
  const count = (title: string) => contacts.filter((c) => (title ? normalize(c.group) === normalize(title) : !c.group)).length;
  const pill = (active: boolean) => `rounded-full border px-3 py-1 text-xs font-medium transition ${active ? "border-black bg-black text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"}`;

  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 p-4 sm:px-5">
          <div className="relative min-w-[200px] flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className={`${inputClass} pl-9`} aria-label="Chercher un contact" placeholder="Chercher un nom, un rôle, un numéro…" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <span className="tabular text-xs text-slate-500">
            {contacts.length} numéro{contacts.length > 1 ? "s" : ""}
          </span>
          <button type="button" onClick={() => setCreating(true)} disabled={creating} className={`${buttonPrimary} shrink-0`}>
            <Plus size={16} /> Ajouter un numéro
          </button>
        </div>
        {creating ? (
          <div className="border-t border-slate-100">
            <ContactForm groups={groups} defaultGroup={filter && filter !== "-" ? filter : ""} onClose={() => setCreating(false)} />
          </div>
        ) : null}
        <div data-titres className="flex flex-wrap gap-2 border-t border-slate-100 px-4 py-3 sm:px-5">
          <button type="button" className={pill(filter === "")} onClick={() => setFilter("")}>
            Tous · {contacts.length}
          </button>
          {groups.filter((title) => count(title) > 0).map((title) => (
            <button key={title} type="button" className={pill(filter === title)} onClick={() => setFilter(filter === title ? "" : title)}>
              {title} · {count(title)}
            </button>
          ))}
          {count("") > 0 ? (
            <button type="button" className={pill(filter === "-")} onClick={() => setFilter(filter === "-" ? "" : "-")}>
              À ranger · {count("")}
            </button>
          ) : null}
        </div>
      </Card>

      {sections.length === 0 ? (
        <Card>
          <EmptyState icon={<Phone size={24} />} title={contacts.length === 0 ? "Aucun numéro enregistré" : "Aucun contact ne correspond"} text={contacts.length === 0 ? "Ajoutez les numéros de l'équipe et des prestataires : ils seront à portée de main pour tout le magasin." : "Essayez un autre nom ou effacez la recherche."} />
        </Card>
      ) : (
        sections.map((section) => (
          <section key={section.title || "-"} data-titre={section.title || "À ranger"}>
            <h2 className="mb-2 flex items-baseline gap-2 text-sm font-semibold uppercase tracking-wide text-slate-900">
              {section.title || "À ranger"}
              <span className="text-xs font-medium normal-case tracking-normal text-slate-500">
                {section.items.length} numéro{section.items.length > 1 ? "s" : ""}
                {section.title ? "" : " — choisissez un titre sur chaque fiche"}
              </span>
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {section.items.map((contact) => (
                <ContactCard key={contact.id} contact={contact} groups={groups} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
