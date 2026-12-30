"use client";

import { Check, Loader2, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { adjustStock, createArticle, deleteArticle, saveTransport, setArticleTransport, updateArticle } from "@/app/commandes/actions";
import { toast } from "@/lib/client";
import { useRouter } from "next/navigation";
import { confirmDialog } from "../ConfirmDialog";
import { eur } from "@/lib/format";
import { LOCATIONS, dimensionsWithSide } from "@/lib/orders/logic";
import { coefficientPrice, priceAfterCost, recommend, type ChargeRate, type PricingSettings, type Transport } from "@/lib/orders/pricing";
import type { StockRow } from "@/lib/orders/stock";
import type { Article } from "@/lib/orders/types";
import { buttonPrimary, buttonSecondary } from "../ui";
import { useAction } from "./OrderActions";
import { inputClass } from "./bits";

export type { StockRow } from "@/lib/orders/stock";

const num = (s: string) => Number(String(s).replace(",", ".")) || 0;

const NEW = "__nouveau__";

// Liste déroulante des valeurs déjà utilisées (fournisseurs, catégories), avec « + Nouveau… » pour en saisir une autre.
// Une valeur saisie une fois se retrouve ensuite dans la liste de tous les produits.
function ChoiceField({ label, choices, value, onChange, empty, create, placeholder }: { label: string; choices: string[]; value: string; onChange: (value: string) => void; empty: string; create: string; placeholder: string }) {
  // Saisie libre : demandée par « + Nouveau… », ou d'office tant qu'aucune valeur n'existe.
  const [typing, setTyping] = useState(choices.length === 0);
  if (typing)
    return (
      <span className="flex gap-2">
        <input className={inputClass} aria-label={label} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} autoFocus={choices.length > 0} />
        {choices.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              setTyping(false);
              if (!choices.includes(value)) onChange("");
            }}
            className={`${buttonSecondary} shrink-0 px-3`}
          >
            Liste
          </button>
        ) : null}
      </span>
    );
  return (
    <select
      className={inputClass}
      aria-label={label}
      value={value}
      onChange={(e) => {
        if (e.target.value === NEW) {
          setTyping(true);
          onChange("");
        } else onChange(e.target.value);
      }}
    >
      <option value="">{empty}</option>
      {/* Valeur de la fiche absente de la liste (ne devrait pas arriver) : on la garde visible plutôt que de l'effacer. */}
      {value && !choices.includes(value) ? <option value={value}>{value}</option> : null}
      {choices.map((choice) => (
        <option key={choice} value={choice}>
          {choice}
        </option>
      ))}
      <option value={NEW}>{create}</option>
    </select>
  );
}

/** Réglages du magasin dont la fiche a besoin pour proposer le prix de vente et le prix plancher. */
export interface PriceEngine {
  pricing: PricingSettings;
  charges: ChargeRate;
}

const frDate = (date: string) => date.split("-").reverse().join("/");
const todayIso = () => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date());

export function ArticleForm({ article, categories, suppliers = [], transports = [], engine, onClose }: { article?: Article; categories: string[]; suppliers?: string[]; transports?: Transport[]; engine?: PriceEngine; onClose: () => void }) {
  const { pending, run } = useAction();
  const [name, setName] = useState(article?.name ?? "");
  const [reference, setReference] = useState(article?.reference ?? "");
  const [category, setCategory] = useState(article?.category ?? "");
  const [dimensions, setDimensions] = useState(article?.dimensions ?? "");
  const [color, setColor] = useState(article?.color ?? "");
  const [price, setPrice] = useState(article && article.price > 0 ? String(article.price) : "");
  const [cost, setCost] = useState(article && article.cost > 0 ? String(article.cost) : "");
  const [supplier, setSupplier] = useState(article?.supplier ?? "");
  const [fabric, setFabric] = useState(article?.fabric ?? "");
  const [colorCode, setColorCode] = useState(article?.colorCode ?? "");
  const [orientation, setOrientation] = useState(article?.orientation ?? "");
  const [showroom, setShowroom] = useState(article?.showroom ? String(article.showroom) : "");
  const [location, setLocation] = useState(article?.location ?? "");
  const [stock, setStock] = useState("0");
  // Autres versions du même produit (couleur, côté) créées en même temps que l'enregistrement, chacune avec sa quantité.
  const [variants, setVariants] = useState<{ key: number; color: string; orientation: string; stock: string }[]>([]);
  const addVariant = () => setVariants((list) => [...list, { key: (list.at(-1)?.key ?? 0) + 1, color: "", orientation: list.at(-1)?.orientation ?? orientation, stock: "1" }]);
  const setVariant = (key: number, change: { color?: string; orientation?: string; stock?: string }) => setVariants((list) => list.map((v) => (v.key === key ? { ...v, ...change } : v)));
  // Le côté ne se pose que pour ce qui peut être un angle : pas pour une chaise ou une table.
  const hasSides = !category || /canap|angle|salon/i.test(category) || orientation !== "";
  // Le côté est aussi écrit dans les dimensions : c'est là qu'on le lit dans le stock et sur le bon de commande.
  const changeSide = (next: string) => {
    setOrientation(next);
    setDimensions(dimensionsWithSide(dimensions, next));
  };
  // Prix de vente : il suit le prix d'achat (× coefficient du magasin) tant que personne ne l'a saisi à la main.
  // Tous les chiffres viennent du moteur (lib/orders/pricing.ts) : la fiche ne fait que les afficher.
  const coefficient = engine?.pricing.saleCoefficient ?? 2;
  const autoPrice = coefficientPrice(num(cost), coefficient);
  // true tant que le prix affiché est le prix automatique (ou vide) : il continue alors de suivre le prix d'achat.
  const [follows, setFollows] = useState(() => !article || article.price <= 0 || article.price === priceAfterCost(0, 0, article.cost, coefficient));
  const changeCost = (next: string) => {
    setCost(next);
    if (!follows) return;
    const auto = coefficientPrice(num(next), coefficient);
    setPrice(auto > 0 ? String(auto).replace(".", ",") : "");
  };
  const changePrice = (next: string) => {
    setPrice(next);
    // Champ vidé = retour au prix automatique ; toute autre saisie est un prix choisi par le magasin.
    setFollows(next.trim() === "");
  };
  const advice = engine && num(cost) > 0 ? recommend({ ...(article ?? {}), cost: num(cost), price: num(price) }, engine.charges, engine.pricing) : null;
  // Camion (ou conteneur) qui a livré le produit : son coût est réparti entre toutes les pièces qu'il contenait (voir calcule.md, section 4).
  const knownTruck = article && transports.some((t) => t.id === article.truckId) ? article.truckId : "";
  const [truck, setTruck] = useState(knownTruck);
  const [truckQty, setTruckQty] = useState(knownTruck && article?.truckQty ? String(article.truckQty) : "");
  // Nouveau camion : défini par sa date d'arrivée et son fournisseur ; le nom est proposé d'après les deux.
  const [truckDate, setTruckDate] = useState(todayIso);
  const [truckName, setTruckName] = useState<string | null>(null);
  const [truckCost, setTruckCost] = useState("");
  const suggestedName = [supplier.trim() || "Camion", frDate(truckDate)].join(" · ");
  // Pièces de ce produit dans le camion : ce qui est saisi, sinon le stock initial, sinon 1.
  const pieces = Math.max(1, Math.floor(num(truckQty)) || Math.floor(num(stock)) || 1);
  // Arrivage à venir (choisi dans la liste, ou nouveau camion daté dans le futur) : les pièces n'entrent en stock qu'à sa réception.
  const upcoming = truck === NEW ? truckDate > todayIso() : !!transports.find((t) => t.id === truck)?.expected;
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    run(
      async () => {
        // Le nouveau camion est créé en premier : si son nom est refusé, rien d'autre n'est enregistré.
        let truckId = truck;
        if (truck === NEW) {
          const created = await saveTransport({ number: (truckName ?? suggestedName).trim() || suggestedName, date: truckDate, cost: num(truckCost), expected: upcoming });
          if (!created.ok) return created;
          truckId = created.data;
          setTruck(truckId);
        }
        const attach = truckId !== knownTruck && truckId !== "";
        // Arrivage à venir : les autres versions entreront en stock à sa réception, comme le produit.
        const others = variants.map((v) => ({ color: v.color, orientation: hasSides ? v.orientation : "", stock: attach && upcoming ? 0 : Math.floor(num(v.stock)) }));
        const result = article
          ? await updateArticle(article.id, { name, reference, category, dimensions, color, price: num(price), cost: num(cost), supplier, fabric, colorCode, orientation, showroom: Math.floor(num(showroom)), location }, others)
          : await createArticle({ name, reference, category, dimensions, color, price: num(price), cost: num(cost), supplier, fabric, colorCode, orientation, showroom: Math.floor(num(showroom)), location, stock: upcoming ? 0 : Math.floor(num(stock)) }, others);
        if (!result.ok) return result;
        const articleId = result.data.id;
        if (truckId !== knownTruck || (truckId && pieces !== article?.truckQty)) {
          const attached = await setArticleTransport(articleId, truckId, pieces);
          if (!attached.ok) return attached;
        }
        if (attach)
          for (const [index, variantId] of result.data.variants.entries()) {
            const quantity = Math.floor(num(variants[index].stock));
            if (quantity <= 0) continue;
            const attached = await setArticleTransport(variantId, truckId, quantity);
            if (!attached.ok) return attached;
          }
        onClose();
        return result;
      },
      `${article ? "Produit modifié" : "Produit ajouté au stock"}${variants.length ? ` + ${variants.length} autre${variants.length > 1 ? "s" : ""} version${variants.length > 1 ? "s" : ""}` : ""}`,
    );
  };
  return (
    <form onSubmit={submit} className="grid grid-cols-2 gap-3 border-b border-slate-100 bg-slate-50 p-4 sm:grid-cols-6">
      <p className="col-span-2 text-xs text-slate-600 sm:col-span-6">
        Seul le nom est obligatoire. Le reste peut être ajouté plus tard : cliquez sur le crayon à côté du produit, ou retrouvez les fiches incomplètes avec le filtre « Fiches à compléter ».
      </p>
      <label className="col-span-2 sm:col-span-3">
        <span className="mb-1 block text-xs font-medium text-slate-700">Nom du produit</span>
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      </label>
      <label className="col-span-2 sm:col-span-3">
        <span className="mb-1 block text-xs font-medium text-slate-700">Catégorie</span>
        <ChoiceField label="Catégorie" choices={categories} value={category} onChange={setCategory} empty="Automatique, d'après le nom" create="+ Nouvelle catégorie…" placeholder="Ex. : Canapés" />
      </label>
      <label className="col-span-2 sm:col-span-2">
        <span className="mb-1 block text-xs font-medium text-slate-700">Dimensions / configuration</span>
        <input className={inputClass} placeholder="Ex. : 300 × 200 cm" value={dimensions} onChange={(e) => setDimensions(e.target.value)} />
      </label>
      <label className="col-span-2 sm:col-span-2">
        <span className="mb-1 block text-xs font-medium text-slate-700">Coloris</span>
        <input className={inputClass} value={color} onChange={(e) => setColor(e.target.value)} />
      </label>
      <label className="col-span-2 sm:col-span-2">
        <span className="mb-1 block text-xs font-medium text-slate-700">Référence</span>
        <input className={inputClass} value={reference} onChange={(e) => setReference(e.target.value)} />
      </label>
      <label>
        <span className="mb-1 block text-xs font-medium text-slate-700">Prix TTC (€)</span>
        <input className={inputClass} inputMode="decimal" placeholder={`Auto : achat × ${String(coefficient).replace(".", ",")}`} aria-label="Prix de vente TTC" value={price} onChange={(e) => changePrice(e.target.value)} />
      </label>
      <label className="col-span-2 sm:col-span-2">
        <span className="mb-1 block text-xs font-medium text-slate-700">Fournisseur</span>
        <ChoiceField label="Fournisseur" choices={suppliers} value={supplier} onChange={setSupplier} empty="Aucun fournisseur" create="+ Nouveau fournisseur…" placeholder="Nom du fournisseur" />
      </label>
      <label>
        <span className="mb-1 block text-xs font-medium text-slate-700">Tissu / gamme</span>
        <input className={inputClass} placeholder="Ex. : Cremona" value={fabric} onChange={(e) => setFabric(e.target.value)} />
      </label>
      <label>
        <span className="mb-1 block text-xs font-medium text-slate-700">Code couleur fournisseur</span>
        <input className={inputClass} placeholder="Ex. : 02" value={colorCode} onChange={(e) => setColorCode(e.target.value)} />
      </label>
      <label>
        <span className="mb-1 block text-xs font-medium text-slate-700">Côté de l&apos;angle</span>
        <select className={inputClass} value={orientation} aria-label="Côté de l'angle" onChange={(e) => changeSide(e.target.value)}>
          <option value="">Sans objet</option>
          <option value="AD">Angle droit (AD)</option>
          <option value="AG">Angle gauche (AG)</option>
          {orientation && orientation !== "AD" && orientation !== "AG" ? <option value={orientation}>{orientation} (à vérifier)</option> : null}
        </select>
      </label>
      <label>
        <span className="mb-1 block text-xs font-medium text-slate-700">Dépôt</span>
        <select className={inputClass} aria-label="Dépôt" value={location} onChange={(e) => setLocation(e.target.value)}>
          <option value="">Non renseigné</option>
          {Object.entries(LOCATIONS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="mb-1 block text-xs font-medium text-slate-700">Dont au showroom</span>
        <input className={inputClass} inputMode="numeric" placeholder="0" value={showroom} onChange={(e) => setShowroom(e.target.value)} />
      </label>
      <label>
        <span className="mb-1 block text-xs font-medium text-slate-700">Prix d&apos;achat (€)</span>
        <input className={inputClass} inputMode="decimal" placeholder="Facultatif" aria-label="Prix d'achat" value={cost} onChange={(e) => changeCost(e.target.value)} />
      </label>
      {article ? null : (
        <label>
          <span className="mb-1 block text-xs font-medium text-slate-700">Stock initial</span>
          <input className={inputClass} inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value)} />
        </label>
      )}
      {autoPrice > 0 ? (
        <div data-prix-auto className="col-span-2 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 sm:col-span-6">
          <span>
            Prix de vente automatique (achat × {String(coefficient).replace(".", ",")}) : <strong className="tabular text-slate-900">{eur(autoPrice)}</strong>
          </span>
          {advice ? (
            <span>
              Prix plancher (minimum) : <strong className="tabular text-slate-900">{eur(advice.floorTtc)}</strong>
            </span>
          ) : null}
          {advice ? (
            <span className="text-slate-500">
              coût de revient {eur(advice.cost)} (achat + transport){engine && engine.charges.rate > 0 ? ` + ${Math.round(engine.charges.rate * 100)} % de frais du magasin` : ""}
            </span>
          ) : null}
          {advice?.current ? (
            <span data-reste className={`font-medium ${advice.current.net < 0 ? "text-rose-700" : "text-emerald-700"}`}>
              {advice.current.net < 0 ? `À ce prix de vente : perte de ${eur(-advice.current.net)} par pièce, il est sous le prix plancher.` : `À ce prix de vente : il reste ${eur(advice.current.net)} par pièce, tous frais payés.`}
            </span>
          ) : null}
          {num(price) !== autoPrice ? (
            <button
              type="button"
              onClick={() => {
                setPrice(String(autoPrice).replace(".", ","));
                setFollows(true);
              }}
              className="font-medium text-slate-900 underline underline-offset-2">
              Remettre le prix automatique
            </button>
          ) : null}
        </div>
      ) : null}
      <label className="col-span-2 sm:col-span-3">
        <span className="mb-1 block text-xs font-medium text-slate-700">Camion d&apos;arrivée (transport)</span>
        <select className={inputClass} aria-label="Camion d'arrivée" value={truck} onChange={(e) => setTruck(e.target.value)}>
          <option value="">Aucun camion pour l&apos;instant</option>
          {[...transports]
            .sort((a, b) => b.date.localeCompare(a.date) || a.number.localeCompare(b.number, "fr"))
            .map((t) => (
              <option key={t.id} value={t.id}>
                {[t.number, t.date && !t.number.includes(frDate(t.date)) ? frDate(t.date) : "", t.cost > 0 ? eur(t.cost) : "coût à renseigner", t.expected ? "à venir" : ""].filter(Boolean).join(" · ")}
              </option>
            ))}
          <option value={NEW}>+ Nouveau camion…</option>
        </select>
      </label>
      {truck ? (
        <label>
          <span className="mb-1 block text-xs font-medium text-slate-700">Pièces dans ce camion</span>
          <input className={inputClass} inputMode="numeric" aria-label="Pièces dans ce camion" placeholder={String(pieces)} value={truckQty} onChange={(e) => setTruckQty(e.target.value.replace(/\D/g, "").slice(0, 5))} />
        </label>
      ) : null}
      {truck === NEW ? (
        <>
          <label>
            <span className="mb-1 block text-xs font-medium text-slate-700">Date d&apos;arrivée</span>
            <input type="date" className={inputClass} aria-label="Date d'arrivée du camion" value={truckDate} onChange={(e) => setTruckDate(e.target.value || todayIso())} />
          </label>
          <label className="col-span-2 sm:col-span-3">
            <span className="mb-1 block text-xs font-medium text-slate-700">Nom du camion</span>
            <input className={inputClass} aria-label="Nom du camion" value={truckName ?? suggestedName} onChange={(e) => setTruckName(e.target.value)} />
          </label>
          <label className="col-span-2">
            <span className="mb-1 block text-xs font-medium text-slate-700">Prix global du camion (€ HT)</span>
            <input className={inputClass} inputMode="decimal" aria-label="Prix global du camion" placeholder="Plus tard si inconnu" value={truckCost} onChange={(e) => setTruckCost(e.target.value)} />
          </label>
        </>
      ) : null}
      {upcoming ? (
        <p className="col-span-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 sm:col-span-6">
          Ce camion n&apos;est pas encore arrivé : {article ? "ses" : `les ${pieces}`} pièce{article || pieces > 1 ? "s" : ""} n&apos;entre{article || pieces > 1 ? "nt" : ""} pas en stock maintenant. Elles y entreront au clic sur « Arrivé » (Stock › Transports ou « À commander »).
        </p>
      ) : null}
      {truck ? (
        <p className="col-span-2 text-xs text-slate-600 sm:col-span-6">
          Le prix global du camion est divisé entre toutes les pièces qu&apos;il contenait. Il se complète ou se corrige dans Stock › Transports.
        </p>
      ) : null}
      <div data-versions className="col-span-2 rounded-lg border border-slate-200 bg-white p-3 sm:col-span-6">
        <p className="text-sm font-medium text-slate-900">{hasSides ? "Autres couleurs ou autre côté disponibles" : "Autres couleurs disponibles"}</p>
        <p className="mt-0.5 text-xs text-slate-600">
          Une ligne par version, avec sa quantité. Le nom, le prix, le fournisseur et les dimensions sont repris de cette fiche.
        </p>
        {variants.map((variant, index) => (
          <div key={variant.key} data-version className="mt-2 flex flex-wrap items-end gap-2">
            <label className="w-full sm:w-72">
              <span className="mb-1 block text-xs font-medium text-slate-700">Couleur</span>
              <input className={inputClass} aria-label={`Couleur de la version ${index + 1}`} placeholder={color ? `Même couleur (${color})` : "Ex. : Gris"} value={variant.color} onChange={(e) => setVariant(variant.key, { color: e.target.value })} autoFocus />
            </label>
            {hasSides ? (
              <label className="w-36 sm:w-40">
                <span className="mb-1 block text-xs font-medium text-slate-700">Côté</span>
                <select className={inputClass} aria-label={`Côté de la version ${index + 1}`} value={variant.orientation} onChange={(e) => setVariant(variant.key, { orientation: e.target.value })}>
                  <option value="">Sans côté</option>
                  <option value="AD">Angle droit</option>
                  <option value="AG">Angle gauche</option>
                </select>
              </label>
            ) : null}
            <label className="w-20 sm:w-24">
              <span className="mb-1 block text-xs font-medium text-slate-700">Quantité</span>
              <input className={`${inputClass} text-center`} inputMode="numeric" aria-label={`Quantité de la version ${index + 1}`} value={variant.stock} onChange={(e) => setVariant(variant.key, { stock: e.target.value.replace(/\D/g, "").slice(0, 5) })} />
            </label>
            <button type="button" onClick={() => setVariants((list) => list.filter((v) => v.key !== variant.key))} className={`${buttonSecondary} px-3`} aria-label={`Retirer la version ${index + 1}`}>
              <X size={16} />
            </button>
          </div>
        ))}
        <button type="button" onClick={addVariant} className={`${buttonSecondary} mt-2`}>
          <Plus size={16} /> {hasSides ? "Ajouter une couleur ou un côté" : "Ajouter une couleur"}
        </button>
      </div>
      <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-6">
        <button type="submit" disabled={pending} className={buttonPrimary}>
          {pending ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} {article ? "Enregistrer" : "Ajouter le produit"}
        </button>
        <button type="button" onClick={onClose} className={buttonSecondary}>
          Annuler
        </button>
        {article ? <DeleteArticle article={article} onDone={onClose} className="ml-auto" /> : null}
      </div>
    </form>
  );
}

/**
 * Supprimer un article du stock, avec une confirmation qui dit ce qui disparaît. `icon` : simple corbeille (ligne du
 * tableau) ; sinon le bouton complet de la fiche.
 */
export function DeleteArticle({ article, onDone, icon = false, className = "" }: { article: Pick<Article, "id" | "name" | "dimensions" | "color" | "stock">; onDone?: () => void; icon?: boolean; className?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const name = [article.name, article.dimensions, article.color].filter(Boolean).join(" · ");
  const remove = async () => {
    const ok = await confirmDialog({
      title: `Supprimer « ${name} » ?`,
      message: `${article.stock > 0 ? `Il en reste ${article.stock} en stock : ${article.stock > 1 ? "elles disparaissent" : "elle disparaît"} du stock. ` : ""}Les bons de commande déjà faits gardent cet article. Il part dans la corbeille du stock : vous pourrez le remettre tel quel.`,
      confirmLabel: "Supprimer l'article",
      cancelLabel: "Garder",
      tone: "danger",
    });
    if (!ok) return;
    setPending(true);
    const result = await deleteArticle(article.id);
    setPending(false);
    if (!result.ok) return void toast(result.error, "error");
    toast(`« ${result.data.label} » retiré du stock (il est dans la corbeille)${result.data.arrivals.length ? ` (retiré aussi de l'arrivage ${result.data.arrivals.join(", ")})` : ""}`);
    onDone?.();
    router.refresh();
  };
  return icon ? (
    <button type="button" data-supprimer-article disabled={pending} onClick={() => void remove()} aria-label={`Supprimer ${name}`} title="Supprimer cet article" className={`grid h-7 w-7 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 ${className}`}>
      {pending ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
    </button>
  ) : (
    <button type="button" data-supprimer-article disabled={pending} onClick={() => void remove()} className={`inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-white px-3.5 py-2 text-sm font-medium text-rose-700 shadow-sm transition hover:bg-rose-50 disabled:opacity-50 ${className}`}>
      {pending ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />} Supprimer
    </button>
  );
}

/** `compact` : case plus étroite (petite saisie, bouton « + » sans texte) pour les tableaux à beaucoup de colonnes. */
export function StockEntry({ article, compact = false }: { article: StockRow; compact?: boolean }) {
  const { pending, run } = useAction();
  const [quantity, setQuantity] = useState("");
  const apply = (sign: 1 | -1) => {
    const value = Math.floor(num(quantity));
    if (value <= 0) return;
    run(
      async () => {
        const result = await adjustStock(article.id, sign * value);
        if (result.ok) setQuantity("");
        return result;
      },
      sign > 0 ? `${value} ajouté${value > 1 ? "s" : ""} au stock` : `${value} retiré${value > 1 ? "s" : ""} du stock`,
    );
  };
  return (
    <div className={`flex items-center ${compact ? "gap-1" : "gap-1.5"}`}>
      <input
        className={`${inputClass} text-center ${compact ? "shrink-0 px-1" : "w-20"}`}
        style={compact ? { width: "3.5rem" } : undefined}
        inputMode="numeric"
        placeholder="Qté"
        aria-label={`Quantité à ajouter ou retirer pour ${article.name}`}
        value={quantity}
        onChange={(e) => setQuantity(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && apply(1)}
      />
      <button type="button" disabled={pending || !quantity} onClick={() => apply(1)} className={`${buttonPrimary} ${compact ? "px-2" : "px-3"}`} title="Entrée de stock" aria-label={`Ajouter au stock de ${article.name}`}>
        <Plus size={16} /> {compact ? null : <span className="hidden lg:inline">Entrée</span>}
      </button>
      <button type="button" disabled={pending || !quantity} onClick={() => apply(-1)} className={`${buttonSecondary} ${compact ? "px-2.5" : "px-3"}`} title="Sortie / correction" aria-label={`Retirer du stock de ${article.name}`}>
        −
      </button>
    </div>
  );
}
