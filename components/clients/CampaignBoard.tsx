"use client";

import { AlertTriangle, CheckCircle2, FileUp, FlaskConical, Loader2, Mail, MapPin, Monitor, Pause, Play, RotateCcw, Search, Send, Smartphone, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { campaignMessage, placeCustomers, sendCampaignBatch, sendCampaignTest, setCustomerUnsubscribed, startCampaign } from "@/app/clients/campagnes/actions";
import { HTML_MAX, looksLikeHtml, renderHtml, renderSubject, type CampaignSummary } from "@/lib/campaigns/logic";
import type { MapCustomer } from "@/lib/campaigns/map";
import { toast } from "@/lib/client";
import { confirmDialog } from "../ConfirmDialog";
import { inputClass } from "../orders/bits";
import { Card, CardHeader, buttonPrimary, buttonSecondary } from "../ui";
import CustomerMap, { EXACT_COLOR, TOWN_COLOR } from "./CustomerMap";

export interface CampaignRecipientRow {
  email: string;
  name: string;
  city: string;
  lastDate: string;
  orders: number;
  unsubscribed: boolean;
}

interface Props {
  company: string;
  test: boolean;
  mail: { configured: boolean; from: string; gmail: boolean };
  recipients: CampaignRecipientRow[];
  withoutEmail: number;
  campaigns: CampaignSummary[];
  sentToday: number;
  map: { points: MapCustomer[]; missing: number; unplaced: number; total: number };
  cities: { label: string; count: number }[];
  shop: { lat: number; lon: number } | null;
}

const DRAFT_KEY = "campagne-brouillon";
const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const when = (iso: string) => new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("fr-FR")} ${n > 1 ? many : one}`;
const label = "mb-1.5 block text-xs font-medium text-slate-700";

/** Barre d'avancement d'une campagne : envoyés (plein), refusés (rouge), le reste en gris. */
function Progress({ summary }: { summary: CampaignSummary }) {
  const share = (n: number) => `${summary.total ? (n / summary.total) * 100 : 0}%`;
  return (
    <div data-avancement>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={summary.total} aria-valuenow={summary.sent + summary.failed}>
        <div className="bg-emerald-600 transition-[width]" style={{ width: share(summary.sent) }} />
        <div className="bg-rose-500 transition-[width]" style={{ width: share(summary.failed) }} />
      </div>
      <p className="tabular mt-1.5 text-xs text-slate-600">
        <span className="font-semibold text-slate-900">{summary.sent.toLocaleString("fr-FR")}</span> envoyé{summary.sent > 1 ? "s" : ""} sur {summary.total.toLocaleString("fr-FR")}
        {summary.failed ? ` · ${plural(summary.failed, "non envoyé")}` : ""}
        {summary.pending ? ` · ${plural(summary.pending, "restant")}` : ""}
      </p>
    </div>
  );
}

export default function CampaignBoard({ company, test, mail, recipients, withoutEmail, campaigns, sentToday, map, cities, shop }: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<"campagne" | "carte">("campagne");

  /* ───────────── Le message ───────────── */
  const [subject, setSubject] = useState("");
  const [html, setHtml] = useState("");
  const [device, setDevice] = useState<"ordinateur" | "telephone">("ordinateur");
  const loaded = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);
  // Brouillon gardé dans le navigateur : un code collé n'est pas perdu si la page est fermée.
  useEffect(() => {
    try {
      const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null") as { subject?: string; html?: string } | null;
      if (draft?.subject) setSubject(draft.subject);
      if (draft?.html) setHtml(draft.html);
    } catch {
      // brouillon illisible : on repart de zéro
    }
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    const timer = setTimeout(() => {
      try {
        if (subject || html) localStorage.setItem(DRAFT_KEY, JSON.stringify({ subject, html }));
        else localStorage.removeItem(DRAFT_KEY);
      } catch {
        // stockage plein : le brouillon n'est simplement pas gardé
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [subject, html]);

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    if (text.length > HTML_MAX) return void toast("Ce fichier est trop lourd (400 Ko au plus).", "error");
    setHtml(text);
    toast("Fichier chargé");
  };

  const tooBig = html.length > HTML_MAX;
  const htmlReady = html.trim() !== "" && looksLikeHtml(html) && !tooBig;
  const messageReady = subject.trim() !== "" && htmlReady;

  /* ───────────── Les destinataires ───────────── */
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [city, setCity] = useState("");
  const reachable = useMemo(() => recipients.filter((r) => !r.unsubscribed), [recipients]);
  const selected = useMemo(() => reachable.filter((r) => !excluded.has(r.email)), [reachable, excluded]);
  const recipientCities = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>();
    for (const r of recipients) {
      const key = normalize(r.city.trim());
      if (!key) continue;
      const entry = counts.get(key) ?? { label: r.city.trim(), count: 0 };
      entry.count += 1;
      counts.set(key, entry);
    }
    return [...counts.entries()].sort((a, b) => b[1].count - a[1].count);
  }, [recipients]);
  const shown = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return recipients.filter((r) => (!city || normalize(r.city.trim()) === city) && words.every((word) => normalize(`${r.name} ${r.email} ${r.city}`).includes(word)));
  }, [recipients, query, city]);
  const toggle = (email: string) =>
    setExcluded((current) => {
      const next = new Set(current);
      if (next.has(email)) next.delete(email);
      else next.add(email);
      return next;
    });
  const setShown = (checked: boolean) =>
    setExcluded((current) => {
      const next = new Set(current);
      for (const r of shown) if (!r.unsubscribed) checked ? next.delete(r.email) : next.add(r.email);
      return next;
    });
  /** Ne garder que les clients affichés (la ville choisie, la recherche). */
  const keepOnlyShown = () => {
    const kept = new Set(shown.map((r) => r.email));
    setExcluded(new Set(reachable.filter((r) => !kept.has(r.email)).map((r) => r.email)));
  };

  const sample = selected[0]?.name ?? "Prénom Nom";
  const preview = useMemo(() => (htmlReady ? renderHtml(html, { name: sample, unsubscribeUrl: "#", company }) : ""), [html, htmlReady, sample, company]);

  /* ───────────── L'envoi ───────────── */
  const [testTo, setTestTo] = useState("");
  const [testing, setTesting] = useState(false);
  const [running, setRunning] = useState<CampaignSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const stop = useRef(false);

  // Fermer la page pendant un envoi l'interrompt (il se reprend ensuite) : on prévient.
  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  const sendTest = async () => {
    setTesting(true);
    const result = await sendCampaignTest(subject, html, testTo);
    setTesting(false);
    if (!result.ok) return void toast(result.error, "error");
    toast(result.data.simulated ? "Mode test : essai simulé, aucun e-mail n'est parti" : `Essai envoyé à ${testTo.trim()}`);
  };

  /** Envoie la campagne lot après lot jusqu'à la fin, une pause, ou un arrêt du serveur d'e-mail. */
  const pump = async (summary: CampaignSummary) => {
    stop.current = false;
    setBusy(true);
    setRunning(summary);
    let current = summary;
    while (!stop.current && current.pending > 0) {
      const result = await sendCampaignBatch(current.id);
      if (!result.ok) {
        toast(result.error, "error");
        break;
      }
      current = result.data;
      setRunning(current);
      if (current.paused) {
        toast(current.paused, "error");
        break;
      }
      // Un autre onglet envoie déjà ce lot : on attend son résultat au lieu d'envoyer en double.
      if (current.busy) await wait(3000);
    }
    setBusy(false);
    if (current.pending === 0) toast(`Campagne terminée : ${plural(current.sent, "e-mail envoyé", "e-mails envoyés")}`);
    router.refresh();
  };

  const launch = async () => {
    const count = selected.length;
    const same = campaigns.find((c) => c.subject.trim().toLowerCase() === subject.trim().toLowerCase());
    const ok = await confirmDialog({
      title: `Envoyer cet e-mail à ${plural(count, "client")} ?`,
      message: `Objet : « ${renderSubject(subject, sample)} ». L'envoi commence tout de suite : un e-mail parti ne peut pas être rattrapé.${same ? ` Attention : une campagne avec le même objet a déjà été envoyée le ${when(same.createdAt)}.` : ""}${test ? " (Mode test : rien ne part vraiment.)" : ""}`,
      tone: same ? "danger" : "default",
      confirmLabel: `Envoyer à ${plural(count, "client")}`,
      cancelLabel: "Pas maintenant",
    });
    if (!ok) return;
    setBusy(true);
    const result = await startCampaign(subject, html, selected.map((r) => r.email));
    if (!result.ok) {
      setBusy(false);
      return void toast(result.error, "error");
    }
    await pump(result.data);
  };

  const reuse = async (id: string) => {
    const result = await campaignMessage(id);
    if (!result.ok) return void toast(result.error, "error");
    setSubject(result.data.subject);
    setHtml(result.data.html);
    window.scrollTo({ top: 0, behavior: "smooth" });
    toast("Message repris : vous pouvez le modifier et le renvoyer");
  };

  const resubscribe = async (email: string) => {
    const result = await setCustomerUnsubscribed(email, false);
    if (!result.ok) return void toast(result.error, "error");
    toast("Client remis dans les envois");
    router.refresh();
  };

  // La campagne en cours à l'écran remplace sa ligne de l'historique (chiffres à jour sans attendre le rechargement).
  const history = campaigns.map((c) => (running && running.id === c.id ? running : c));
  const live = running && !history.some((c) => c.id === running.id) ? [running, ...history] : history;

  /* ───────────── La carte ───────────── */
  const [placing, setPlacing] = useState(false);
  const [toPlace, setToPlace] = useState(map.missing);
  const asked = useRef(false);
  useEffect(() => setToPlace(map.missing), [map.missing]);
  // À l'ouverture de la carte, les adresses pas encore placées sont cherchées, par paquets, jusqu'à la dernière.
  useEffect(() => {
    if (tab !== "carte" || asked.current || map.missing === 0) return;
    asked.current = true;
    let cancelled = false;
    (async () => {
      setPlacing(true);
      for (let round = 0; round < 400 && !cancelled; round++) {
        const result = await placeCustomers();
        if (!result.ok) {
          toast(result.error, "error");
          break;
        }
        setToPlace(result.data.remaining);
        if (round % 3 === 2) router.refresh();
        if (result.data.remaining <= 0 || !result.data.progressed) break;
      }
      if (!cancelled) {
        setPlacing(false);
        router.refresh();
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const exact = map.points.filter((p) => p.exact).length;
  const town = map.points.length - exact;
  const maxCity = Math.max(1, ...cities.map((c) => c.count));
  const tabButton = (key: "campagne" | "carte") => `inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-3 py-2.5 text-sm font-medium transition sm:flex-none sm:px-4 ${tab === key ? "bg-slate-900 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100"}`;

  return (
    <div className="space-y-4">
      <div data-onglets-campagne className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1 sm:inline-flex" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "campagne"} data-onglet="campagne" onClick={() => setTab("campagne")} className={tabButton("campagne")}>
          <Mail size={16} /> Campagne<span className="max-sm:hidden"> e-mail</span>
        </button>
        <button type="button" role="tab" aria-selected={tab === "carte"} data-onglet="carte" onClick={() => setTab("carte")} className={tabButton("carte")}>
          <MapPin size={16} /> Carte<span className="max-sm:hidden"> des clients</span>
        </button>
      </div>

      {tab === "campagne" ? (
        <>
          {test ? (
            <p data-note-test className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <FlaskConical size={17} className="mt-0.5 shrink-0" /> Mode test : les clients sont fictifs et aucun e-mail ne part vraiment. L&apos;envoi est simulé pour vous montrer comment ça se passe.
            </p>
          ) : !mail.configured ? (
            <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <AlertTriangle size={17} className="mt-0.5 shrink-0" /> L&apos;envoi d&apos;e-mails n&apos;est pas encore configuré : rien ne peut partir pour l&apos;instant (voir Paramètres).
            </p>
          ) : null}

          <div className="grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">
            {/* 1. Le message */}
            <Card>
              <CardHeader title="1. Le message" hint="Collez le code HTML de votre e-mail, tel que votre outil de création vous le donne" />
              <div className="space-y-4 px-5 pb-5 pt-4">
                <label className="block">
                  <span className={label}>Objet de l&apos;e-mail</span>
                  <input data-objet className={inputClass} value={subject} maxLength={200} onChange={(e) => setSubject(e.target.value)} placeholder="ex. Nouvelle collection de canapés : venez la découvrir" />
                </label>
                <div>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700">Code HTML</span>
                    <span className="flex items-center gap-1.5">
                      <input ref={fileInput} type="file" accept=".html,.htm,text/html" className="hidden" onChange={(e) => void importFile(e.target.files?.[0]).then(() => (e.target.value = ""))} />
                      <button type="button" onClick={() => fileInput.current?.click()} className={`${buttonSecondary} px-2.5 py-1.5 text-xs`}>
                        <FileUp size={14} /> Importer un fichier .html
                      </button>
                      {html ? (
                        <button type="button" onClick={() => setHtml("")} className={`${buttonSecondary} px-2.5 py-1.5 text-xs`} aria-label="Vider le code HTML">
                          <Trash2 size={14} /> Vider
                        </button>
                      ) : null}
                    </span>
                  </div>
                  <textarea
                    data-code-html
                    className={`${inputClass} h-72 resize-y font-mono text-xs leading-relaxed`}
                    value={html}
                    onChange={(e) => setHtml(e.target.value)}
                    spellCheck={false}
                    placeholder={"Collez ici le code HTML de l'e-mail\n\n<html>\n  <body>\n    <h1>Bonjour {{nom}},</h1>\n    …\n  </body>\n</html>"}
                    aria-label="Code HTML de l'e-mail"
                  />
                  <p className={`tabular mt-1 text-xs ${tooBig ? "font-medium text-rose-700" : "text-slate-500"}`}>
                    {html ? `${Math.max(1, Math.round(html.length / 1000)).toLocaleString("fr-FR")} Ko` : "Vide"}
                    {tooBig ? " · trop lourd (400 Ko au plus) : mettez les images en ligne et gardez seulement leur adresse dans le code" : html && !looksLikeHtml(html) ? " · ce texte ne ressemble pas à du code HTML" : ""}
                  </p>
                </div>
                <ul className="space-y-1 rounded-lg bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
                  <li>
                    Écrivez <code className="rounded bg-white px-1 py-0.5 font-mono text-slate-900 ring-1 ring-slate-200">{"{{nom}}"}</code> dans le code ou dans l&apos;objet : chaque client verra son nom.
                  </li>
                  <li>Le lien « Se désinscrire » est ajouté tout seul en bas de chaque e-mail (c&apos;est obligatoire).</li>
                  <li>Les images doivent être en ligne (une adresse qui commence par https://), pas collées dans le code.</li>
                </ul>
              </div>
            </Card>

            {/* Aperçu */}
            <Card className="flex flex-col">
              <CardHeader title="Aperçu" hint={htmlReady ? `Tel que ${sample} le recevra` : "Il s'affiche dès que le code est collé"}>
                <div className="flex shrink-0 gap-1 rounded-lg border border-slate-200 p-0.5">
                  {(
                    [
                      ["ordinateur", Monitor, "Ordinateur"],
                      ["telephone", Smartphone, "Téléphone"],
                    ] as const
                  ).map(([key, Icon, text]) => (
                    <button key={key} type="button" aria-pressed={device === key} onClick={() => setDevice(key)} title={text} aria-label={`Aperçu ${text}`} className={`rounded-md p-1.5 ${device === key ? "bg-slate-900 text-white" : "text-slate-500 hover:bg-slate-100"}`}>
                      <Icon size={16} />
                    </button>
                  ))}
                </div>
              </CardHeader>
              <div className="flex-1 px-5 pb-5 pt-4">
                {subject.trim() ? (
                  <p className="mb-2 truncate rounded-lg bg-slate-50 px-3 py-2 text-sm">
                    <span className="text-slate-500">Objet : </span>
                    <span className="font-medium text-slate-900">{renderSubject(subject, sample)}</span>
                  </p>
                ) : null}
                <div className="flex justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                  {preview ? (
                    // « sandbox » vide : le code collé ne peut ni lancer de script ni toucher au logiciel.
                    <iframe data-apercu title="Aperçu de l'e-mail" sandbox="" srcDoc={preview} className="h-[520px] bg-white" style={{ width: device === "telephone" ? 375 : "100%" }} />
                  ) : (
                    <div className="grid h-[520px] w-full place-items-center px-6 text-center text-sm text-slate-500">
                      <span>
                        <Mail size={28} className="mx-auto mb-2 text-slate-300" />
                        Collez le code HTML à gauche : l&apos;e-mail apparaît ici.
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </Card>
          </div>

          {/* 2. Les destinataires */}
          <Card>
            <CardHeader title="2. Les destinataires" hint="Tous vos clients qui ont une adresse e-mail. Décochez ceux à qui vous ne voulez pas écrire." />
            <div className="px-5 pb-5 pt-4">
              <div data-bilan-destinataires className="mb-3 flex flex-wrap gap-2 text-xs">
                <span className="tabular rounded-full bg-slate-900 px-2.5 py-1 font-semibold text-white">{plural(selected.length, "destinataire")}</span>
                <span className="tabular rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700">{plural(reachable.length, "client")} avec e-mail</span>
                {recipients.length - reachable.length ? <span className="tabular rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700">{plural(recipients.length - reachable.length, "désinscrit")}</span> : null}
                {withoutEmail ? <span className="tabular rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-500">{plural(withoutEmail, "client")} sans e-mail</span> : null}
              </div>
              {recipients.length === 0 ? (
                <p className="rounded-lg bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">Aucun client n&apos;a encore d&apos;adresse e-mail. Elle se renseigne sur le bon de commande.</p>
              ) : (
                <>
                  <div className="mb-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_220px]">
                    <label className="relative block">
                      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input className={`${inputClass} pl-9`} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rechercher un nom, un e-mail, une ville" aria-label="Rechercher un destinataire" />
                    </label>
                    <select className={inputClass} value={city} onChange={(e) => setCity(e.target.value)} aria-label="Ville">
                      <option value="">Toutes les villes</option>
                      {recipientCities.map(([key, entry]) => (
                        <option key={key} value={key}>
                          {entry.label} ({entry.count})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="mb-2 flex flex-wrap gap-2">
                    <button type="button" onClick={() => setShown(true)} className={`${buttonSecondary} px-2.5 py-1.5 text-xs`}>
                      Tout cocher
                    </button>
                    <button type="button" onClick={() => setShown(false)} className={`${buttonSecondary} px-2.5 py-1.5 text-xs`}>
                      Tout décocher
                    </button>
                    {query || city ? (
                      <button type="button" data-garder-affiches onClick={keepOnlyShown} className={`${buttonSecondary} px-2.5 py-1.5 text-xs`}>
                        Écrire seulement à ces {shown.filter((r) => !r.unsubscribed).length}
                      </button>
                    ) : null}
                  </div>
                  <ul data-destinataires className="max-h-80 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200">
                    {shown.length === 0 ? <li className="px-4 py-6 text-center text-sm text-slate-500">Aucun client ne correspond.</li> : null}
                    {shown.slice(0, 400).map((r) => (
                      <li key={r.email} className={r.unsubscribed ? "bg-slate-50" : ""}>
                        <label className={`flex items-center gap-3 px-3 py-2 ${r.unsubscribed ? "" : "cursor-pointer hover:bg-slate-50"}`}>
                          <input type="checkbox" className="h-4 w-4 shrink-0 accent-slate-900" checked={!r.unsubscribed && !excluded.has(r.email)} disabled={r.unsubscribed} onChange={() => toggle(r.email)} aria-label={`Écrire à ${r.name}`} />
                          <span className="min-w-0 flex-1">
                            <span className={`block truncate text-sm font-medium ${r.unsubscribed ? "text-slate-500" : "text-slate-900"}`}>{r.name}</span>
                            <span className="block truncate text-xs text-slate-500">
                              {r.email}
                              {r.city ? ` · ${r.city}` : ""}
                            </span>
                          </span>
                          {r.unsubscribed ? (
                            <span className="flex shrink-0 items-center gap-2">
                              <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600">Désinscrit</span>
                              <button type="button" onClick={() => void resubscribe(r.email)} className="text-xs font-medium text-slate-700 underline underline-offset-2">
                                Remettre
                              </button>
                            </span>
                          ) : null}
                        </label>
                      </li>
                    ))}
                  </ul>
                  {shown.length > 400 ? <p className="mt-1.5 text-xs text-slate-500">Les 400 premiers sont affichés ; utilisez la recherche pour trouver les autres. Tous les clients cochés recevront l&apos;e-mail.</p> : null}
                </>
              )}
            </div>
          </Card>

          {/* 3. L'envoi */}
          <Card>
            <CardHeader title="3. L'envoi" hint="Envoyez-vous d'abord un essai, relisez-le dans votre messagerie, puis envoyez à tous" />
            <div className="space-y-4 px-5 pb-5 pt-4">
              <div className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                <label className="block">
                  <span className={label}>Adresse pour l&apos;essai</span>
                  <input data-adresse-essai type="email" className={inputClass} value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="votre adresse e-mail" />
                </label>
                <button type="button" data-envoyer-essai disabled={!messageReady || !testTo.trim() || testing || busy} onClick={() => void sendTest()} className={`${buttonSecondary} h-[42px] justify-center`}>
                  {testing ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />} Envoyer un essai
                </button>
              </div>

              <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-xs leading-relaxed text-slate-600">
                {mail.gmail ? "Votre boîte Gmail accepte environ 500 e-mails par jour." : "Votre boîte d'envoi limite le nombre d'e-mails par jour."} Si la limite est atteinte, l&apos;envoi se met en pause tout seul : vous le reprenez le lendemain, là où il s&apos;est arrêté, sans doublon.
                {sentToday ? ` Déjà envoyés aujourd'hui : ${sentToday.toLocaleString("fr-FR")}.` : ""}
                {mail.from ? ` Expéditeur : ${mail.from}.` : ""}
              </p>

              {running ? (
                <div data-envoi-en-cours className={`rounded-xl border px-4 py-3 ${running.pending === 0 ? "border-emerald-200 bg-emerald-50" : running.paused ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-white"}`}>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      {running.pending === 0 ? <CheckCircle2 size={17} className="text-emerald-600" /> : busy ? <Loader2 size={17} className="animate-spin" /> : <Pause size={17} />}
                      {running.pending === 0 ? "Campagne terminée" : busy ? "Envoi en cours… gardez cette page ouverte" : "Envoi en pause"}
                    </p>
                    {busy && running.pending > 0 ? (
                      <button type="button" data-pause onClick={() => (stop.current = true)} className={`${buttonSecondary} px-2.5 py-1.5 text-xs`}>
                        <Pause size={14} /> Mettre en pause
                      </button>
                    ) : running.pending > 0 ? (
                      <button type="button" data-reprendre onClick={() => void pump(running)} className={`${buttonPrimary} px-2.5 py-1.5 text-xs`}>
                        <Play size={14} /> Reprendre l&apos;envoi
                      </button>
                    ) : null}
                  </div>
                  <Progress summary={running} />
                  {running.paused ? <p className="mt-2 text-sm text-amber-900">{running.paused}</p> : null}
                </div>
              ) : null}

              <button type="button" data-envoyer-campagne disabled={!messageReady || selected.length === 0 || busy || (!test && !mail.configured)} onClick={() => void launch()} className={`${buttonPrimary} min-h-[46px] w-full justify-center text-[15px] sm:w-auto sm:px-6`}>
                <Send size={17} /> Envoyer à {plural(selected.length, "client")}
              </button>
              {!messageReady ? <p className="text-xs text-slate-500">Il manque {!subject.trim() ? "l'objet" : "le code HTML"} pour pouvoir envoyer.</p> : null}
            </div>
          </Card>

          {/* Historique */}
          {live.length ? (
            <Card>
              <CardHeader title="Campagnes envoyées" hint="Une campagne interrompue se reprend où elle s'est arrêtée" />
              <ul data-historique className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
                {live.map((c) => (
                  <li key={c.id} className="px-5 py-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900">{c.subject}</p>
                        <p className="text-xs text-slate-500">{when(c.createdAt)}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${c.pending === 0 ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>{c.pending === 0 ? "Terminée" : `À reprendre · ${plural(c.pending, "restant")}`}</span>
                        {c.pending > 0 && !(busy && running?.id === c.id) ? (
                          <button type="button" disabled={busy} onClick={() => void pump(c)} className={`${buttonPrimary} px-2.5 py-1.5 text-xs`}>
                            <Play size={14} /> Reprendre
                          </button>
                        ) : null}
                        {c.hasHtml ? (
                          <button type="button" disabled={busy} onClick={() => void reuse(c.id)} className={`${buttonSecondary} px-2.5 py-1.5 text-xs`}>
                            <RotateCcw size={14} /> Réutiliser ce message
                          </button>
                        ) : null}
                      </div>
                    </div>
                    <div className="mt-2.5">
                      <Progress summary={c} />
                    </div>
                    {c.paused && c.pending > 0 ? <p className="mt-1.5 text-xs text-amber-900">{c.paused}</p> : null}
                    {c.failures.length ? (
                      <details className="mt-2 text-xs text-slate-600">
                        <summary className="cursor-pointer font-medium text-slate-700">Voir les {c.failed} non envoyés</summary>
                        <ul className="mt-1.5 space-y-0.5">
                          {c.failures.map((f) => (
                            <li key={f.email}>
                              {f.name} · {f.email} — {f.error}
                            </li>
                          ))}
                        </ul>
                      </details>
                    ) : null}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </>
      ) : (
        /* ───────────── Carte des clients ───────────── */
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
      )}
    </div>
  );
}
