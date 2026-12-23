"use client";

import { Check, Loader2, Lock, Minus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteUserAccount, setUserAccess } from "@/app/parametres/acces/actions";
import { toast } from "@/lib/client";
import { PROFILES, SECTIONS, profileOf, writeAccess, type Access, type SectionKey } from "@/lib/roles";
import { confirmDialog } from "./ConfirmDialog";
import { inputClass } from "./orders/bits";

export interface Person {
  id: string;
  name: string;
  email: string;
  access: Access;
  /** Dernière connexion (millisecondes), null si le compte ne s'est jamais connecté. */
  lastSignInAt: number | null;
  /** Le compte de la personne qui regarde la page. */
  me: boolean;
}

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

function Row({ person }: { person: Person }) {
  const router = useRouter();
  const [access, setAccess] = useState(person.access);
  const [pending, start] = useTransition();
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

/** Réglage des accès : un tableau « qui a accès à quoi », une ligne par compte, une case à cliquer par espace. */
export default function AccessBoard({ people }: { people: Person[] }) {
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

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
        <table data-tableau-acces className="w-full min-w-[1040px] border-collapse text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              <th scope="col" className="sticky left-0 z-[1] bg-slate-50 px-3 py-2.5 text-left font-medium shadow-[1px_0_0_#e2e8f0]">
                Personne
              </th>
              <th scope="col" className="px-2 py-2.5 text-left font-medium">
                Profil
              </th>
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
              <Row key={person.id} person={person} />
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">
        À savoir : « Stock » montre aussi les prix d&apos;achat et les marges ; « Chiffre d&apos;affaires » ouvre aussi le cockpit des ventes. Les nouveaux comptes se créent dans Clerk.
      </p>
    </div>
  );
}
