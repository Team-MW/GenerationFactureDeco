"use client";

import { Box, Copy, Loader2, Map as MapIcon, Plus, RotateCw, Save, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { storePlans } from "@/app/plans/actions";
import { toast } from "@/lib/client";
import type { Plan, PlanItem, PlanKind } from "@/lib/plans";
import { confirmDialog } from "../ConfirmDialog";
import { inputClass } from "../orders/bits";
import { Card, buttonPrimary, buttonSecondary } from "../ui";

/** Éléments prêts à poser : zones (surfaces au sol), murs et meubles, avec des dimensions courantes en mètres. */
const PRESETS: { group: string; name: string; kind: PlanKind; w: number; d: number; h: number; color: string }[] = [
  { group: "Zones", name: "Showroom", kind: "zone", w: 10, d: 8, h: 0, color: "#bfdbfe" },
  { group: "Zones", name: "Réserve", kind: "zone", w: 6, d: 5, h: 0, color: "#fde68a" },
  { group: "Zones", name: "Caisse", kind: "zone", w: 3, d: 2, h: 0, color: "#bbf7d0" },
  { group: "Zones", name: "Bureau", kind: "zone", w: 4, d: 3, h: 0, color: "#e9d5ff" },
  { group: "Zones", name: "Entrée", kind: "zone", w: 3, d: 1.5, h: 0, color: "#fecaca" },
  { group: "Murs", name: "Mur", kind: "mur", w: 5, d: 0.2, h: 2.5, color: "#64748b" },
  { group: "Murs", name: "Cloison basse", kind: "mur", w: 3, d: 0.1, h: 1.2, color: "#94a3b8" },
  { group: "Meubles", name: "Canapé", kind: "meuble", w: 2.4, d: 1, h: 0.85, color: "#93c5fd" },
  { group: "Meubles", name: "Canapé d'angle", kind: "meuble", w: 3, d: 2, h: 0.85, color: "#a5b4fc" },
  { group: "Meubles", name: "Lit", kind: "meuble", w: 1.6, d: 2, h: 0.6, color: "#f9a8d4" },
  { group: "Meubles", name: "Table", kind: "meuble", w: 1.8, d: 0.9, h: 0.75, color: "#fdba74" },
  { group: "Meubles", name: "Buffet", kind: "meuble", w: 1.8, d: 0.45, h: 0.9, color: "#d6b28a" },
  { group: "Meubles", name: "Comptoir", kind: "meuble", w: 2, d: 0.7, h: 1.1, color: "#86efac" },
];

const SNAP = 0.1;
const snap = (n: number) => Math.round(n / SNAP) * SNAP;
const round = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const fr = (n: number) => String(round(n)).replace(".", ",");
const num = (s: string) => Number(s.replace(/\s/g, "").replace(",", "."));
const uid = () => `e${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
/** Ordre de dessin : les zones dessous (les plus grandes d'abord), puis les meubles, puis les murs. */
const layer = (item: PlanItem) => (item.kind === "zone" ? 0 : item.kind === "meuble" ? 1 : 2);
const drawOrder = (items: PlanItem[]) => [...items].sort((a, b) => layer(a) - layer(b) || b.w * b.d - a.w * a.d);

/** Éclaircit (t > 0) ou fonce (t < 0) une couleur « #rrggbb ». */
function shade(hex: string, t: number) {
  const parts = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${parts.map((c) => Math.round(t > 0 ? c + (255 - c) * t : c * (1 + t))).join(",")})`;
}

/** Champ en mètres : on tape librement (« 2,4 »), la valeur n'est prise que si elle est valide. */
function Meters({ label, value, onChange, min = 0, max = 200 }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-700">{label}</span>
      <input
        inputMode="decimal"
        aria-label={label}
        className={inputClass}
        value={draft ?? fr(value)}
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          setDraft(event.target.value);
          const n = num(event.target.value);
          if (event.target.value.trim() && Number.isFinite(n)) onChange(clamp(round(n), min, max));
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  );
}

/** Plan 2D : vu de dessus, à l'échelle. On déplace un élément en le faisant glisser, on le redimensionne par son coin. */
function Plan2D({ plan, selected, onSelect, onChange }: { plan: Plan; selected: string | null; onSelect: (id: string | null) => void; onChange: (id: string, patch: Partial<PlanItem>) => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; mode: "move" | "size"; dx: number; dy: number } | null>(null);
  const pad = 1.2;
  /** Position de la souris, en mètres dans le plan. */
  const point = (event: React.PointerEvent) => {
    const matrix = svg.current?.getScreenCTM()?.inverse();
    if (!matrix) return { x: 0, y: 0 };
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
    return { x: p.x, y: p.y };
  };
  const start = (event: React.PointerEvent, item: PlanItem, mode: "move" | "size") => {
    event.stopPropagation();
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
    const p = point(event);
    drag.current = { id: item.id, mode, dx: p.x - item.x, dy: p.y - item.y };
    onSelect(item.id);
  };
  const move = (event: React.PointerEvent) => {
    const current = drag.current;
    const item = current && plan.items.find((i) => i.id === current.id);
    if (!current || !item) return;
    const p = point(event);
    if (current.mode === "move") onChange(item.id, { x: round(clamp(snap(p.x - current.dx), 0, plan.width - item.w)), y: round(clamp(snap(p.y - current.dy), 0, plan.depth - item.d)) });
    else onChange(item.id, { w: round(clamp(snap(p.x - item.x), 0.1, plan.width - item.x)), d: round(clamp(snap(p.y - item.y), 0.1, plan.depth - item.y)) });
  };
  const stop = () => {
    drag.current = null;
  };
  const font = clamp(Math.max(plan.width, plan.depth) / 55, 0.22, 0.9);

  return (
    <svg ref={svg} data-plan-2d viewBox={`${-pad} ${-pad} ${plan.width + pad * 2} ${plan.depth + pad * 2}`} className="block h-auto max-h-[72vh] w-full touch-none select-none rounded-xl bg-slate-100" onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onPointerDown={() => onSelect(null)} role="img" aria-label={`Plan 2D : ${plan.name}`}>
      <defs>
        <pattern id="plan-grille" width="1" height="1" patternUnits="userSpaceOnUse">
          <path d="M1 0H0V1" fill="none" stroke="#e2e8f0" strokeWidth="0.03" />
        </pattern>
      </defs>
      <rect x="0" y="0" width={plan.width} height={plan.depth} fill="#fff" />
      <rect x="0" y="0" width={plan.width} height={plan.depth} fill="url(#plan-grille)" />
      <rect x="0" y="0" width={plan.width} height={plan.depth} fill="none" stroke="#0f172a" strokeWidth="0.12" />
      {/* Cotes du local */}
      <text x={plan.width / 2} y={-pad / 2.6} textAnchor="middle" fontSize={font * 1.1} fill="#475569" fontWeight="600">
        {fr(plan.width)} m
      </text>
      <text x={-pad / 2.6} y={plan.depth / 2} textAnchor="middle" fontSize={font * 1.1} fill="#475569" fontWeight="600" transform={`rotate(-90 ${-pad / 2.6} ${plan.depth / 2})`}>
        {fr(plan.depth)} m
      </text>
      {drawOrder(plan.items).map((item) => {
        const active = item.id === selected;
        const small = Math.min(item.w, item.d) < font * 2.6;
        const size = clamp(Math.min(item.w / Math.max(4, item.name.length * 0.62), item.d / 2.4), font * 0.55, font * 1.25);
        return (
          <g key={item.id} data-element={item.name} onPointerDown={(event) => start(event, item, "move")} style={{ cursor: "move" }}>
            <rect x={item.x} y={item.y} width={item.w} height={item.d} rx={item.kind === "meuble" ? 0.08 : 0} fill={item.kind === "zone" ? shade(item.color, 0.35) : item.color} stroke={active ? "#0f172a" : shade(item.color, -0.35)} strokeWidth={active ? 0.09 : 0.04} strokeDasharray={item.kind === "zone" && !active ? "0.25 0.15" : undefined} />
            {item.kind !== "mur" ? (
              <text x={item.x + item.w / 2} y={item.y + item.d / 2 - (small ? 0 : size * 0.15)} textAnchor="middle" dominantBaseline="middle" fontSize={size} fontWeight="600" fill="#0f172a" pointerEvents="none">
                {item.name}
              </text>
            ) : null}
            {item.kind !== "mur" && !small ? (
              <text x={item.x + item.w / 2} y={item.y + item.d / 2 + size * 0.95} textAnchor="middle" dominantBaseline="middle" fontSize={size * 0.7} fill="#475569" pointerEvents="none">
                {fr(item.w)} × {fr(item.d)} m{item.kind === "zone" ? ` · ${fr(Math.round(item.w * item.d * 10) / 10)} m²` : ""}
              </text>
            ) : null}
            {active ? <rect data-poignee x={item.x + item.w - font * 0.45} y={item.y + item.d - font * 0.45} width={font * 0.9} height={font * 0.9} rx={font * 0.15} fill="#0f172a" stroke="#fff" strokeWidth="0.04" style={{ cursor: "nwse-resize" }} onPointerDown={(event) => start(event, item, "size")} /> : null}
          </g>
        );
      })}
    </svg>
  );
}

/** Plan 3D : le même dessin en volume (vue en perspective isométrique), qu'on fait tourner par quarts de tour. */
function Plan3D({ plan, turn }: { plan: Plan; turn: number }) {
  const scene = useMemo(() => {
    // Quart de tour autour du local : (x, y) → (profondeur − y − d, x), largeur et profondeur échangées.
    let width = plan.width;
    let depth = plan.depth;
    let items = plan.items.map((item) => ({ ...item }));
    for (let i = 0; i < turn; i += 1) {
      items = items.map((item) => ({ ...item, x: depth - item.y - item.d, y: item.x, w: item.d, d: item.w }));
      [width, depth] = [depth, width];
    }
    const cos = Math.cos(Math.PI / 6);
    const sin = Math.sin(Math.PI / 6);
    const project = (x: number, y: number, z: number) => [(x - y) * cos, (x + y) * sin - z] as const;
    const wall = 2.5;
    const corners = [project(0, 0, wall), project(width, 0, 0), project(0, depth, 0), project(width, depth, 0), project(width, 0, wall), project(0, depth, wall)];
    const xs = corners.map((c) => c[0]);
    const ys = corners.map((c) => c[1]);
    const margin = 0.8;
    const box = { x: Math.min(...xs) - margin, y: Math.min(...ys) - margin, w: Math.max(...xs) - Math.min(...xs) + margin * 2, h: Math.max(...ys) - Math.min(...ys) + margin * 2 };
    const poly = (points: (readonly [number, number])[]) => points.map((p) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`).join(" ");
    return { width, depth, items, project, poly, box, wall };
  }, [plan, turn]);
  const { width, depth, items, project, poly, box, wall } = scene;
  const font = clamp(Math.max(width, depth) / 50, 0.22, 0.8);
  // Du fond vers l'avant : ce qui est près de l'observateur est dessiné en dernier.
  const solids = items.filter((item) => item.kind !== "zone").sort((a, b) => a.x + a.w / 2 + a.y + a.d / 2 - (b.x + b.w / 2 + b.y + b.d / 2));
  const zones = items.filter((item) => item.kind === "zone").sort((a, b) => b.w * b.d - a.w * a.d);

  return (
    <svg data-plan-3d viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} className="block h-auto max-h-[72vh] w-full rounded-xl bg-gradient-to-b from-slate-100 to-slate-200" role="img" aria-label={`Plan 3D : ${plan.name}`}>
      {/* Sol et les deux murs du fond */}
      <polygon points={poly([project(0, 0, 0), project(width, 0, 0), project(width, depth, 0), project(0, depth, 0)])} fill="#f8fafc" stroke="#94a3b8" strokeWidth="0.05" />
      <polygon points={poly([project(0, 0, 0), project(width, 0, 0), project(width, 0, wall), project(0, 0, wall)])} fill="#e2e8f0" stroke="#94a3b8" strokeWidth="0.04" />
      <polygon points={poly([project(0, 0, 0), project(0, depth, 0), project(0, depth, wall), project(0, 0, wall)])} fill="#cbd5e1" stroke="#94a3b8" strokeWidth="0.04" />
      {zones.map((item) => {
        const center = project(item.x + item.w / 2, item.y + item.d / 2, 0);
        return (
          <g key={item.id}>
            <polygon points={poly([project(item.x, item.y, 0), project(item.x + item.w, item.y, 0), project(item.x + item.w, item.y + item.d, 0), project(item.x, item.y + item.d, 0)])} fill={shade(item.color, 0.25)} stroke={shade(item.color, -0.3)} strokeWidth="0.04" />
            <text x={center[0]} y={center[1]} textAnchor="middle" dominantBaseline="middle" fontSize={clamp(Math.min(item.w, item.d) / 5, font * 0.7, font * 1.6)} fontWeight="700" fill={shade(item.color, -0.6)} opacity="0.85">
              {item.name}
            </text>
          </g>
        );
      })}
      {solids.map((item) => {
        const { x, y, w, d, h } = item;
        const top = project(x + w / 2, y + d / 2, h);
        return (
          <g key={item.id} data-volume={item.name}>
            {/* Face de droite (côté x), face de gauche (côté y), dessus */}
            <polygon points={poly([project(x + w, y, 0), project(x + w, y + d, 0), project(x + w, y + d, h), project(x + w, y, h)])} fill={shade(item.color, -0.28)} stroke={shade(item.color, -0.5)} strokeWidth="0.025" />
            <polygon points={poly([project(x, y + d, 0), project(x + w, y + d, 0), project(x + w, y + d, h), project(x, y + d, h)])} fill={shade(item.color, -0.14)} stroke={shade(item.color, -0.5)} strokeWidth="0.025" />
            <polygon points={poly([project(x, y, h), project(x + w, y, h), project(x + w, y + d, h), project(x, y + d, h)])} fill={shade(item.color, 0.15)} stroke={shade(item.color, -0.5)} strokeWidth="0.025" />
            {item.kind === "meuble" && Math.min(w, d) >= 0.6 ? (
              <text x={top[0]} y={top[1]} textAnchor="middle" dominantBaseline="middle" fontSize={font * 0.75} fontWeight="600" fill="#0f172a">
                {item.name}
              </text>
            ) : null}
          </g>
        );
      })}
    </svg>
  );
}

/** Plans du magasin : onglets des plans, bascule 2D / 3D, éléments à poser et fiche de l'élément choisi. */
export default function PlanBoard({ initial }: { initial: Plan[] }) {
  const [plans, setPlans] = useState(initial);
  const [saved, setSaved] = useState(() => JSON.stringify(initial));
  const [current, setCurrent] = useState(initial[0]?.id ?? "");
  const [view, setView] = useState<"2d" | "3d">("2d");
  const [turn, setTurn] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(plans) !== saved;
  const plan = plans.find((p) => p.id === current) ?? plans[0];
  const item = plan?.items.find((i) => i.id === selected);

  // Quitter la page avec des modifications non enregistrées : le navigateur demande confirmation.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const updatePlan = (patch: Partial<Plan>) => setPlans((all) => all.map((p) => (p.id === plan.id ? { ...p, ...patch } : p)));
  const updateItem = (id: string, patch: Partial<PlanItem>) => updatePlan({ items: plan.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });
  const add = (preset: (typeof PRESETS)[number]) => {
    const w = Math.min(preset.w, plan.width);
    const d = Math.min(preset.d, plan.depth);
    // Posé au milieu, décalé à chaque ajout pour ne pas empiler les éléments.
    const offset = (plan.items.length % 6) * 0.5;
    const next: PlanItem = { id: uid(), name: preset.name, kind: preset.kind, w, d, h: preset.h, color: preset.color, x: round(clamp(snap((plan.width - w) / 2 + offset), 0, plan.width - w)), y: round(clamp(snap((plan.depth - d) / 2 + offset), 0, plan.depth - d)) };
    updatePlan({ items: [...plan.items, next] });
    setSelected(next.id);
    setView("2d");
  };
  /** Changer la taille du local : les éléments qui dépasseraient sont ramenés à l'intérieur. */
  const resize = (patch: { width?: number; depth?: number }) => {
    const width = patch.width ?? plan.width;
    const depth = patch.depth ?? plan.depth;
    updatePlan({
      width,
      depth,
      items: plan.items.map((i) => {
        const w = Math.min(i.w, width);
        const d = Math.min(i.d, depth);
        return { ...i, w, d, x: round(clamp(i.x, 0, width - w)), y: round(clamp(i.y, 0, depth - d)) };
      }),
    });
  };
  const save = async () => {
    setBusy(true);
    const result = await storePlans(plans);
    setBusy(false);
    if (!result.ok) return void toast(result.error, "error");
    setPlans(result.data);
    setSaved(JSON.stringify(result.data));
    toast("Plans enregistrés");
  };
  const addPlan = () => {
    const id = `plan${Date.now().toString(36)}`;
    setPlans((all) => [...all, { id, name: `Plan ${all.length + 1}`, width: 20, depth: 12, items: [] }]);
    setCurrent(id);
    setSelected(null);
  };
  if (!plan) return null;
  const surface = plan.items.filter((i) => i.kind === "zone").reduce((total, i) => total + i.w * i.d, 0);
  const groups = [...new Set(PRESETS.map((p) => p.group))];

  return (
    <div className="space-y-4" data-plans>
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Plans" className="flex flex-wrap gap-1.5">
          {plans.map((p) => (
            <button key={p.id} type="button" role="tab" aria-selected={p.id === plan.id} onClick={() => (setCurrent(p.id), setSelected(null))} className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition ${p.id === plan.id ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-700 hover:border-slate-400"}`}>
              {p.name}
            </button>
          ))}
          {plans.length < 12 ? (
            <button type="button" onClick={addPlan} className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-600 hover:border-slate-500 hover:text-slate-900">
              <Plus size={15} /> Nouveau plan
            </button>
          ) : null}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {dirty ? <span className="text-xs font-medium text-amber-700">Modifications non enregistrées</span> : null}
          <button type="button" disabled={busy || !dirty} onClick={save} className={buttonPrimary}>
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Enregistrer
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <div role="radiogroup" aria-label="Type de plan" className="inline-flex overflow-hidden rounded-lg border border-slate-300 bg-white">
              {(
                [
                  ["2d", "Plan 2D", MapIcon],
                  ["3d", "Plan 3D", Box],
                ] as const
              ).map(([value, label, Icon]) => (
                <button key={value} type="button" role="radio" aria-checked={view === value} data-vue-plan={value} onClick={() => setView(value)} className={`inline-flex min-h-[40px] items-center gap-1.5 px-4 text-sm font-medium transition ${view === value ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-50"}`}>
                  <Icon size={16} /> {label}
                </button>
              ))}
            </div>
            <p className="text-sm text-slate-600" data-resume-plan>
              {fr(plan.width)} × {fr(plan.depth)} m · <span className="font-medium text-slate-900">{fr(Math.round(plan.width * plan.depth))} m²</span>
              {surface ? ` · ${fr(Math.round(surface))} m² de zones` : ""} · {plan.items.length} élément{plan.items.length > 1 ? "s" : ""}
            </p>
            {view === "3d" ? (
              <button type="button" onClick={() => setTurn((t) => (t + 1) % 4)} className={buttonSecondary}>
                <RotateCw size={16} /> Tourner la vue
              </button>
            ) : null}
          </div>
          <div className="p-3">
            {view === "2d" ? <Plan2D plan={plan} selected={selected} onSelect={setSelected} onChange={updateItem} /> : <Plan3D plan={plan} turn={turn} />}
            <p className="mt-2 text-xs text-slate-500">
              {view === "2d"
                ? plan.items.length
                  ? "Faites glisser un élément pour le déplacer ; tirez son coin noir pour changer sa taille. Un carreau = 1 mètre."
                  : "Plan vide : donnez d'abord les dimensions du local à droite, puis ajoutez les zones, les murs et les meubles."
                : "Le plan 3D reprend le plan 2D. Pour modifier, revenez sur « Plan 2D »."}
            </p>
          </div>
        </Card>

        <div className="space-y-4">
          <Card className="p-4">
            <h2 className="text-sm font-semibold text-slate-900">Le local</h2>
            <label className="mt-3 block">
              <span className="mb-1 block text-xs font-medium text-slate-700">Nom du plan</span>
              <input className={inputClass} aria-label="Nom du plan" value={plan.name} maxLength={40} onChange={(event) => updatePlan({ name: event.target.value })} />
            </label>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Meters key={`${plan.id}-w`} label="Largeur (m)" value={plan.width} min={2} onChange={(width) => resize({ width })} />
              <Meters key={`${plan.id}-d`} label="Profondeur (m)" value={plan.depth} min={2} onChange={(depth) => resize({ depth })} />
            </div>
            {plans.length > 1 ? (
              <button
                type="button"
                onClick={async () => {
                  if (!(await confirmDialog({ title: `Supprimer le plan « ${plan.name} » ?`, message: "Ses zones, ses murs et ses meubles seront effacés à l'enregistrement.", confirmLabel: "Supprimer", tone: "danger" }))) return;
                  const rest = plans.filter((p) => p.id !== plan.id);
                  setPlans(rest);
                  setCurrent(rest[0].id);
                  setSelected(null);
                }}
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 underline-offset-2 hover:underline"
              >
                <Trash2 size={13} /> Supprimer ce plan
              </button>
            ) : null}
          </Card>

          {item ? (
            <Card className="p-4" data-fiche-element>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">Élément choisi</h2>
                <div className="flex gap-1">
                  <button
                    type="button"
                    aria-label="Dupliquer cet élément"
                    title="Dupliquer"
                    onClick={() => {
                      const copy = { ...item, id: uid(), x: round(clamp(item.x + 0.5, 0, plan.width - item.w)), y: round(clamp(item.y + 0.5, 0, plan.depth - item.d)) };
                      updatePlan({ items: [...plan.items, copy] });
                      setSelected(copy.id);
                    }}
                    className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  >
                    <Copy size={16} />
                  </button>
                  <button type="button" aria-label="Tourner cet élément d'un quart de tour" title="Tourner d'un quart de tour" onClick={() => updateItem(item.id, { w: Math.min(item.d, plan.width), d: Math.min(item.w, plan.depth), x: round(clamp(item.x, 0, plan.width - Math.min(item.d, plan.width))), y: round(clamp(item.y, 0, plan.depth - Math.min(item.w, plan.depth))) })} className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900">
                    <RotateCw size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label="Retirer cet élément"
                    title="Retirer"
                    onClick={() => {
                      updatePlan({ items: plan.items.filter((i) => i.id !== item.id) });
                      setSelected(null);
                    }}
                    className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
              <label className="mt-3 block">
                <span className="mb-1 block text-xs font-medium text-slate-700">Nom</span>
                <input className={inputClass} aria-label="Nom de l'élément" value={item.name} maxLength={40} onChange={(event) => updateItem(item.id, { name: event.target.value })} />
              </label>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Meters key={`${item.id}-w`} label="Largeur (m)" value={item.w} min={0.1} max={plan.width - item.x} onChange={(w) => updateItem(item.id, { w })} />
                <Meters key={`${item.id}-d`} label="Profondeur (m)" value={item.d} min={0.1} max={plan.depth - item.y} onChange={(d) => updateItem(item.id, { d })} />
                {item.kind !== "zone" ? <Meters key={`${item.id}-h`} label="Hauteur (m)" value={item.h} min={0.05} max={6} onChange={(h) => updateItem(item.id, { h })} /> : null}
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-700">Couleur</span>
                  <input type="color" aria-label="Couleur de l'élément" value={item.color} onChange={(event) => updateItem(item.id, { color: event.target.value })} className="h-10 w-full cursor-pointer rounded-lg border border-slate-200 bg-white p-1" />
                </label>
              </div>
              <p className="mt-3 text-xs text-slate-500">
                À {fr(item.x)} m du mur de gauche et {fr(item.y)} m du mur du haut{item.kind === "zone" ? ` · ${fr(Math.round(item.w * item.d * 10) / 10)} m²` : ""}.
              </p>
            </Card>
          ) : null}

          <Card className="p-4">
            <h2 className="text-sm font-semibold text-slate-900">Ajouter au plan</h2>
            {groups.map((group) => (
              <div key={group} className="mt-3">
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{group}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {PRESETS.filter((p) => p.group === group).map((preset) => (
                    <button key={preset.name} type="button" onClick={() => add(preset)} title={`${fr(preset.w)} × ${fr(preset.d)} m`} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800 transition hover:border-slate-500">
                      <span className="h-3 w-3 rounded-sm" style={{ background: preset.color }} /> {preset.name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </Card>
        </div>
      </div>
    </div>
  );
}
