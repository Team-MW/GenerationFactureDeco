"use client";

import "leaflet/dist/leaflet.css";
import type { Map as LeafletMap } from "leaflet";
import { useEffect, useRef } from "react";
import { eur } from "@/lib/format";
import type { MapCustomer } from "@/lib/campaigns/map";

/** Couleurs des points : adresse exacte (foncé, plein) et centre de la ville (bleu, plus clair). */
export const EXACT_COLOR = "#0f172a";
export const TOWN_COLOR = "#2563eb";

/** Retire la carte sans faire planter Leaflet (voir RouteMap : une animation en cours lit des éléments déjà supprimés). */
function destroy(map: LeafletMap) {
  try {
    map.stop();
    for (const handler of [map.scrollWheelZoom, map.dragging, map.touchZoom, map.doubleClickZoom, map.boxZoom, map.keyboard]) handler?.disable();
  } catch {
    // carte déjà retirée
  }
  setTimeout(() => {
    try {
      map.off();
      map.remove();
    } catch {
      // carte déjà retirée
    }
  }, 700);
}

const distanceKm = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => Math.hypot((a.lat - b.lat) * 111, (a.lon - b.lon) * 111 * Math.cos((a.lat * Math.PI) / 180));

/** Carte de la clientèle : un point par client, le magasin, et une fiche au clic. */
export default function CustomerMap({ points, shop, company }: { points: MapCustomer[]; shop: { lat: number; lon: number } | null; company: string }) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const signature = JSON.stringify([points.map((p) => [p.key, p.lat, p.lon]), shop]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !container.current) return;
      if (map.current && map.current.getContainer() !== container.current) {
        destroy(map.current);
        map.current = null;
      }
      if (!map.current) {
        // Dessin sur un seul calque (canvas) : fluide même avec plusieurs milliers de clients.
        map.current = L.map(container.current, { zoomControl: true, attributionControl: true, preferCanvas: true }).setView([46.6, 2.4], 6);
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map.current);
      }
      const current = map.current;
      current.eachLayer((layer) => {
        if (!(layer instanceof L.TileLayer)) current.removeLayer(layer);
      });
      // Les points « ville » d'abord, les adresses exactes par-dessus.
      for (const point of [...points].sort((a, b) => Number(a.exact) - Number(b.exact))) {
        const color = point.exact ? EXACT_COLOR : TOWN_COLOR;
        const popup = document.createElement("div");
        const name = document.createElement("a");
        name.href = `/clients/${encodeURIComponent(point.key)}`;
        name.textContent = point.name;
        name.style.cssText = "font-weight:600;color:#0f172a;text-decoration:underline";
        const place = document.createElement("div");
        place.textContent = [point.postalCode, point.city].filter(Boolean).join(" ") + (point.exact ? "" : " · placé au centre de la ville");
        const bought = document.createElement("div");
        bought.textContent = point.orders ? `${point.orders} commande${point.orders > 1 ? "s" : ""} · ${eur(point.spent)}` : "Pas encore de commande";
        popup.append(name, place, bought);
        L.circleMarker([point.lat, point.lon], { radius: point.exact ? 6 : 5, color: "#ffffff", weight: 1.5, fillColor: color, fillOpacity: point.exact ? 0.9 : 0.6 })
          .addTo(current)
          .bindPopup(popup);
      }
      if (shop) {
        const icon = L.divIcon({
          className: "",
          iconSize: [34, 34],
          iconAnchor: [17, 17],
          html: `<div style="width:34px;height:34px;border-radius:9999px;background:#ffffff;color:#0a0a0a;border:2px solid #0a0a0a;box-shadow:0 1px 4px rgba(0,0,0,.35);display:grid;place-items:center;font:700 13px/1 system-ui,sans-serif">M</div>`,
        });
        const label = document.createElement("span");
        label.textContent = `${company} (magasin)`;
        L.marker([shop.lat, shop.lon], { icon, title: company, zIndexOffset: 1000 }).addTo(current).bindPopup(label);
      }
      // Cadrage : la zone du magasin (80 km) quand la plupart des clients y sont, sinon tous les points.
      const near = shop ? points.filter((p) => distanceKm(p, shop) <= 80) : [];
      const framed = near.length >= Math.max(1, points.length * 0.6) ? near : points;
      const bounds = [...framed.map((p) => [p.lat, p.lon] as [number, number]), ...(shop ? [[shop.lat, shop.lon] as [number, number]] : [])];
      current.invalidateSize({ animate: false });
      if (bounds.length > 0) current.fitBounds(L.latLngBounds(bounds), { padding: [36, 36], maxZoom: 14, animate: false });
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  useEffect(
    () => () => {
      if (map.current) destroy(map.current);
      map.current = null;
    },
    [],
  );

  return <div ref={container} data-carte-clients className="h-[420px] w-full bg-slate-100 lg:h-[640px]" role="application" aria-label="Carte des clients" />;
}
