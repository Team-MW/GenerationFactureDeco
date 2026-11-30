"use client";

import { ChevronRight, Search, Users, Wrench } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { dateFr, eur } from "@/lib/format";
import { EmptyState, inputClass } from "../orders/bits";
import { Card } from "../ui";

export interface ClientRow {
  key: string;
  name: string;
  phone: string;
  email: string;
  city: string;
  postalCode: string;
  otherNames: string[];
  orders: number;
  tickets: number;
  openTickets: number;
  spent: number;
  due: number;
  lastDate: string;
  /** Plusieurs enregistrements ont été réunis sur cette fiche. */
  merged: boolean;
  /** Produits achetés, pour la recherche. */
  products: string;
}

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
type Sort = "recent" | "nom" | "achats" | "commandes";
type Only = "" | "du" | "sav" | "fideles";

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="px-4 py-3">
      <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="tabular mt-1 text-xl font-semibold text-slate-900">{value}</div>
      {hint ? <div className="mt-0.5 text-xs text-slate-500">{hint}</div> : null}
    </Card>
  );
}

/** Liste des clients : recherche par nom, téléphone, e-mail, ville ou produit acheté. */
export default function ClientsBoard({ customers }: { customers: ClientRow[] }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [only, setOnly] = useState<Only>("");

  const list = useMemo(() => {
    const words = normalize(query.trim()).split(/\s+/).filter(Boolean);
    const filtered = customers
      .filter((c) => (only === "du" ? c.due > 0 : only === "sav" ? c.openTickets > 0 : only === "fideles" ? c.orders >= 2 : true))
      .filter((c) => words.every((word) => normalize(`${c.name} ${c.otherNames.join(" ")} ${c.phone} ${c.phone.replace(/\D/g, "")} ${c.email} ${c.city} ${c.postalCode} ${c.products}`).includes(word)));
    const by: Record<Sort, (a: ClientRow, b: ClientRow) => number> = {
      recent: (a, b) => b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name, "fr"),
      nom: (a, b) => a.name.localeCompare(b.name, "fr"),
      achats: (a, b) => b.spent - a.spent,
      commandes: (a, b) => b.orders - a.orders || b.spent - a.spent,
    };
    return filtered.sort(by[sort]);
  }, [customers, query, sort, only]);

  const repeat = customers.filter((c) => c.orders >= 2).length;
  const due = customers.reduce((t, c) => t + c.due, 0);
  const filters: [Only, string, number][] = [
    ["", "Tous", customers.length],
    ["fideles", "Plusieurs commandes", repeat],
    ["du", "Reste à payer", customers.filter((c) => c.due > 0).length],
    ["sav", "SAV en cours", customers.filter((c) => c.openTickets > 0).length],
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Clients" value={String(customers.length)} hint={`${customers.filter((c) => c.merged).length} fiche${customers.filter((c) => c.merged).length > 1 ? "s" : ""} réunie${customers.filter((c) => c.merged).length > 1 ? "s" : ""} automatiquement`} />
        <Tile label="Clients revenus" value={String(repeat)} hint="au moins deux commandes" />
        <Tile label="Total acheté" value={eur(customers.reduce((t, c) => t + c.spent, 0))} hint="commandes non annulées" />
        <Tile label="Reste à encaisser" value={eur(due)} hint="commandes non soldées, livrées ou non" />
      </div>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4 sm:px-5">
          <div className="relative min-w-[220px] flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className={`${inputClass} pl-9`} aria-label="Chercher un client" placeholder="Chercher un nom, un téléphone, un e-mail, une ville, un produit…" value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
          </div>
          <div className="min-w-[170px] flex-1 sm:w-56 sm:flex-none">
            <select className={inputClass} aria-label="Trier les clients" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="recent">Les plus récents d&apos;abord</option>
              <option value="nom">Par nom</option>
              <option value="achats">Les plus gros acheteurs</option>
              <option value="commandes">Le plus de commandes</option>
            </select>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2">
            {filters.map(([key, label, count]) => (
              <button key={key} type="button" aria-pressed={only === key} onClick={() => setOnly(key)} className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${only === key ? "border-black bg-black text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-400"}`}>
                {label} <span className={`tabular ${only === key ? "text-white/70" : "text-slate-400"}`}>{count}</span>
              </button>
            ))}
            <span className="tabular ml-auto text-xs text-slate-500">
              {list.length} client{list.length > 1 ? "s" : ""} affiché{list.length > 1 ? "s" : ""}
            </span>
          </div>
        </div>

        {list.length === 0 ? (
          <EmptyState icon={<Users size={24} />} title={customers.length === 0 ? "Aucun client pour l'instant" : "Aucun client ne correspond"} text={customers.length === 0 ? "Les clients apparaissent ici dès le premier bon de commande ou la première demande de SAV." : "Essayez un autre nom, un numéro de téléphone ou une ville."} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {list.map((customer) => (
              <li key={customer.key}>
                <Link href={`/clients/${customer.key}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50/70 sm:px-5">
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-medium text-slate-900">{customer.name}</span>
                      {customer.orders >= 2 ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">{customer.orders} commandes</span> : null}
                      {customer.openTickets > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                          <Wrench size={11} /> SAV en cours
                        </span>
                      ) : null}
                    </span>
                    <span className="tabular mt-0.5 block truncate text-sm text-slate-600">{[customer.phone, customer.city, customer.email].filter(Boolean).join(" · ") || "Coordonnées non renseignées"}</span>
                  </span>
                  <span className="tabular hidden text-right text-xs text-slate-500 sm:block">
                    <span className="block">{customer.orders === 0 ? "SAV uniquement" : `${customer.orders} commande${customer.orders > 1 ? "s" : ""}`}</span>
                    <span className="block">dernière : {dateFr(customer.lastDate)}</span>
                  </span>
                  <span className="tabular w-28 text-right">
                    <span className="block font-semibold text-slate-900">{eur(customer.spent)}</span>
                    {customer.due > 0 ? <span className="block text-xs text-amber-700">reste {eur(customer.due)}</span> : null}
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-slate-300" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
