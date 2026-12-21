"use client";

import { AlertTriangle, CalendarClock, Check, ChevronDown, ChevronUp, ClipboardCheck, Minus, PackageCheck, Plus, Truck, Users, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { checkInTransport, postponeTransport } from "@/app/commandes/actions";
import { toast } from "@/lib/client";
import { arrivalLines, arrivalStatus, expectedArrivals, guessDock, type ArrivalStatus } from "@/lib/orders/arrivals";
import { addDays } from "@/lib/orders/logic";
import type { Transport } from "@/lib/orders/pricing";
import type { StockRow } from "@/lib/orders/stock";
import { buttonPrimary, buttonSecondary } from "../ui";
import { useAction } from "./OrderActions";
import { inputClass } from "./bits";

const frDate = (date: string) => date.split("-").reverse().join("/");
const pieces = (n: number) => `${n} pièce${n > 1 ? "s" : ""}`;
const shortName = (transport: Transport) => transport.number.replace(/^Arrivage\s+/i, "");

const TONES: Record<ArrivalStatus["tone"], string> = {
  late: "bg-rose-50 text-rose-700 ring-rose-200",
  today: "bg-amber-50 text-amber-800 ring-amber-200",
  soon: "bg-sky-50 text-sky-800 ring-sky-200",
  none: "bg-slate-100 text-slate-600 ring-slate-200",
};

/** Où en est un arrivage à venir : « À contrôler · prévu il y a 3 jours », « Arrive dans 5 jours »… */
export function ArrivalBadge({ transport, today }: { transport: Transport; today: string }) {
  const status = arrivalStatus(transport, today);
  return (
    <span data-etat-arrivage={status.tone} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${TONES[status.tone]}`}>
      {status.due ? <ClipboardCheck size={12} /> : <CalendarClock size={12} />} {status.label}
    </span>
  );
}

/** État d'une ligne du contrôle : jamais la couleur seule, toujours un libellé. */
function LineState({ expected, got }: { expected: number; got: number }) {
  const [label, tone] =
    got === expected
      ? ["Complet", "bg-emerald-50 text-emerald-700"]
      : got === 0
        ? ["Pas arrivé", "bg-rose-50 text-rose-700"]
        : got < expected
          ? [`Manque ${expected - got}`, "bg-amber-50 text-amber-800"]
          : [`${got - expected} en plus`, "bg-sky-50 text-sky-800"];
  return (
    <span data-etat-ligne className={`inline-flex min-w-[92px] items-center justify-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-xs font-semibold ${tone}`}>
      {got === expected ? <Check size={13} strokeWidth={2.6} /> : got < expected ? <AlertTriangle size={13} /> : <Plus size={13} />} {label}
    </span>
  );
}

function Figure({ label, value, tone = "text-slate-900" }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
      <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`tabular text-2xl font-semibold ${tone}`}>{value}</div>
    </div>
  );
}

/**
 * Contrôle d'un arrivage : pour chaque produit attendu, combien de pièces sont vraiment arrivées.
 * Ce qui est reçu entre en stock ; ce qui manque reste attendu (nouvel arrivage « … · reste ») ou n'est plus attendu.
 */
export function ArrivalCheckModal({ transport, rows, today, onClose }: { transport: Transport; rows: StockRow[]; today: string; onClose: () => void }) {
  const { pending, run } = useAction();
  const lines = useMemo(() => arrivalLines(transport, rows), [transport, rows]);
  // Au départ, tout est compté comme arrivé : on ne corrige que ce qui manque.
  const [got, setGot] = useState<Record<string, number>>(() => Object.fromEntries(lines.map((line) => [line.row.id, line.qty])));
  const [dock, setDock] = useState<string>(() => guessDock(transport.number));
  const [missingMode, setMissingMode] = useState<"keep" | "drop">("keep");
  const [missingDate, setMissingDate] = useState("");
  const [onlyGaps, setOnlyGaps] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const count = (id: string) => got[id] ?? 0;
  const set = (id: string, value: number) => setGot((all) => ({ ...all, [id]: Math.min(9999, Math.max(0, Math.floor(value) || 0)) }));
  const expected = lines.reduce((total, line) => total + line.qty, 0);
  const received = lines.reduce((total, line) => total + count(line.row.id), 0);
  const missing = lines.reduce((total, line) => total + Math.max(0, line.qty - count(line.row.id)), 0);
  const extra = lines.reduce((total, line) => total + Math.max(0, count(line.row.id) - line.qty), 0);
  const gaps = lines.filter((line) => count(line.row.id) !== line.qty);
  const shown = onlyGaps ? gaps : lines;
  const blocker = received === 0 ? "Aucune pièce reçue : fermez et choisissez « Pas encore »." : !dock ? "Choisissez où le camion a été déchargé." : "";

  const validate = () =>
    run(async () => {
      const result = await checkInTransport(transport.id, { received: lines.map((line) => ({ articleId: line.row.id, qty: count(line.row.id) })), location: dock, missing: missingMode, missingDate });
      if (result.ok) {
        const data = result.data as { pieces: number; missing: number; kept: boolean };
        toast(`${pieces(data.pieces)} entrée${data.pieces > 1 ? "s" : ""} en stock${data.missing ? ` · ${pieces(data.missing)} manquante${data.missing > 1 ? "s" : ""}${data.kept ? " toujours attendue" + (data.missing > 1 ? "s" : "") : ""}` : ""}`);
        onClose();
      }
      return result;
    });

  return (
    <div className="fixed inset-0 z-[1000] flex items-start justify-center overflow-y-auto bg-black/50 p-2 md:p-6" role="dialog" aria-modal="true" aria-label={`Contrôle de ${transport.number}`} onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="w-full max-w-3xl overflow-hidden rounded-2xl bg-slate-50 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-4 py-4 md:px-5">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-900 text-white">
              <ClipboardCheck size={20} />
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-slate-900">Contrôle de l&apos;arrivage {shortName(transport)}</h2>
              <p className="text-sm text-slate-600">
                {transport.date ? `Prévu le ${frDate(transport.date)}` : "Date non renseignée"} · {lines.length} produit{lines.length > 1 ? "s" : ""} · {pieces(expected)} attendue{expected > 1 ? "s" : ""}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer le contrôle" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4 p-4 md:p-5">
          <div className="grid grid-cols-3 gap-2" data-bilan-controle>
            <Figure label="Attendu" value={expected} />
            <Figure label="Reçu" value={received} tone={received === expected ? "text-emerald-700" : "text-slate-900"} />
            <Figure label={extra && !missing ? "En plus" : "Manquant"} value={extra && !missing ? extra : missing} tone={missing ? "text-rose-700" : extra ? "text-sky-700" : "text-slate-400"} />
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-200" aria-hidden>
            <div className={`h-full rounded-full transition-all ${missing ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${expected ? Math.min(100, (Math.min(received, expected) / expected) * 100) : 0}%` }} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-slate-700">Déchargé à</span>
              <div role="radiogroup" aria-label="Dépôt où le camion est déchargé" className="inline-flex overflow-hidden rounded-lg border border-slate-300 bg-white">
                {(
                  [
                    ["portet", "Portet"],
                    ["mirail", "Mirail"],
                  ] as const
                ).map(([value, label]) => (
                  <button key={value} type="button" role="radio" aria-checked={dock === value} data-depot={value} onClick={() => setDock(value)} className={`min-h-[40px] px-4 text-sm font-medium transition ${dock === value ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-50"}`}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setGot(Object.fromEntries(lines.map((line) => [line.row.id, line.qty])))} className={buttonSecondary}>
                <Check size={16} /> Tout est arrivé
              </button>
              {gaps.length > 0 ? (
                <button type="button" aria-pressed={onlyGaps} onClick={() => setOnlyGaps((v) => !v)} className={buttonSecondary}>
                  {onlyGaps ? "Voir tout" : `Voir les ${gaps.length} écart${gaps.length > 1 ? "s" : ""}`}
                </button>
              ) : null}
            </div>
          </div>

          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white" data-lignes-controle>
            <li className="hidden items-center gap-3 bg-slate-50 px-4 py-2 text-[11px] font-medium uppercase tracking-wide text-slate-500 md:flex">
              <span className="min-w-0 flex-1">Produit</span>
              <span className="w-16 text-center">Attendu</span>
              <span className="w-[136px] text-center">Reçu</span>
              <span className="w-[92px] text-center">État</span>
              <span className="w-24" />
            </li>
            {shown.map((line) => {
              const value = count(line.row.id);
              const label = [line.title, line.detail].filter(Boolean).join(" · ");
              return (
                <li key={line.row.id} data-ligne={line.row.name} className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 ${value < line.qty ? "bg-amber-50/40" : ""}`}>
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-medium text-slate-900">{line.title}</p>
                    <p className="text-xs text-slate-600">{[line.detail, line.row.supplier].filter(Boolean).join(" · ") || line.row.reference}</p>
                    {line.row.waiting > 0 ? (
                      <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-medium text-violet-800">
                        <Users size={12} /> {line.row.waiting} pièce{line.row.waiting > 1 ? "s" : ""} attendue{line.row.waiting > 1 ? "s" : ""} par des clients
                      </p>
                    ) : null}
                  </div>
                  <div className="w-16 text-center">
                    <span className="block text-[10px] uppercase tracking-wide text-slate-400 md:hidden">Attendu</span>
                    <span className="tabular text-base font-semibold text-slate-900">{line.qty}</span>
                  </div>
                  <div className="flex w-[136px] items-center justify-center gap-1">
                    <button type="button" aria-label={`Une pièce de moins pour ${label}`} disabled={value === 0} onClick={() => set(line.row.id, value - 1)} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40">
                      <Minus size={16} />
                    </button>
                    <input inputMode="numeric" aria-label={`Pièces reçues de ${label}`} value={String(value)} onFocus={(event) => event.target.select()} onChange={(event) => set(line.row.id, Number(event.target.value.replace(/\D/g, "")))} className="tabular h-10 w-12 rounded-lg border border-slate-300 bg-white text-center text-base font-semibold text-slate-900 outline-none focus:border-slate-900" />
                    <button type="button" aria-label={`Une pièce de plus pour ${label}`} onClick={() => set(line.row.id, value + 1)} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50">
                      <Plus size={16} />
                    </button>
                  </div>
                  <LineState expected={line.qty} got={value} />
                  <button type="button" onClick={() => set(line.row.id, value === line.qty ? 0 : line.qty)} className="w-24 rounded-lg px-2 py-2 text-xs font-medium text-slate-600 underline-offset-2 hover:bg-slate-100 hover:underline">
                    {value === line.qty ? "Pas arrivé" : "Tout reçu"}
                  </button>
                </li>
              );
            })}
          </ul>

          {missing > 0 ? (
            <section data-manquants className="rounded-xl border border-amber-300 bg-amber-50 p-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                <AlertTriangle size={16} /> {pieces(missing)} manquante{missing > 1 ? "s" : ""}
              </h3>
              <p className="mt-1 text-sm text-amber-900">
                {lines
                  .filter((line) => count(line.row.id) < line.qty)
                  .map((line) => `${line.qty - count(line.row.id)} × ${[line.title, line.detail].filter(Boolean).join(" · ")}`)
                  .join("  •  ")}
              </p>
              <div className="mt-3 space-y-2 text-sm text-slate-900">
                <label className="flex cursor-pointer items-start gap-2">
                  <input type="radio" name="manquants" className="mt-1 h-4 w-4 accent-black" checked={missingMode === "keep"} onChange={() => setMissingMode("keep")} />
                  <span>
                    <span className="font-medium">{missing > 1 ? "Elles arriveront plus tard" : "Elle arrivera plus tard"}</span>
                    <span className="block text-xs text-slate-600">{missing > 1 ? "Elles restent attendues" : "Elle reste attendue"} dans un arrivage « {shortName(transport)} · reste ».</span>
                  </span>
                </label>
                {missingMode === "keep" ? (
                  <label className="ml-6 flex flex-wrap items-center gap-2 text-xs text-slate-700">
                    Date prévue (facultatif)
                    <input type="date" min={today} aria-label="Date prévue des pièces manquantes" value={missingDate} onChange={(event) => setMissingDate(event.target.value)} className={`${inputClass} w-44`} />
                  </label>
                ) : null}
                <label className="flex cursor-pointer items-start gap-2">
                  <input type="radio" name="manquants" className="mt-1 h-4 w-4 accent-black" checked={missingMode === "drop"} onChange={() => setMissingMode("drop")} />
                  <span>
                    <span className="font-medium">{missing > 1 ? "Elles ne viendront pas" : "Elle ne viendra pas"}</span>
                    <span className="block text-xs text-slate-600">{missing > 1 ? "On ne les attend plus : elles disparaissent" : "On ne l'attend plus : elle disparaît"} des arrivages.</span>
                  </span>
                </label>
              </div>
            </section>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-3 md:px-5">
          <p className="min-w-0 flex-1 basis-56 text-sm text-slate-600" data-resume-controle>
            {blocker || `${pieces(received)} entre${received > 1 ? "nt" : ""} en stock${missing ? ` · ${pieces(missing)} manquante${missing > 1 ? "s" : ""}` : extra ? "" : " · arrivage complet"}${extra ? ` · ${extra} en plus` : ""}. Les clients en attente sont servis d'abord.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onClose} className={buttonSecondary}>
              Annuler
            </button>
            <button type="button" disabled={pending || Boolean(blocker)} onClick={validate} className={buttonPrimary}>
              <PackageCheck size={16} /> Valider : entrer {pieces(received)} en stock
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Rappels réduits sur cet appareil : identifiants des arrivages qui étaient à contrôler quand on a réduit. */
const COLLAPSED_KEY = "stock-arrivages-reduits";

/**
 * Rappel en haut du Stock : dès que la date d'un arrivage est atteinte, « le stock est bien arrivé ? ».
 * Oui → contrôle de l'arrivage (ce qui est arrivé, ce qui manque). Pas encore → nouvelle date, le rappel reviendra.
 * Le bloc se réduit en une ligne ; il se rouvre tout seul dès qu'un nouvel arrivage est à contrôler.
 */
export function ArrivalsBanner({ transports, rows, today }: { transports: Transport[]; rows: StockRow[]; today: string }) {
  const { pending, run } = useAction();
  const [checking, setChecking] = useState<string | null>(null);
  const [postponing, setPostponing] = useState<string | null>(null);
  const [date, setDate] = useState(() => addDays(today, 1));
  const [reduced, setReduced] = useState<string[]>([]);
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(window.localStorage.getItem(COLLAPSED_KEY) ?? "[]");
      if (Array.isArray(saved)) setReduced(saved.filter((id): id is string => typeof id === "string"));
    } catch {
      // Stockage du navigateur indisponible : le bloc reste simplement ouvert.
    }
  }, []);
  const arrivals = useMemo(() => expectedArrivals(transports).filter((t) => (t.items?.length ?? 0) > 0), [transports]);
  const total = (transport: Transport) => (transport.items ?? []).reduce((sum, item) => sum + item.qty, 0);
  const due = arrivals.filter((t) => arrivalStatus(t, today).due);
  const next = arrivals.filter((t) => !arrivalStatus(t, today).due);
  const open = checking ? transports.find((t) => t.id === checking && t.expected) : undefined;
  if (arrivals.length === 0) return null;

  // Réduit tant que tous les arrivages à contrôler étaient déjà là au moment de réduire.
  const collapsed = due.length > 0 && due.every((t) => reduced.includes(t.id));
  const collapse = (on: boolean) => {
    const ids = on ? due.map((t) => t.id) : [];
    setReduced(ids);
    if (on) setPostponing(null);
    try {
      window.localStorage.setItem(COLLAPSED_KEY, JSON.stringify(ids));
    } catch {
      // Sans stockage, le choix vaut seulement jusqu'au prochain chargement de la page.
    }
  };
  const count = `${due.length} arrivage${due.length > 1 ? "s" : ""} à contrôler`;

  return (
    <section className="mb-4 space-y-2" aria-label="Arrivages" data-arrivages>
      {collapsed ? (
        <button
          type="button"
          data-afficher-arrivages
          aria-expanded={false}
          onClick={() => collapse(false)}
          className="flex w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-left text-sm transition hover:bg-amber-100"
        >
          <Truck size={16} className="shrink-0 text-amber-600" />
          <span className="font-semibold text-slate-900">{count}</span>
          <span className="text-slate-700">
            · {pieces(due.reduce((sum, t) => sum + total(t), 0))}
            {next.length > 0 ? ` · ${next.length} à venir` : ""}
          </span>
          <span className="ml-auto inline-flex items-center gap-1 font-medium text-slate-800">
            Afficher <ChevronDown size={16} />
          </span>
        </button>
      ) : null}

      {!collapsed && due.length > 0 ? (
        <div className="flex items-center justify-between gap-2 px-1">
          <p className="text-sm font-medium text-slate-700">{count}</p>
          <button type="button" data-reduire-arrivages aria-expanded onClick={() => collapse(true)} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-medium text-slate-700 transition hover:bg-slate-200/60">
            Réduire <ChevronUp size={16} />
          </button>
        </div>
      ) : null}

      {(collapsed ? [] : due).map((transport) => {
        const status = arrivalStatus(transport, today);
        return (
          <div key={transport.id} data-arrivage-du={transport.number} className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-500 text-white">
                <Truck size={20} />
              </span>
              <div className="min-w-0 flex-1 basis-64">
                <p className="text-base font-semibold text-slate-900">{transport.number} : le stock est bien arrivé ?</p>
                <p className="text-sm text-slate-700">
                  Prévu le {frDate(transport.date)}
                  {status.days ? ` (il y a ${-status.days} jour${status.days < -1 ? "s" : ""})` : " (aujourd'hui)"} · {transport.items?.length} produit{(transport.items?.length ?? 0) > 1 ? "s" : ""} · {pieces(total(transport))}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setChecking(transport.id)} className={buttonPrimary}>
                  <ClipboardCheck size={16} /> Oui, contrôler l&apos;arrivage
                </button>
                <button
                  type="button"
                  aria-expanded={postponing === transport.id}
                  onClick={() => {
                    setPostponing((current) => (current === transport.id ? null : transport.id));
                    setDate(addDays(today, 1));
                  }}
                  className={buttonSecondary}
                >
                  Pas encore
                </button>
              </div>
            </div>
            {postponing === transport.id ? (
              <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-amber-200 pt-3">
                <label>
                  <span className="mb-1 block text-xs font-medium text-slate-700">Nouvelle date prévue</span>
                  <input type="date" min={today} aria-label={`Nouvelle date de ${transport.number}`} value={date} onChange={(event) => setDate(event.target.value)} className={`${inputClass} w-44`} />
                </label>
                {(
                  [
                    [1, "Demain"],
                    [3, "Dans 3 jours"],
                    [7, "Dans 1 semaine"],
                  ] as const
                ).map(([days, label]) => (
                  <button key={days} type="button" onClick={() => setDate(addDays(today, days))} className={buttonSecondary}>
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={pending || !date}
                  onClick={() =>
                    run(async () => {
                      const result = await postponeTransport(transport.id, date);
                      if (result.ok) setPostponing(null);
                      return result;
                    }, `Arrivage reporté au ${frDate(date)} : le rappel reviendra ce jour-là`)
                  }
                  className={buttonPrimary}
                >
                  <CalendarClock size={16} /> Reporter
                </button>
              </div>
            ) : null}
          </div>
        );
      })}

      {next.length > 0 && !collapsed ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm" data-prochains-arrivages>
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
            <CalendarClock size={16} className="text-slate-400" /> Prochains arrivages
          </span>
          {next.map((transport) => (
            <button key={transport.id} type="button" onClick={() => setChecking(transport.id)} title="Déjà arrivé ? Cliquez pour le contrôler" className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-700 transition hover:border-slate-400 hover:bg-white">
              <span className="font-semibold text-slate-900">{shortName(transport)}</span>
              {transport.date ? <span>· {frDate(transport.date).slice(0, 5)}</span> : null}
              <span className="tabular">· {pieces(total(transport))}</span>
            </button>
          ))}
          <span className="text-xs text-slate-400">Arrivé en avance ? Cliquez dessus.</span>
        </div>
      ) : null}

      {open ? <ArrivalCheckModal key={open.id} transport={open} rows={rows} today={today} onClose={() => setChecking(null)} /> : null}
    </section>
  );
}
