/** Service après-vente : une demande d'un client, puis un rendez-vous chez lui. */
export type SavStatus = "nouvelle" | "planifiee" | "terminee" | "annulee";
export type SavKind = "reparation" | "piece" | "echange" | "retour" | "retractation" | "autre";

export const SAV_KINDS: Record<SavKind, string> = {
  reparation: "Réparation",
  piece: "Pièce manquante ou abîmée",
  echange: "Échange",
  retour: "Retour",
  retractation: "Rétractation (14 jours)",
  autre: "Autre",
};

export const SAV_STATUS: Record<SavStatus, { label: string; style: string }> = {
  nouvelle: { label: "Rendez-vous à fixer", style: "bg-amber-50 text-amber-800" },
  planifiee: { label: "Rendez-vous fixé", style: "bg-sky-100 text-sky-800" },
  terminee: { label: "Terminée", style: "bg-emerald-50 text-emerald-700" },
  annulee: { label: "Annulée", style: "bg-slate-100 text-slate-600" },
};

export interface SavCustomer {
  name: string;
  phone: string;
  email: string;
  address: string;
  postalCode: string;
  city: string;
}

export interface SavTicket {
  id: string;
  /** Numéro de la demande, ex. SAV-0001. */
  number: string;
  createdAt: string;
  customer: SavCustomer;
  /** Numéro du bon de commande concerné, vide si inconnu. */
  orderNumber: string;
  /** Produit concerné. */
  product: string;
  kind: SavKind;
  /** Ce que le client signale. */
  problem: string;
  status: SavStatus;
  /** Rendez-vous chez le client : date (AAAA-MM-JJ), moment ("" = journée, "matin", "apres-midi" ou « HH:MM »), intervenant, consigne. */
  visitDate: string | null;
  visitMoment: string;
  technician: string;
  visitNote: string;
  /** true = le client vient au magasin ; false = on se déplace chez lui, le rendez-vous entre dans la tournée du livreur. */
  atShop: boolean;
  /** Position de l'adresse du client sur la carte (pour la tournée), null tant qu'elle n'a pas été trouvée. */
  geo: { lat: number; lon: number } | null;
  /** L'adresse n'a pas pu être placée sur la carte : inutile de réessayer à chaque ouverture. */
  geoFailed: boolean;
  /** Compte rendu saisi à la clôture. */
  report: string;
  doneAt: string | null;
  /** Montant remboursé au client quand le remboursement a été validé, sinon null. */
  refunded: number | null;
  history: { at: string; text: string }[];
}

export interface SavDb {
  tickets: SavTicket[];
  counter: number;
}

/** Ce que le formulaire envoie pour créer ou modifier une demande. */
export interface SavInput {
  id?: string;
  customer: SavCustomer;
  orderNumber: string;
  product: string;
  kind: SavKind;
  problem: string;
}

/** Délai légal de rétractation, en jours, à compter de la réception de l'article. */
export const RETRACTION_DAYS = 14;

/** Rappel affiché pour une demande de rétractation (vente à distance uniquement). */
export const RETRACTION_RULES = [
  "Valable seulement pour une vente à distance (site, téléphone, bon signé à distance) ou hors du magasin. Un achat fait au magasin n'y donne pas droit.",
  "Le client a 14 jours à partir de la réception de l'article pour demander.",
  "Le client rapporte l'article au magasin, à ses frais.",
  "On rembourse l'article et la livraison standard payée à l'aller, dans les 14 jours, une fois l'article récupéré. Seul le supplément d'une livraison plus chère que la standard peut être gardé.",
  "Article abîmé : on peut déduire la perte de valeur du remboursement, pas le refuser en bloc.",
  "Pas de rétractation pour un article fabriqué sur mesure ou personnalisé.",
];

/** true si la demande est un passage du livreur ce jour-là : à faire, ou déjà fait pendant cette tournée. */
export const inTour = (ticket: SavTicket, date: string) => {
  if (ticket.atShop || ticket.visitDate !== date) return false;
  if (ticket.status === "planifiee") return true;
  // Terminée : seulement si elle l'a été ce jour-là (une demande close à l'avance depuis la page SAV n'est pas un arrêt).
  return ticket.status === "terminee" && Boolean(ticket.doneAt) && new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(ticket.doneAt!)) === date;
};

export const savAddress = (customer: SavCustomer) => [customer.address, [customer.postalCode, customer.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
