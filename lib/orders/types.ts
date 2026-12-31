export type DeliveryMode = "retrait" | "porte" | "etage" | "montage";
export type Slot = "" | "matin" | "apres-midi";
export type ShopId = "toulouse" | "paris";
export type OrderStatus = "active" | "done" | "cancelled";

export interface Article {
  id: string;
  name: string;
  reference: string;
  /** Famille de produits (« Canapés », « Tables basses »…), vide si non classé. */
  category: string;
  /** Dimensions ou configuration (« 300 × 200 cm », « Angle gauche »…). */
  dimensions: string;
  color: string;
  /** Prix de vente TTC, en euros. 0 = prix pas encore défini. */
  price: number;
  /** Prix d'achat chez le fournisseur, facultatif. 0 = non renseigné. */
  cost: number;
  /** Frais de transport par pièce saisis à la main (utilisés quand aucun camion n'est renseigné), facultatif. */
  transport: number;
  /** Coût total du camion (ou conteneur) qui a livré l'article, et nombre total d'articles qu'il transportait. */
  truckCost: number;
  truckUnits: number;
  /** Transport (camion, conteneur) auquel l'article est rattaché, et nombre de pièces de ce produit qu'il contenait. */
  truckId: string;
  truckQty: number;
  /** Droits de douane, en % du prix d'achat + transport. */
  customsRate: number;
  /** Frais de douane en euros par pièce (s'ajoutent au pourcentage). Jamais soumis à la TVA. */
  customsFixed: number;
  /** Autres frais par pièce (manutention, emballage, assurance…). */
  fees: number;
  /** Valeur propre à ce produit pour un poste de coût du magasin (identifiant du poste → valeur). */
  extras: Record<string, number>;
  /** Fournisseur, facultatif. */
  supplier: string;
  /** Tissu ou gamme (« Cremona », « Tiffany », « Soft »…), vide si sans objet. */
  fabric: string;
  /** Code couleur chez le fournisseur (« 02 »). Le même code existe sur plusieurs modèles : ce n'est pas une référence produit. */
  colorCode: string;
  /** Côté de l'angle : « AD » (droit), « AG » (gauche), vide si sans objet. */
  orientation: string;
  /** Pièces exposées au showroom, comprises dans le stock disponible. */
  showroom: number;
  /** Local où le produit est rangé : « portet », « mirail », « both » (les deux), ou vide si non renseigné. */
  location: string;
  /** Quantité commandée au fournisseur et pas encore reçue, et jour de cette commande (AAAA-MM-JJ, vide si rien en cours). */
  onOrder: number;
  onOrderAt: string;
  /** Quantité disponible (non réservée par une commande). */
  stock: number;
  createdAt: string;
}

/** Fiche d'un article telle qu'on la saisit (inventaire ou bon de commande). */
export interface ArticleInput {
  name: string;
  reference: string;
  price: number;
  /** Prix d'achat, frais de transport par pièce et fournisseur : facultatifs. */
  cost?: number;
  transport?: number;
  truckCost?: number;
  truckUnits?: number;
  truckId?: string;
  truckQty?: number;
  customsRate?: number;
  customsFixed?: number;
  fees?: number;
  extras?: Record<string, number>;
  supplier?: string;
  fabric?: string;
  colorCode?: string;
  orientation?: string;
  showroom?: number;
  location?: string;
  category?: string;
  dimensions?: string;
  color?: string;
}

/** Autre version d'un produit ajoutée depuis sa fiche : mêmes nom, prix et fournisseur, autre couleur et/ou autre côté. */
export interface VariantInput {
  /** Vide = même couleur que le produit. */
  color: string;
  /** « AD », « AG » ou vide (sans côté). */
  orientation: string;
  stock: number;
}

export interface OrderLine {
  id: string;
  articleId: string;
  name: string;
  reference: string;
  unitPrice: number;
  /** Coût de revient HT de l'article (achat + transport + douane + frais) le jour de la commande ; 0 ou absent = inconnu. */
  unitCost?: number;
  /** Frais de vente du jour de la commande, en proportion du prix HT (postes en % du prix de vente : commission, carte…). */
  salesRate?: number;
  quantity: number;
  /** true = la quantité est sortie du stock et mise de côté pour cette commande. */
  reserved: boolean;
  /** Pièces de cette ligne déjà remises au client (retrait ou livraison en plusieurs fois). Absent = aucune. */
  handed?: number;
  /**
   * Livraison : parmi les pièces remises (`handed`), celles que le client a emportées lui-même au magasin (retrait
   * direct), le reste de la commande étant livré. Absent = aucune.
   */
  takenAway?: number;
  /** Promotion sur cet article : prix normal à l'unité (TTC), imprimé barré à côté de `unitPrice`. Absent = pas de promotion. */
  listPrice?: number;
  /** true = à commander au fournisseur (case cochée sur le bon) : la ligne attend une arrivée et ne prend pas dans le stock déjà là. */
  toOrder?: boolean;
  /**
   * true = modèle d'exposition (bouton du bon) : la vente n'enlève rien du stock. La ligne compte comme disponible
   * (`reserved`), mais aucune pièce n'est sortie, et aucune ne revient si le bon est annulé.
   */
  expo?: boolean;
}

/** Prestation ajoutée après coup (ex. par le livreur sur place) et qui s'ajoute au total. */
export interface Extra {
  id: string;
  label: string;
  amount: number;
  at: string;
}

/** « floa » : paiement en plusieurs fois financé par Floa (le magasin est réglé par Floa, le client rembourse Floa). */
export type PaymentMethod = "especes" | "carte" | "virement" | "floa" | "";

/** Un encaissement : acompte au magasin, ou règlement reçu par le livreur. */
export interface Payment {
  at: string;
  amount: number;
  method: PaymentMethod;
  /** Paiement Floa : nombre de fois (2, 3 ou 4). */
  times?: number;
  by: "magasin" | "livreur";
}

export interface Discount {
  type: "percent" | "amount";
  value: number;
}

export interface Delivery {
  mode: DeliveryMode;
  /** Tarif de base de la formule au moment de la commande. */
  basePrice: number;
  /** Supplément (positif, ex. distance) ou remise (négatif) sur la livraison. */
  adjustment: number;
  offered: boolean;
}

export interface Customer {
  name: string;
  phone: string;
  email: string;
  address: string;
  postalCode: string;
  city: string;
  notes: string;
}

/** Signature électronique du bon de commande par le client. */
export interface Signature {
  at: string;
  /** Tracé de la signature : chemin SVG dans un cadre de 600 × 200. */
  path: string;
  /** Adresse IP depuis laquelle le bon a été signé (élément de preuve). */
  ip: string;
  /** La commande telle que le client l'a signée : le bon signé est toujours imprimé à partir de cette copie. */
  snapshot: SignedOrder;
}

/** Facture émise pour une commande : son numéro et sa date ne changent plus une fois attribués. */
export interface OrderInvoice {
  /** Numéro de facture, ex. FA-2026-0001 (suite sans trou, par année). */
  number: string;
  at: string;
  /** true = la réduction n'apparaît pas sur la facture : les prix des articles y sont montrés réduction déduite. */
  hideDiscount?: boolean;
}

/** Remboursement validé : la commande passe à « annulée » et sort de tous les chiffres. */
export interface Refund {
  at: string;
  /** Montant rendu au client, en euros. */
  amount: number;
  /** Les articles ont été remis en stock. */
  restocked: boolean;
  /** Numéro de la demande de SAV à l'origine du remboursement. */
  sav: string;
}

export interface Order {
  id: string;
  /** Numéro du bon de commande, ex. BL-2026-0001. */
  number: string;
  createdAt: string;
  /** Magasin qui a pris la commande. */
  shop: ShopId;
  customer: Customer;
  lines: OrderLine[];
  discount: Discount;
  delivery: Delivery;
  /** Texte libre « Observations et délais » imprimé sur le bon de commande. */
  observations: string;
  /** Montant déjà réglé par le client (acompte ou totalité), en euros. */
  paid: number;
  /** Détail des encaissements (leur somme vaut `paid`). */
  payments: Payment[];
  /** Prestations ajoutées après la commande. */
  extras: Extra[];
  /** Date de livraison ou de retrait (AAAA-MM-JJ), null = à programmer. */
  scheduledDate: string | null;
  slot: Slot;
  /** Heure prévue (HH:MM), vide si seule la demi-journée est connue. */
  time: string;
  prepared: boolean;
  preparedAt: string | null;
  /** Le client a été prévenu de la livraison (rappel). */
  reminded: boolean;
  status: OrderStatus;
  doneAt: string | null;
  geo: { lat: number; lon: number } | null;
  /** L'adresse n'a pas pu être placée sur la carte : inutile de réessayer à chaque ouverture. */
  geoFailed?: boolean;
  /** E-mails envoyés au client pour cette commande. */
  emails: { at: string; kind: string; to: string }[];
  /** `by` : nom de la personne qui a fait l'action (absent pour les actions d'avant le journal, du client, ou automatiques). */
  history: { at: string; text: string; by?: string }[];
  /** Jeton secret du lien de signature envoyé au client (vide = pas encore de lien). */
  signToken: string;
  signature: Signature | null;
  /** Présent quand la commande a été remboursée au client. */
  refund?: Refund | null;
  /** true = la réduction n'apparaît pas sur le bon de commande : les prix des articles y sont montrés réduction déduite. */
  hideDiscount?: boolean;
  /** Date imprimée sur le bon de commande (AAAA-MM-JJ) quand elle a été corrigée ; sinon c'est le jour de création. */
  bonDate?: string;
  /** Événement où le bon a été pris (salon, foire : « Festu Expo »). Absent = vente au magasin. */
  event?: string;
  /** Présent quand une facture a été générée pour cette commande. */
  invoice?: OrderInvoice | null;
}

/** Ce qui est figé au moment de la signature. */
export type SignedOrder = Omit<Order, "history" | "emails" | "signature" | "signToken" | "geo" | "geoFailed" | "refund" | "invoice" | "hideDiscount" | "bonDate" | "event">;

export interface Depot {
  address: string;
  lat: number;
  lon: number;
}

export interface Db {
  articles: Article[];
  orders: Order[];
  counters: Record<string, number>;
  depot: Depot | null;
}

/** Données envoyées par le formulaire de création d'un bon de commande. */
/** Correction d'un bon déjà créé : les lignes telles qu'elles doivent être, la réduction, la livraison et les observations. */
export interface OrderEditInput {
  lines: {
    /** Ligne déjà sur le bon… */
    id?: string;
    /** …ou article du stock à ajouter. */
    articleId?: string;
    /** Prix à l'unité TTC pour ce bon. */
    unitPrice: number;
    quantity: number;
    /** Modèle d'exposition : la vente n'enlève rien du stock (absent = inchangé). */
    expo?: boolean;
  }[];
  discount: Discount;
  delivery: { mode: DeliveryMode; adjustment: number; offered: boolean };
  observations: string;
}

export interface OrderInput {
  shop: ShopId;
  observations: string;
  /** Acompte versé à la commande. */
  paid: number;
  /** Comment l'acompte a été payé : espèces, carte ou virement (vide = non précisé). */
  paidMethod?: PaymentMethod;
  customer: Customer;
  lines: {
    /** Article existant… */
    articleId?: string;
    /** …ou article à créer. */
    newArticle?: ArticleInput & { stock: number };
    /** Prix saisi sur le bon pour un article de l'inventaire qui n'en a pas encore : il est enregistré sur l'article. */
    price?: number;
    /** Prix à l'unité accordé pour cette vente seulement (TTC) : il va sur le bon, le prix de la fiche produit ne change pas. */
    unitPrice?: number;
    /** Promotion : prix normal à l'unité, imprimé barré sur le bon (doit être plus haut que le prix vendu). */
    listPrice?: number;
    /** À commander au fournisseur : la ligne ne prend pas dans le stock, le produit va dans Stock › « À commander ». */
    toOrder?: boolean;
    /** Modèle d'exposition : la vente n'enlève rien du stock. */
    expo?: boolean;
    quantity: number;
  }[];
  discount: Discount;
  delivery: { mode: DeliveryMode; adjustment: number; offered: boolean };
  scheduledDate: string | null;
  slot: Slot;
  /** Heure prévue (HH:MM), facultative. */
  time?: string;
  /** Retrait immédiat : le client repart avec sa commande, le bon est créé déjà « retiré » (retrait sur place seulement). */
  immediatePickup?: boolean;
  /**
   * Une partie de la commande part tout de suite avec le client : pour chaque article du formulaire (par sa position),
   * le nombre de pièces qu'il emporte maintenant. Retrait : le reste est à retirer plus tard. Livraison (retrait
   * direct d'un article) : le reste est livré.
   */
  pickedNow?: { index: number; quantity: number }[];
  /** Paiement en plusieurs fois avec Floa : nombre de fois et montant financé. */
  floa?: { times: number; amount: number } | null;
  /** Ne pas afficher la réduction sur le bon de commande (ni sur la facture créée en même temps). */
  hideDiscount?: boolean;
  /** Générer la facture en même temps que le bon de commande. */
  invoice?: boolean;
  /** Envoyer le bon de commande par e-mail au client dès la création. */
  sendEmail?: boolean;
  /** Date imprimée sur le bon (AAAA-MM-JJ) quand on saisit une ancienne fiche : aujourd'hui ou avant. Vide = aujourd'hui. */
  bonDate?: string;
  /** Événement où le bon est pris (vide = magasin). */
  event?: string;
}

export type Result<T = undefined> = { ok: true; data: T } | { ok: false; error: string };
