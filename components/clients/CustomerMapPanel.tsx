"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { placeCustomers } from "@/app/clients/carte/actions";
import type { MapCustomer } from "@/lib/campaigns/map";
import { toast } from "@/lib/client";
import { Card, CardHeader } from "../ui";
import CustomerMap, { EXACT_COLOR, TOWN_COLOR } from "./CustomerMap";

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("fr-FR")} ${n > 1 ? many : one}`;

/**
 * Carte de la clientèle : un point par client, le compte des clients placés et les villes les plus représentées.
 * Elle se complète toute seule : à chaque ouverture, les clients des nouveaux bons sont cherchés et ajoutés.
 */
export default function CustomerMapPanel({ map, cities, shop, company }: { map: { points: MapCustomer[]; missing: number; unplaced: number; total: number }; cities: { label: string; count: number }[]; shop: { lat: number; lon: number } | null; company: string }) {
  const router = useRouter();
  const [placing, setPlacing] = useState(false);
  const [toPlace, setToPlace] = useState(map.missing);
  const busy = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => setToPlace(map.missing), [map.missing]);
  // À l'ouverture de la carte, les adresses pas encore placées (clients des nouveaux bons) sont cherchées,
  // par paquets, jusqu'à la dernière. Une seule recherche à la fois.
  useEffect(() => {
    if (busy.current || map.missing === 0) return;
    busy.current = true;
    (async () => {
      setPlacing(true);
      for (let round = 0; round < 400 && alive.current; round++) {
        const result = await placeCustomers();
        if (!result.ok) {
          toast(result.error, "error");
          break;
        }
        setToPlace(result.data.remaining);
        if (round % 3 === 2) router.refresh();
        if (result.data.remaining <= 0 || !result.data.progressed) break;
      }
      busy.current = false;
      if (alive.current) {
        setPlacing(false);
        router.refresh();
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map.missing]);

  const exact = map.points.filter((p) => p.exact).length;
  const town = map.points.length - exact;
  const maxCity = Math.max(1, ...cities.map((c) => c.count));

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] [&>*]:min-w-0">
      <Card className="overflow-hidden">
        <CustomerMap points={map.points} shop={shop} company={company} />
      </Card>
      <div className="space-y-4">
        <Card>
          <CardHeader title="Vos clients sur la carte" />
          <div className="px-5 pb-5 pt-3">
            <p data-clients-places className="tabular text-3xl font-semibold tracking-tight text-slate-900">
              {map.points.length.toLocaleString("fr-FR")}
              <span className="ml-1.5 text-sm font-normal text-slate-500">sur {plural(map.total, "client")}</span>
            </p>
            <ul className="mt-3 space-y-2 text-sm text-slate-700">
              <li className="flex items-center gap-2">
                <span className="h-3 w-3 shrink-0 rounded-full ring-2 ring-white" style={{ background: EXACT_COLOR }} />
                <span className="flex-1">Adresse exacte</span>
                <span className="tabular font-medium text-slate-900">{exact.toLocaleString("fr-FR")}</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="h-3 w-3 shrink-0 rounded-full opacity-70 ring-2 ring-white" style={{ background: TOWN_COLOR }} />
                <span className="flex-1">Ville seulement (placé au centre)</span>
                <span className="tabular font-medium text-slate-900">{town.toLocaleString("fr-FR")}</span>
              </li>
              {shop ? (
                <li className="flex items-center gap-2">
                  <span className="grid h-4 w-4 shrink-0 place-items-center rounded-full border-2 border-slate-900 text-[8px] font-bold leading-none">M</span>
                  <span className="flex-1">Le magasin</span>
                </li>
              ) : null}
            </ul>
            {placing || toPlace > 0 ? (
              <p data-recherche-adresses className="mt-3 flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                {placing ? <Loader2 size={14} className="mt-0.5 shrink-0 animate-spin" /> : null}
                {placing ? `Recherche des adresses en cours… encore ${toPlace.toLocaleString("fr-FR")}. Les points arrivent au fur et à mesure.` : `${plural(toPlace, "adresse")} pas encore placée${toPlace > 1 ? "s" : ""} : le service d'adresses ne répond pas, rouvrez la page plus tard.`}
              </p>
            ) : null}
            {map.unplaced ? (
              <p className="mt-3 text-xs text-slate-500">
                {plural(map.unplaced, "client")} sans adresse ni ville (ou adresse introuvable) : {map.unplaced > 1 ? "ils ne sont" : "il n'est"} pas sur la carte.
              </p>
            ) : null}
            <p className="mt-3 text-xs text-slate-500">Cliquez sur un point pour voir le client et ouvrir sa fiche.</p>
          </div>
        </Card>
        {cities.length ? (
          <Card>
            <CardHeader title="D'où viennent vos clients" hint="Les villes les plus représentées" />
            <ol data-villes className="space-y-2.5 px-5 pb-5 pt-3">
              {cities.map((c) => (
                <li key={c.label}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate text-slate-800">{c.label}</span>
                    <span className="tabular shrink-0 text-slate-600">
                      <span className="font-semibold text-slate-900">{c.count.toLocaleString("fr-FR")}</span> · {Math.round((c.count / Math.max(1, map.total)) * 100)} %
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-slate-100">
                    <div className="h-1.5 rounded-full bg-slate-800" style={{ width: `${Math.max(2, (c.count / maxCity) * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
