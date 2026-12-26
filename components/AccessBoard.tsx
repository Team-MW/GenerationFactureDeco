"use client";

import { Check, Copy, Loader2, Lock, Minus, RefreshCw, Trash2, UserPlus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createUserAccount, deleteUserAccount, setUserAccess } from "@/app/parametres/acces/actions";
import { linkAccounts } from "@/app/pointage/actions";
import { toast } from "@/lib/client";
import { PROFILES, SECTIONS, profileOf, writeAccess, type Access, type SectionKey } from "@/lib/roles";
import { confirmDialog } from "./ConfirmDialog";
import { inputClass } from "./orders/bits";
import { buttonPrimary, buttonSecondary } from "./ui";

export interface Person {
  id: string;
  name: string;
  email: string;
  access: Access;
  /** Dernière connexion (millisecondes), null si le compte ne s'est jamais connecté. */
  lastSignInAt: number | null;
  /** Le compte de la personne qui regarde la page. */
  me: boolean;
  /** Clé du compte dans le pointage et le planning (son adresse, en minuscules). */
  who: string;
  /** Sa fiche du planning : celle dont il voit les horaires dans « Mon planning ». null : planning illisible. */
  sheet: Sheet | null;
}

/**
 * La fiche du planning d'un compte. `by` : "direction" = choisie ici ; "prenom" = reconnue toute seule d'après le
 * prénom du compte ; "exclu" = noté « pas au planning » ; "aucun" = à choisir.
 */
export interface Sheet {
  id: number;
  by: "direction" | "prenom" | "exclu" | "aucun";
  name: string;
}
type Team = { id: number; name: string }[] | null;

const frDay = (ms: number) => new Date(ms).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" });

/**
 * Colonnes du tableau, des espaces de tous les jours aux plus réservés. "contacts" et "parametres" ne se cochent pas :
 * les numéros utiles sont ouverts à tous, les Paramètres vont avec le profil Direction.
 */
const COLUMNS: (SectionKey | "contacts" | "parametres")[] = ["commandes", "clients", "sav", "contacts", "livreur", "magasinier", "stock", "chiffre-affaire", "planning", "magasin", "lenbox", "parametres"];
const SHORT: Record<string, string> = { commandes: "Commandes", "chiffre-affaire": "Chiffre d'affaires", magasin: "Magasin 3D", planning: "Planning", lenbox: "Lenbox", contacts: "Numéros utiles", parametres: "Paramètres" };
const labelOf = (key: string) => SHORT[key] ?? SECTIONS.find((s) => s.key === key)?.label ?? key;
const hintOf = (key: string) =>
  key === "contacts" ? "Ouverts à tous les comptes, sans réglage" : key === "parametres" ? "Paramètres et réglage des accès : seulement avec le profil Direction" : (SECTIONS.find((s) => s.key === key)?.hint ?? "");

const cell = "px-1 py-2 text-center";
const mark = "mx-auto grid h-8 w-8 place-items-center rounded-lg";

/** Une case non modifiable : coche grise (ouvert d'office) ou tiret. */
function Fixed({ on, title }: { on: boolean; title: string }) {
  return (
    <span title={title} className={`${mark} ${on ? "bg-emerald-50 text-emerald-600" : "text-slate-300"}`}>
      {on ? <Check size={16} /> : <Minus size={14} />}
    </span>
  );
}

function Row({ person, team }: { person: Person; team: Team }) {
  const router = useRouter();
  const [access, setAccess] = useState(person.access);
  const [pending, start] = useTransition();
  // Fiche du planning : "auto" = rien de choisi (le prénom décide s'il n'y a aucun doute), "0" = pas au planning.
  const sheet = person.sheet;
  const savedSheet = !sheet ? "auto" : sheet.by === "direction" ? String(sheet.id) : sheet.by === "exclu" ? "0" : "auto";
  const [pickedSheet, setPickedSheet] = useState<string | null>(null);
  const sheetValue = pickedSheet ?? savedSheet;
  const saveSheet = (value: string) => {
    setPickedSheet(value);
    start(async () => {
      const result = await linkAccounts([{ who: person.who, employeeId: value === "auto" ? -1 : Number(value) }]);
      if (!result.ok) {
        setPickedSheet(null);
        return void toast(result.error, "error");
      }
      toast(value === "auto" ? `Fiche du planning de ${person.name} : remise sur « automatique »` : value === "0" ? `${person.name} : noté « pas au planning »` : `${person.name} verra le planning de ${team?.find((one) => String(one.id) === value)?.name ?? "cette personne"}`);
      router.refresh();
    });
  };
  const [removed, setRemoved] = useState(false);
  const profile = profileOf(access);

  // Chaque clic est enregistré tout de suite ; en cas d'échec, la case revient à ce qui est vraiment enregistré.
  const save = (next: Access) => {
    const before = access;
    setAccess(next);
    start(async () => {
      const result = await setUserAccess(person.id, writeAccess(next));
      if (!result.ok) {
        setAccess(before);
        return void toast(result.error, "error");
      }
      toast(`Accès de ${person.name} enregistré`);
      router.refresh();
    });
  };
  const toggle = (key: SectionKey) => save({ all: false, sections: access.sections.includes(key) ? access.sections.filter((k) => k !== key) : [...access.sections, key] });

  // Suppression du compte : définitive, donc toujours confirmée avant.
  const remove = async () => {
    const sure = await confirmDialog({
      title: `Supprimer l'accès de ${person.name} ?`,
      message: `${person.name} (${person.email}) ne pourra plus du tout se connecter au logiciel.\n\nC'est définitif : pour lui redonner un accès, il faudra lui recréer un compte.`,
      confirmLabel: "Supprimer l'accès",
      tone: "danger",
    });
    if (!sure) return;
    start(async () => {
      const result = await deleteUserAccount(person.id);
      if (!result.ok) return void toast(result.error, "error");
      setRemoved(true);
      toast(`Accès de ${person.name} supprimé`);
      router.refresh();
    });
  };

  if (removed) return null;
  return (
    <tr data-compte={person.name} className={`border-t border-slate-100 ${access.all ? "bg-emerald-50/30" : "hover:bg-slate-50/70"}`}>
      <th scope="row" className="sticky left-0 z-[1] bg-white px-3 py-2 text-left font-normal shadow-[1px_0_0_#e2e8f0]">
        <div className="flex items-center gap-2">
          <span className="whitespace-nowrap text-sm font-semibold text-slate-900">{person.name}</span>
          {person.me ? <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[10px] font-medium text-white">Vous</span> : null}
          {pending ? <Loader2 size={14} className="animate-spin text-slate-400" /> : null}
        </div>
        <div className="max-w-[13rem] truncate text-xs text-slate-500" title={person.email}>
          {person.email}
        </div>
        <div className="text-[11px] text-slate-400">{person.lastSignInAt ? `Connecté le ${frDay(person.lastSignInAt)}` : "Jamais connecté"}</div>
      </th>
      <td className="px-2 py-2">
        <select
          aria-label={`Profil de ${person.name}`}
          title={person.me ? "Votre propre compte reste en Direction : un autre compte Direction peut le changer" : undefined}
          className={`${inputClass} min-w-[10.5rem] py-1.5`}
          disabled={pending || person.me}
          value={profile}
          onChange={(event) => {
            const chosen = PROFILES.find((p) => p.key === event.target.value);
            if (chosen) save(chosen.access);
          }}
        >
          {PROFILES.map((p) => (
            <option key={p.key} value={p.key}>
              {p.label}
            </option>
          ))}
          {profile === "perso" ? <option value="perso">Sur mesure</option> : null}
        </select>
      </td>
      {team && sheet ? (
        <td className="px-2 py-2">
          <select
            data-fiche-planning={sheetValue}
            aria-label={`Fiche du planning de ${person.name}`}
            title="Les horaires que cette personne voit dans « Mon planning »"
            className={`${inputClass} min-w-[11rem] py-1.5 ${sheetValue === "auto" && sheet.by !== "prenom" && !access.all ? "border-amber-300 bg-amber-50 text-amber-900" : ""}`}
            disabled={pending || !person.who}
            value={sheetValue}
            onChange={(event) => saveSheet(event.target.value)}
          >
            <option value="auto">{sheet.by === "prenom" && sheet.name ? `${sheet.name} (d'après le prénom)` : "À choisir"}</option>
            {team.map((one) => (
              <option key={one.id} value={one.id}>
                {one.name}
              </option>
            ))}
            {/* Fiche choisie puis retirée de la liste (personne désactivée) : elle reste lisible. */}
            {sheet.by === "direction" && !team.some((one) => one.id === sheet.id) ? <option value={sheet.id}>{sheet.name || "Fiche retirée du planning"}</option> : null}
            <option value="0">Pas au planning</option>
          </select>
        </td>
      ) : null}
      {COLUMNS.map((key) => {
        if (key === "contacts")
          return (
            <td key={key} className={cell}>
              <Fixed on title="Ouverts à tous les comptes" />
            </td>
          );
        if (key === "parametres")
          return (
            <td key={key} className={cell}>
              <Fixed on={access.all} title={access.all ? "Direction : Paramètres et réglage des accès" : "Seulement avec le profil Direction"} />
            </td>
          );
        if (access.all)
          return (
            <td key={key} className={cell}>
              <Fixed on title="Direction : tout est ouvert. Changez le profil pour choisir espace par espace." />
            </td>
          );
        const on = access.sections.includes(key);
        return (
          <td key={key} className={cell}>
            <button
              type="button"
              data-case={key}
              aria-pressed={on}
              aria-label={`${labelOf(key)} pour ${person.name} : ${on ? "ouvert, cliquer pour retirer" : "fermé, cliquer pour donner"}`}
              title={on ? "Cliquer pour retirer" : "Cliquer pour donner"}
              disabled={pending}
              onClick={() => toggle(key)}
              className={`${mark} border transition disabled:opacity-60 ${on ? "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700" : "border-slate-200 bg-white text-slate-300 hover:border-slate-400 hover:text-slate-500"}`}
            >
              {on ? <Check size={16} /> : <Minus size={14} />}
            </button>
          </td>
        );
      })}
      <td className="px-1 py-2 text-center">
        {person.me ? null : (
          <button
            type="button"
            data-supprimer
            aria-label={`Supprimer l'accès de ${person.name}`}
            title="Supprimer l'accès : la personne ne pourra plus se connecter"
            disabled={pending}
            onClick={remove}
            className="mx-auto grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-60"
          >
            <Trash2 size={15} />
          </button>
        )}
      </td>
    </tr>
  );
}

/** Mot de passe facile à dicter : 4 groupes de 4 caractères, sans les caractères qui se confondent (0/O, 1/l/I). */
function newPassword(): string {
  const letters = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const random = crypto.getRandomValues(new Uint32Array(16));
  return [0, 4, 8, 12].map((from) => Array.from(random.slice(from, from + 4), (n) => letters[n % letters.length]).join("")).join("-");
}

const label = "mb-1 block text-xs font-medium text-slate-600";

/** Ajouter une personne : prénom, e-mail, mot de passe et profil. Le compte est créé tout de suite. */
function AddPerson() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profile, setProfile] = useState("aucun");
  const [pending, start] = useTransition();
  /** Compte qui vient d'être créé : ses identifiants restent affichés pour être transmis à la personne. */
  const [created, setCreated] = useState<{ name: string; email: string; password: string } | null>(null);

  const show = () => {
    setCreated(null);
    setPassword(newPassword());
    setOpen(true);
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    start(async () => {
      const result = await createUserAccount({ name, email, password, profile });
      if (!result.ok) return void toast(result.error, "error");
      setCreated({ name: name.trim(), email: email.trim().toLowerCase(), password });
      setOpen(false);
      setName("");
      setEmail("");
      setPassword("");
      setProfile("aucun");
      toast(`Accès de ${name.trim()} créé`);
      router.refresh();
    });
  };
  const copy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(`Logiciel DECOSHOP\nE-mail : ${created.email}\nMot de passe : ${created.password}`);
      toast("Identifiants copiés");
    } catch {
      toast("La copie n'a pas marché : notez les identifiants à la main.", "error");
    }
  };

  return (
    <div className="space-y-3">
      {created ? (
        <div data-compte-cree role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
          <div className="flex items-start justify-between gap-3">
            <p className="font-semibold">Accès de {created.name} créé. Donnez-lui ces identifiants :</p>
            <button type="button" onClick={() => setCreated(null)} aria-label="Fermer" className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-emerald-700 hover:bg-emerald-100">
              <X size={15} />
            </button>
          </div>
          <dl className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-[auto_1fr]">
            <dt className="text-emerald-800">E-mail</dt>
            <dd className="break-all font-medium">{created.email}</dd>
            <dt className="text-emerald-800">Mot de passe</dt>
            <dd className="break-all font-mono font-medium">{created.password}</dd>
          </dl>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="button" onClick={copy} className={buttonSecondary}>
              <Copy size={15} /> Copier les identifiants
            </button>
            <span className="text-xs text-emerald-800">Le mot de passe ne sera plus affiché ensuite : notez-le maintenant.</span>
          </div>
        </div>
      ) : null}

      {open ? (
        <form data-ajout-personne onSubmit={submit} className="rounded-xl border border-slate-200 bg-white px-4 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900">Ajouter une personne</h2>
            <button type="button" onClick={() => setOpen(false)} aria-label="Fermer" className="grid h-7 w-7 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700">
              <X size={15} />
            </button>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div>
              <label htmlFor="ajout-nom" className={label}>
                Prénom (et nom)
              </label>
              <input id="ajout-nom" className={inputClass} value={name} onChange={(event) => setName(event.target.value)} maxLength={60} required autoFocus autoComplete="off" placeholder="Ex. Karim" />
            </div>
            <div>
              <label htmlFor="ajout-email" className={label}>
                Adresse e-mail
              </label>
              <input id="ajout-email" type="email" className={inputClass} value={email} onChange={(event) => setEmail(event.target.value)} maxLength={120} required autoComplete="off" placeholder="prenom@exemple.fr" />
            </div>
            <div>
              <label htmlFor="ajout-passe" className={label}>
                Mot de passe (15 caractères au moins)
              </label>
              <div className="flex gap-2">
                <input id="ajout-passe" className={`${inputClass} font-mono`} value={password} onChange={(event) => setPassword(event.target.value)} minLength={15} maxLength={72} required autoComplete="off" spellCheck={false} />
                <button type="button" onClick={() => setPassword(newPassword())} title="Proposer un autre mot de passe" aria-label="Générer un autre mot de passe" className="grid h-[38px] w-[38px] shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50">
                  <RefreshCw size={15} />
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="ajout-profil" className={label}>
                Profil
              </label>
              <select id="ajout-profil" className={inputClass} value={profile} onChange={(event) => setProfile(event.target.value)}>
                {PROFILES.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button type="submit" disabled={pending} className={buttonPrimary}>
              {pending ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />} Créer l&apos;accès
            </button>
            <button type="button" onClick={() => setOpen(false)} disabled={pending} className={buttonSecondary}>
              Annuler
            </button>
            <span className="text-xs text-slate-500">La personne se connectera avec cette adresse e-mail et ce mot de passe. Les cases se règlent ensuite dans le tableau.</span>
          </div>
        </form>
      ) : (
        <button type="button" data-ajouter-personne onClick={show} className={buttonPrimary}>
          <UserPlus size={15} /> Ajouter une personne
        </button>
      )}
    </div>
  );
}

/** Réglage des accès : un tableau « qui a accès à quoi », une ligne par compte, une case à cliquer par espace. */
export default function AccessBoard({ people, team }: { people: Person[]; team: Team }) {
  const direction = people.filter((p) => p.access.all).length;
  const none = people.filter((p) => !p.access.all && p.access.sections.length === 0).length;
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
        <p>
          <span className="font-medium text-slate-900">
            {people.length} compte{people.length > 1 ? "s" : ""}
          </span>{" "}
          · {direction} direction
          {none > 0 ? (
            <>
              {" "}
              · <span className="font-medium text-amber-800">{none} à régler (numéros utiles seulement)</span>
            </>
          ) : null}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Cliquez sur une case pour donner ou retirer un espace, ou choisissez un profil tout fait. C&apos;est enregistré tout de suite et appliqué en moins d&apos;une minute, sans que la personne ait à se reconnecter.
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="grid h-5 w-5 place-items-center rounded-md bg-emerald-600 text-white">
              <Check size={12} />
            </span>
            ouvert
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="grid h-5 w-5 place-items-center rounded-md border border-slate-200 bg-white text-slate-300">
              <Minus size={11} />
            </span>
            fermé
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Lock size={12} /> « Numéros utiles » : ouverts à tous · « Paramètres » : profil Direction seulement
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Trash2 size={12} /> supprimer l&apos;accès : la personne ne peut plus se connecter
          </span>
        </p>
      </div>

      <AddPerson />

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <table data-tableau-acces className="w-full min-w-[1220px] border-collapse text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              <th scope="col" className="sticky left-0 z-[1] bg-slate-50 px-3 py-2.5 text-left font-medium shadow-[1px_0_0_#e2e8f0]">
                Personne
              </th>
              <th scope="col" className="px-2 py-2.5 text-left font-medium">
                Profil
              </th>
              {team ? (
                <th scope="col" title="Les horaires que la personne voit dans « Mon planning » : seulement les siens" className="px-2 py-2.5 text-left font-medium">
                  Fiche du planning
                </th>
              ) : null}
              {COLUMNS.map((key) => (
                <th key={key} scope="col" title={hintOf(key)} className="px-1 py-2.5 text-center text-[10px] font-medium leading-tight tracking-normal">
                  {labelOf(key)}
                </th>
              ))}
              <th scope="col" className="w-10 px-1 py-2.5">
                <span className="sr-only">Supprimer l&apos;accès</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {people.map((person) => (
              <Row key={person.id} person={person} team={team} />
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">
        À savoir : « Stock » montre aussi les prix d&apos;achat et les marges ; « Chiffre d&apos;affaires » ouvre aussi le cockpit des ventes.
      </p>
      {team ? (
        <p className="text-xs text-slate-500">
          « Fiche du planning » : chaque personne voit ses propres horaires dans « Mon planning », et seulement les siens. Quand le prénom du compte est celui d&apos;une seule personne du planning, la fiche est
          trouvée toute seule ; sinon, choisissez-la ici. La case « Planning » ouvre, elle, le planning de toute l&apos;équipe. Ce choix sert aussi à compter les pointages de la personne.
        </p>
      ) : null}
    </div>
  );
}
