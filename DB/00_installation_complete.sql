-- ============================================================================
-- INSTALLATION COMPLÈTE (01 + 02 + 03 réunis)
-- Supabase > SQL Editor > New query : coller TOUT ce fichier, puis Run.
-- Peut être relancé sans risque : rien n est effacé. À relancer après chaque mise à jour.
-- Ne crée que des tables préfixées « deco_ » : aucune autre table du projet n est modifiée.
-- ============================================================================

-- ============================================================================
-- 01 · TABLES
-- À exécuter en premier dans Supabase : SQL Editor > New query > coller > Run.
-- Peut être relancé sans risque (rien n'est effacé).
--
-- Toutes les tables portent le préfixe « deco_ » : elles ne touchent à aucune autre
-- table déjà présente dans le projet Supabase (orders, invoices, customers…).
-- ============================================================================

-- Articles du catalogue et leur stock disponible.
create table if not exists public.deco_articles (
  id          text primary key,
  name        text           not null,
  reference   text           not null default '',
  price       numeric(10, 2) not null check (price >= 0),   -- prix de vente TTC
  stock       integer        not null default 0 check (stock >= 0), -- quantité disponible (non réservée)
  created_at  timestamptz    not null default now()
);

-- Fiche produit de l'inventaire (ajoutée après la première version).
alter table public.deco_articles add column if not exists category   text not null default '';
alter table public.deco_articles add column if not exists dimensions text not null default '';
alter table public.deco_articles add column if not exists color      text not null default '';

-- Commandes / bons de commande.
create table if not exists public.deco_orders (
  id              text primary key,
  number          text        not null unique,              -- ex. BL-2026-0001
  created_at      timestamptz not null default now(),
  customer        jsonb       not null,                      -- { name, phone, address, postalCode, city, notes }
  lines           jsonb       not null,                      -- [ { id, articleId, name, reference, unitPrice, quantity, reserved } ]
  discount        jsonb       not null,                      -- { type: "percent" | "amount", value }
  delivery        jsonb       not null,                      -- { mode, basePrice, adjustment, offered }
  scheduled_date  date,                                      -- null = à programmer
  slot            text        not null default '' check (slot in ('', 'matin', 'apres-midi')),
  prepared        boolean     not null default false,
  prepared_at     timestamptz,
  reminded        boolean     not null default false,
  status          text        not null default 'active' check (status in ('active', 'done', 'cancelled')),
  done_at         timestamptz,
  geo             jsonb,                                     -- { lat, lon } pour la carte du livreur
  history         jsonb       not null default '[]'::jsonb   -- [ { at, text } ]
);

-- Champs ajoutés après la première version :
-- { shop, observations, paid, time, payments, extras, emails, geoFailed }.
alter table public.deco_orders add column if not exists extra jsonb not null default '{}'::jsonb;

create index if not exists deco_orders_scheduled_date_idx on public.deco_orders (scheduled_date);
create index if not exists deco_orders_status_idx         on public.deco_orders (status);

-- Une seule ligne : compteurs de numérotation, dépôt, et numéro de version
-- (la version empêche deux enregistrements simultanés de s'écraser).
create table if not exists public.deco_gestion_meta (
  id        boolean primary key default true check (id),
  version   bigint  not null default 0,
  counters  jsonb   not null default '{}'::jsonb,
  depot     jsonb
);

insert into public.deco_gestion_meta (id) values (true) on conflict (id) do nothing;

-- ───────────────────────── Paramètres de l'application ─────────────────────────
-- Clé « settings » : informations de la société et réglages des factures.
-- Clé « logo »     : image du logo ({ format, data en base64 }).
-- Clé « gestion_test » : jeu de commandes fictives du mode test ({ version, db }).
create table if not exists public.deco_settings (
  key         text primary key,
  value       jsonb       not null,
  updated_at  timestamptz not null default now()
);

-- ───────────────────────── Gestion Lenbox ─────────────────────────
-- Fichiers d'export Lenbox importés (CSV ou Excel).
create table if not exists public.deco_lenbox_files (
  name         text primary key,
  size         integer     not null default 0,
  rows         integer     not null default 0,     -- lignes lues dans le fichier
  duplicates   integer     not null default 0,     -- lignes ignorées car déjà importées
  uploaded_at  timestamptz not null default now()
);

-- Une ligne par transaction Lenbox. Les montants sont ceux du fichier, non convertis
-- (en centimes dans les exports Lenbox : 150000 = 1 500,00 €).
create table if not exists public.deco_lenbox_transactions (
  key          text primary key,                   -- anti-doublon : ref|date|montant|retenue
  id           text    not null,                   -- identifiant de la facture (réf. dossier)
  kind         text    not null check (kind in ('sale', 'retention')),
  ref          text    not null,
  date         date    not null,
  client       text    not null,
  amount       numeric not null default 0,         -- original_amount
  transferred  numeric not null default 0,         -- transferred_amount
  commission   numeric not null default 0,         -- commission_retained
  retained     numeric not null default 0,         -- additional_amount_retained
  file         text    not null references public.deco_lenbox_files (name) on delete cascade,
  number       text                                -- numéro de facture (vide pour une retenue)
);

create index if not exists deco_lenbox_transactions_file_idx on public.deco_lenbox_transactions (file);
create index if not exists deco_lenbox_transactions_date_idx on public.deco_lenbox_transactions (date);

-- Une seule ligne : version, compteurs de numérotation par mois, registre des numéros
-- déjà attribués (un numéro de facture ne change jamais), fichiers retirés à ne pas réimporter.
create table if not exists public.deco_lenbox_meta (
  id        boolean primary key default true check (id),
  version   bigint  not null default 0,
  counters  jsonb   not null default '{}'::jsonb,
  numbers   jsonb   not null default '{}'::jsonb,
  ignored   jsonb   not null default '[]'::jsonb
);

-- Désignation saisie à la main pour une facture (le meuble vendu) : identifiant de facture → texte.
alter table public.deco_lenbox_meta add column if not exists designations jsonb not null default '{}'::jsonb;

insert into public.deco_lenbox_meta (id) values (true) on conflict (id) do nothing;


-- ============================================================================
-- 02 · FONCTIONS
-- À exécuter après 01_tables.sql. Peut être relancé sans risque.
-- L'application lit et écrit par ces fonctions (commandes : gestion_* ; Lenbox : lenbox_*),
-- et directement dans la table deco_settings pour les paramètres.
-- ============================================================================

-- Lecture : renvoie tout l'état (articles, commandes, compteurs, dépôt, version).
create or replace function public.gestion_load()
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'version',  m.version,
    'counters', m.counters,
    'depot',    m.depot,
    'articles', coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at, a.id) from public.deco_articles a), '[]'::jsonb),
    'orders',   coalesce((select jsonb_agg(to_jsonb(o) order by o.created_at, o.id) from public.deco_orders o),   '[]'::jsonb)
  )
  from public.deco_gestion_meta m;
$$;

-- Écriture : enregistre en une seule transaction les articles et commandes modifiés.
-- Renvoie false (et n'écrit rien) si quelqu'un d'autre a enregistré entre-temps :
-- l'application relit alors les données et recommence.
create or replace function public.gestion_save(
  p_version  bigint,
  p_articles jsonb,
  p_orders   jsonb,
  p_counters jsonb,
  p_depot    jsonb
)
returns boolean
language plpgsql
set search_path = public
as $$
begin
  update public.deco_gestion_meta
     set version  = version + 1,
         counters = coalesce(p_counters, '{}'::jsonb),
         depot    = p_depot
   where version = p_version;

  if not found then
    return false;
  end if;

  insert into public.deco_articles (id, name, reference, category, dimensions, color, price, stock, created_at)
  select x.id, x.name, coalesce(x.reference, ''), coalesce(x.category, ''), coalesce(x.dimensions, ''), coalesce(x.color, ''),
         x.price, x.stock, coalesce(x.created_at, now())
    from jsonb_to_recordset(coalesce(p_articles, '[]'::jsonb))
         as x(id text, name text, reference text, category text, dimensions text, color text,
              price numeric, stock integer, created_at timestamptz)
  on conflict (id) do update
     set name       = excluded.name,
         reference  = excluded.reference,
         category   = excluded.category,
         dimensions = excluded.dimensions,
         color      = excluded.color,
         price      = excluded.price,
         stock      = excluded.stock;

  insert into public.deco_orders (
    id, number, created_at, customer, lines, discount, delivery, scheduled_date, slot,
    prepared, prepared_at, reminded, status, done_at, geo, history, extra
  )
  select x.id, x.number, coalesce(x.created_at, now()), x.customer, x.lines, x.discount, x.delivery,
         x.scheduled_date, coalesce(x.slot, ''), coalesce(x.prepared, false), x.prepared_at,
         coalesce(x.reminded, false), coalesce(x.status, 'active'), x.done_at, x.geo,
         coalesce(x.history, '[]'::jsonb), coalesce(x.extra, '{}'::jsonb)
    from jsonb_to_recordset(coalesce(p_orders, '[]'::jsonb))
         as x(id text, number text, created_at timestamptz, customer jsonb, lines jsonb, discount jsonb,
              delivery jsonb, scheduled_date date, slot text, prepared boolean, prepared_at timestamptz,
              reminded boolean, status text, done_at timestamptz, geo jsonb, history jsonb, extra jsonb)
  on conflict (id) do update
     set customer       = excluded.customer,
         lines          = excluded.lines,
         discount       = excluded.discount,
         delivery       = excluded.delivery,
         scheduled_date = excluded.scheduled_date,
         slot           = excluded.slot,
         prepared       = excluded.prepared,
         prepared_at    = excluded.prepared_at,
         reminded       = excluded.reminded,
         status         = excluded.status,
         done_at        = excluded.done_at,
         geo            = excluded.geo,
         history        = excluded.history,
         extra          = excluded.extra;

  return true;
end;
$$;

-- ───────────────────────── Gestion Lenbox ─────────────────────────

-- Lecture : fichiers, transactions, compteurs, registre des numéros, version.
create or replace function public.lenbox_load()
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'version',      m.version,
    'counters',     m.counters,
    'numbers',      m.numbers,
    'ignored',      m.ignored,
    'designations', m.designations,
    'files',        coalesce((select jsonb_agg(to_jsonb(f) order by f.name) from public.deco_lenbox_files f), '[]'::jsonb),
    'transactions', coalesce((select jsonb_agg(to_jsonb(t) order by t.date, t.ref) from public.deco_lenbox_transactions t), '[]'::jsonb)
  )
  from public.deco_lenbox_meta m;
$$;

-- Numéro de version seul : permet à l'interface de détecter un changement sans tout relire.
create or replace function public.lenbox_version()
returns bigint
language sql
stable
set search_path = public
as $$
  select version from public.deco_lenbox_meta;
$$;

-- (ancienne signature, remplacée par celle ci-dessous)
drop function if exists public.lenbox_save(bigint, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb);

-- Écriture atomique d'un import, d'un retrait de fichier ou d'une désignation modifiée.
-- Renvoie false (et n'écrit rien) si un autre enregistrement est passé entre-temps.
create or replace function public.lenbox_save(
  p_version       bigint,
  p_files         jsonb,   -- fichiers ajoutés ou mis à jour
  p_transactions  jsonb,   -- nouvelles transactions
  p_removed       jsonb,   -- noms des fichiers retirés (leurs transactions partent avec)
  p_counters      jsonb,
  p_numbers       jsonb,
  p_ignored       jsonb,
  p_designations  jsonb
)
returns boolean
language plpgsql
set search_path = public
as $$
begin
  update public.deco_lenbox_meta
     set version  = version + 1,
         counters = coalesce(p_counters, '{}'::jsonb),
         numbers  = coalesce(p_numbers,  '{}'::jsonb),
         ignored  = coalesce(p_ignored,  '[]'::jsonb),
         designations = coalesce(p_designations, '{}'::jsonb)
   where version = p_version;

  if not found then
    return false;
  end if;

  delete from public.deco_lenbox_files
   where name in (select jsonb_array_elements_text(coalesce(p_removed, '[]'::jsonb)));

  insert into public.deco_lenbox_files (name, size, rows, duplicates, uploaded_at)
  select x.name, coalesce(x.size, 0), coalesce(x.rows, 0), coalesce(x.duplicates, 0), coalesce(x.uploaded_at, now())
    from jsonb_to_recordset(coalesce(p_files, '[]'::jsonb))
         as x(name text, size integer, rows integer, duplicates integer, uploaded_at timestamptz)
  on conflict (name) do update
     set size = excluded.size, rows = excluded.rows, duplicates = excluded.duplicates;

  insert into public.deco_lenbox_transactions (key, id, kind, ref, date, client, amount, transferred, commission, retained, file, number)
  select x.key, x.id, x.kind, x.ref, x.date, x.client, coalesce(x.amount, 0), coalesce(x.transferred, 0),
         coalesce(x.commission, 0), coalesce(x.retained, 0), x.file, x.number
    from jsonb_to_recordset(coalesce(p_transactions, '[]'::jsonb))
         as x(key text, id text, kind text, ref text, date date, client text, amount numeric, transferred numeric,
              commission numeric, retained numeric, file text, number text)
  on conflict (key) do nothing;

  return true;
end;
$$;


-- ============================================================================
-- 03 · SÉCURITÉ
-- À exécuter après 02_fonctions.sql. Peut être relancé sans risque.
--
-- Les données clients ne doivent pas être lisibles avec la clé publique
-- (sb_publishable_…), qui est visible par n'importe qui. On verrouille donc tout :
-- seul le serveur de l'application, avec la clé secrète, peut lire et écrire.
-- ============================================================================

-- Row Level Security activée, sans aucune règle d'accès : la clé publique ne voit rien.
alter table public.deco_articles     enable row level security;
alter table public.deco_orders       enable row level security;
alter table public.deco_gestion_meta enable row level security;
alter table public.deco_settings        enable row level security;
alter table public.deco_lenbox_files        enable row level security;
alter table public.deco_lenbox_transactions enable row level security;
alter table public.deco_lenbox_meta         enable row level security;

revoke all on public.deco_articles, public.deco_orders, public.deco_gestion_meta,
              public.deco_settings, public.deco_lenbox_files, public.deco_lenbox_transactions, public.deco_lenbox_meta
  from anon, authenticated;

-- Les fonctions ne sont appelables que par le serveur (clé secrète).
revoke all on function public.gestion_load() from public, anon, authenticated;
revoke all on function public.gestion_save(bigint, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.gestion_load() to service_role;
grant execute on function public.gestion_save(bigint, jsonb, jsonb, jsonb, jsonb) to service_role;

revoke all on function public.lenbox_load() from public, anon, authenticated;
revoke all on function public.lenbox_version() from public, anon, authenticated;
revoke all on function public.lenbox_save(bigint, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.lenbox_load() to service_role;
grant execute on function public.lenbox_version() to service_role;
grant execute on function public.lenbox_save(bigint, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) to service_role;

-- Le serveur (clé secrète) garde tous les droits sur les tables.
grant select, insert, update, delete
   on public.deco_articles, public.deco_orders, public.deco_gestion_meta,
      public.deco_settings, public.deco_lenbox_files, public.deco_lenbox_transactions, public.deco_lenbox_meta
   to service_role;


-- Vérification : doit afficher une ligne avec les deux numéros de version
select (select version from public.deco_gestion_meta) as version_commandes,
       (select version from public.deco_lenbox_meta)  as version_lenbox;


-- ============================================================================
-- 07 · FICHES PRODUITS EN COLONNES + TABLE DU SAV
--
-- À exécuter une fois dans Supabase : SQL Editor > New query > coller TOUT ce fichier > Run.
-- IMPORTANT : mettre d'abord le site en ligne à jour (la version qui contient ce fichier), PUIS lancer ce script.
-- Peut être relancé sans risque : rien n'est effacé, rien n'est recopié deux fois.
--
-- Avant ce script, la fiche de chaque produit (fournisseur, tissu, code couleur, côté de l'angle, showroom,
-- prix d'achat, transport, douane…) était rangée dans un seul bloc de la table deco_settings (clé « gestion_fiches »),
-- et toutes les demandes de SAV dans un autre bloc (clé « gestion_sav »).
-- Après ce script :
--   1. chaque information de la fiche a sa propre colonne dans deco_articles, enregistrée en même temps que le
--      stock et le prix (une seule transaction : plus de fiche perdue si deux personnes enregistrent en même temps) ;
--   2. chaque demande de SAV est une ligne de la table deco_sav ;
--   3. les fiches et les demandes déjà enregistrées sont recopiées dans ces colonnes, une seule fois.
-- ============================================================================

-- ───────────────────────── 1 · Colonnes de la fiche produit ─────────────────────────
alter table public.deco_articles add column if not exists supplier      text           not null default '';  -- fournisseur
alter table public.deco_articles add column if not exists fabric        text           not null default '';  -- tissu ou gamme (Cremona, Tiffany…)
alter table public.deco_articles add column if not exists color_code    text           not null default '';  -- code couleur chez le fournisseur
alter table public.deco_articles add column if not exists orientation   text           not null default '';  -- AD (angle droit), AG (angle gauche)
alter table public.deco_articles add column if not exists showroom      integer        not null default 0;   -- pièces exposées, comprises dans stock
alter table public.deco_articles add column if not exists cost          numeric(12, 2) not null default 0;   -- prix d'achat HT
alter table public.deco_articles add column if not exists transport     numeric(12, 2) not null default 0;   -- transport par pièce saisi à la main
alter table public.deco_articles add column if not exists truck_cost    numeric(12, 2) not null default 0;   -- coût du camion (ancienne saisie)
alter table public.deco_articles add column if not exists truck_units   integer        not null default 0;   -- articles dans ce camion
alter table public.deco_articles add column if not exists truck_id      text           not null default '';  -- transport numéroté rattaché
alter table public.deco_articles add column if not exists truck_qty     integer        not null default 0;   -- pièces de ce produit dans le transport
alter table public.deco_articles add column if not exists customs_rate  numeric(6, 2)  not null default 0;   -- douane en %
alter table public.deco_articles add column if not exists customs_fixed numeric(12, 2) not null default 0;   -- douane en € par pièce
alter table public.deco_articles add column if not exists fees          numeric(12, 2) not null default 0;   -- autres frais par pièce
alter table public.deco_articles add column if not exists extras        jsonb          not null default '{}'::jsonb; -- postes de coût propres au produit

create index if not exists deco_articles_supplier_idx on public.deco_articles (supplier);
create index if not exists deco_articles_category_idx on public.deco_articles (category);

-- ───────────────────────── 2 · Table du SAV ─────────────────────────
create table if not exists public.deco_sav (
  id            text        primary key,
  scope         text        not null default 'real' check (scope in ('real', 'test')), -- 'test' = mode test
  number        text        not null,                       -- ex. SAV-0001
  created_at    timestamptz not null default now(),
  status        text        not null default 'nouvelle' check (status in ('nouvelle', 'planifiee', 'terminee', 'annulee')),
  kind          text        not null default 'autre',       -- reparation, piece, echange, retour, retractation, autre
  customer      jsonb       not null default '{}'::jsonb,   -- { name, phone, email, address, postalCode, city }
  order_number  text        not null default '',            -- bon de commande concerné
  product       text        not null default '',
  problem       text        not null default '',
  visit_date    date,                                       -- rendez-vous : null = à fixer
  visit_moment  text        not null default '',            -- '', matin, apres-midi ou HH:MM
  technician    text        not null default '',
  visit_note    text        not null default '',
  report        text        not null default '',            -- compte rendu
  done_at       timestamptz,
  refunded      numeric(12, 2),                             -- montant remboursé, null si aucun
  history       jsonb       not null default '[]'::jsonb,   -- [ { at, text } ]
  unique (scope, number)
);

create index if not exists deco_sav_status_idx     on public.deco_sav (scope, status);
create index if not exists deco_sav_visit_date_idx on public.deco_sav (visit_date);

-- ───────────────────────── 3 · Fonctions ─────────────────────────

-- Enregistrement des articles et des commandes (remplace la version précédente).
-- Nouveauté : la fiche du produit est écrite dans ses colonnes, dans la même transaction.
-- Une ancienne version du site, qui n'envoie pas la fiche, ne la remet pas à zéro.
create or replace function public.gestion_save(
  p_version  bigint,
  p_articles jsonb,
  p_orders   jsonb,
  p_counters jsonb,
  p_depot    jsonb
)
returns boolean
language plpgsql
set search_path = public
as $$
begin
  update public.deco_gestion_meta
     set version  = version + 1,
         counters = coalesce(p_counters, '{}'::jsonb),
         depot    = p_depot
   where version = p_version;

  if not found then
    return false;
  end if;

  insert into public.deco_articles (id, name, reference, category, dimensions, color, price, stock, created_at)
  select x.id, x.name, coalesce(x.reference, ''), coalesce(x.category, ''), coalesce(x.dimensions, ''), coalesce(x.color, ''),
         x.price, x.stock, coalesce(x.created_at, now())
    from jsonb_to_recordset(coalesce(p_articles, '[]'::jsonb))
         as x(id text, name text, reference text, category text, dimensions text, color text,
              price numeric, stock integer, created_at timestamptz)
  on conflict (id) do update
     set name       = excluded.name,
         reference  = excluded.reference,
         category   = excluded.category,
         dimensions = excluded.dimensions,
         color      = excluded.color,
         price      = excluded.price,
         stock      = excluded.stock;

  -- Fiche du produit : seulement pour les articles envoyés avec leur fiche (clé « supplier » présente).
  update public.deco_articles a
     set supplier      = coalesce(e->>'supplier', ''),
         fabric        = coalesce(e->>'fabric', ''),
         color_code    = coalesce(e->>'color_code', ''),
         orientation   = coalesce(e->>'orientation', ''),
         showroom      = greatest(0, coalesce((e->>'showroom')::integer, 0)),
         cost          = greatest(0, coalesce((e->>'cost')::numeric, 0)),
         transport     = greatest(0, coalesce((e->>'transport')::numeric, 0)),
         truck_cost    = greatest(0, coalesce((e->>'truck_cost')::numeric, 0)),
         truck_units   = greatest(0, coalesce((e->>'truck_units')::integer, 0)),
         truck_id      = coalesce(e->>'truck_id', ''),
         truck_qty     = greatest(0, coalesce((e->>'truck_qty')::integer, 0)),
         customs_rate  = greatest(0, coalesce((e->>'customs_rate')::numeric, 0)),
         customs_fixed = greatest(0, coalesce((e->>'customs_fixed')::numeric, 0)),
         fees          = greatest(0, coalesce((e->>'fees')::numeric, 0)),
         extras        = case when jsonb_typeof(e->'extras') = 'object' then e->'extras' else '{}'::jsonb end
    from jsonb_array_elements(coalesce(p_articles, '[]'::jsonb)) e
   where a.id = e->>'id' and e ? 'supplier';

  insert into public.deco_orders (
    id, number, created_at, customer, lines, discount, delivery, scheduled_date, slot,
    prepared, prepared_at, reminded, status, done_at, geo, history, extra
  )
  select x.id, x.number, coalesce(x.created_at, now()), x.customer, x.lines, x.discount, x.delivery,
         x.scheduled_date, coalesce(x.slot, ''), coalesce(x.prepared, false), x.prepared_at,
         coalesce(x.reminded, false), coalesce(x.status, 'active'), x.done_at, x.geo,
         coalesce(x.history, '[]'::jsonb), coalesce(x.extra, '{}'::jsonb)
    from jsonb_to_recordset(coalesce(p_orders, '[]'::jsonb))
         as x(id text, number text, created_at timestamptz, customer jsonb, lines jsonb, discount jsonb,
              delivery jsonb, scheduled_date date, slot text, prepared boolean, prepared_at timestamptz,
              reminded boolean, status text, done_at timestamptz, geo jsonb, history jsonb, extra jsonb)
  on conflict (id) do update
     set customer       = excluded.customer,
         lines          = excluded.lines,
         discount       = excluded.discount,
         delivery       = excluded.delivery,
         scheduled_date = excluded.scheduled_date,
         slot           = excluded.slot,
         prepared       = excluded.prepared,
         prepared_at    = excluded.prepared_at,
         reminded       = excluded.reminded,
         status         = excluded.status,
         done_at        = excluded.done_at,
         geo            = excluded.geo,
         history        = excluded.history,
         extra          = excluded.extra;

  return true;
end;
$$;

-- SAV, lecture : les demandes d'un mode (réel ou test) et le dernier numéro attribué.
create or replace function public.sav_load(p_scope text)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'tickets', coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at, s.id) from public.deco_sav s where s.scope = p_scope), '[]'::jsonb),
    'counter', coalesce((select (value #>> '{}')::integer from public.deco_settings where key = 'gestion_sav_compteur_' || p_scope), 0)
  );
$$;

-- SAV, écriture : enregistre les demandes modifiées et retire les demandes supprimées, en une transaction.
-- Chaque demande est une ligne : deux personnes peuvent modifier deux demandes en même temps sans s'écraser.
create or replace function public.sav_save(p_scope text, p_tickets jsonb, p_deleted jsonb, p_counter integer)
returns boolean
language plpgsql
set search_path = public
as $$
begin
  if p_scope not in ('real', 'test') then
    raise exception 'scope invalide';
  end if;

  delete from public.deco_sav s
   where s.scope = p_scope
     and s.id in (select jsonb_array_elements_text(coalesce(p_deleted, '[]'::jsonb)));

  insert into public.deco_sav (
    id, scope, number, created_at, status, kind, customer, order_number, product, problem,
    visit_date, visit_moment, technician, visit_note, report, done_at, refunded, history
  )
  select x.id, p_scope, x.number, coalesce(x.created_at, now()), coalesce(x.status, 'nouvelle'), coalesce(x.kind, 'autre'),
         coalesce(x.customer, '{}'::jsonb), coalesce(x.order_number, ''), coalesce(x.product, ''), coalesce(x.problem, ''),
         x.visit_date, coalesce(x.visit_moment, ''), coalesce(x.technician, ''), coalesce(x.visit_note, ''),
         coalesce(x.report, ''), x.done_at, x.refunded, coalesce(x.history, '[]'::jsonb)
    from jsonb_to_recordset(coalesce(p_tickets, '[]'::jsonb))
         as x(id text, number text, created_at timestamptz, status text, kind text, customer jsonb, order_number text,
              product text, problem text, visit_date date, visit_moment text, technician text, visit_note text,
              report text, done_at timestamptz, refunded numeric, history jsonb)
  on conflict (id) do update
     set number       = excluded.number,
         status       = excluded.status,
         kind         = excluded.kind,
         customer     = excluded.customer,
         order_number = excluded.order_number,
         product      = excluded.product,
         problem      = excluded.problem,
         visit_date   = excluded.visit_date,
         visit_moment = excluded.visit_moment,
         technician   = excluded.technician,
         visit_note   = excluded.visit_note,
         report       = excluded.report,
         done_at      = excluded.done_at,
         refunded     = excluded.refunded,
         history      = excluded.history
   where public.deco_sav.scope = p_scope;

  -- Le dernier numéro attribué ne redescend jamais : un numéro supprimé n'est pas réutilisé.
  insert into public.deco_settings (key, value, updated_at)
  values ('gestion_sav_compteur_' || p_scope, to_jsonb(greatest(0, coalesce(p_counter, 0))), now())
  on conflict (key) do update
     set value      = to_jsonb(greatest((public.deco_settings.value #>> '{}')::integer, (excluded.value #>> '{}')::integer)),
         updated_at = now();

  return true;
end;
$$;

-- ───────────────────────── 4 · Reprise de l'existant (une seule fois) ─────────────────────────
do $$
declare
  fiches jsonb;
  bloc   record;
begin
  -- Fiches produits : du bloc « gestion_fiches » vers les colonnes.
  if not exists (select 1 from public.deco_settings where key = 'migration_07_fiches') then
    select value into fiches from public.deco_settings where key = 'gestion_fiches';
    if fiches is not null and jsonb_typeof(fiches) = 'object' then
      update public.deco_articles a
         set category      = coalesce(nullif(f->>'category', ''), a.category),
             dimensions    = coalesce(nullif(f->>'dimensions', ''), a.dimensions),
             color         = coalesce(nullif(f->>'color', ''), a.color),
             supplier      = coalesce(f->>'supplier', ''),
             fabric        = coalesce(f->>'fabric', ''),
             color_code    = coalesce(f->>'colorCode', ''),
             orientation   = coalesce(f->>'orientation', ''),
             showroom      = greatest(0, coalesce((f->>'showroom')::numeric, 0))::integer,
             cost          = greatest(0, coalesce((f->>'cost')::numeric, 0)),
             transport     = greatest(0, coalesce((f->>'transport')::numeric, 0)),
             truck_cost    = greatest(0, coalesce((f->>'truckCost')::numeric, 0)),
             truck_units   = greatest(0, coalesce((f->>'truckUnits')::numeric, 0))::integer,
             truck_id      = coalesce(f->>'truckId', ''),
             truck_qty     = greatest(0, coalesce((f->>'truckQty')::numeric, 0))::integer,
             customs_rate  = greatest(0, coalesce((f->>'customsRate')::numeric, 0)),
             customs_fixed = greatest(0, coalesce((f->>'customsFixed')::numeric, 0)),
             fees          = greatest(0, coalesce((f->>'fees')::numeric, 0)),
             extras        = case when jsonb_typeof(f->'extras') = 'object' then f->'extras' else '{}'::jsonb end
        from (select key as id, value as f from jsonb_each(fiches)) s
       where a.id = s.id and jsonb_typeof(s.f) = 'object';
    end if;
    insert into public.deco_settings (key, value) values ('migration_07_fiches', to_jsonb(now()));
  end if;

  -- Demandes de SAV : des blocs « gestion_sav » (réel) et « gestion_sav_test » (mode test) vers la table.
  if not exists (select 1 from public.deco_settings where key = 'migration_07_sav') then
    for bloc in
      select case key when 'gestion_sav' then 'real' else 'test' end as scope, value
        from public.deco_settings where key in ('gestion_sav', 'gestion_sav_test')
    loop
      insert into public.deco_sav (
        id, scope, number, created_at, status, kind, customer, order_number, product, problem,
        visit_date, visit_moment, technician, visit_note, report, done_at, refunded, history
      )
      select t->>'id', bloc.scope, t->>'number', coalesce(nullif(t->>'createdAt', '')::timestamptz, now()),
             case when t->>'status' in ('nouvelle', 'planifiee', 'terminee', 'annulee') then t->>'status' else 'nouvelle' end,
             coalesce(t->>'kind', 'autre'), coalesce(t->'customer', '{}'::jsonb), coalesce(t->>'orderNumber', ''),
             coalesce(t->>'product', ''), coalesce(t->>'problem', ''), nullif(t->>'visitDate', '')::date,
             coalesce(t->>'visitMoment', ''), coalesce(t->>'technician', ''), coalesce(t->>'visitNote', ''),
             coalesce(t->>'report', ''), nullif(t->>'doneAt', '')::timestamptz, (t->>'refunded')::numeric,
             coalesce(t->'history', '[]'::jsonb)
        from jsonb_array_elements(case when jsonb_typeof(bloc.value->'tickets') = 'array' then bloc.value->'tickets' else '[]'::jsonb end) t
       where coalesce(t->>'id', '') <> '' and coalesce(t->>'number', '') <> ''
      on conflict do nothing;

      insert into public.deco_settings (key, value)
      values ('gestion_sav_compteur_' || bloc.scope, to_jsonb(greatest(0, coalesce((bloc.value->>'counter')::integer, 0))))
      on conflict (key) do nothing;
    end loop;
    insert into public.deco_settings (key, value) values ('migration_07_sav', to_jsonb(now()));
  end if;
end;
$$;

-- ───────────────────────── 5 · Sécurité ─────────────────────────
-- Comme les autres tables : invisible avec la clé publique, réservé au serveur (clé secrète).
alter table public.deco_sav enable row level security;
revoke all on public.deco_sav from anon, authenticated;
grant select, insert, update, delete on public.deco_sav to service_role;

revoke all on function public.gestion_save(bigint, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.gestion_save(bigint, jsonb, jsonb, jsonb, jsonb) to service_role;
revoke all on function public.sav_load(text) from public, anon, authenticated;
revoke all on function public.sav_save(text, jsonb, jsonb, integer) from public, anon, authenticated;
grant execute on function public.sav_load(text) to service_role;
grant execute on function public.sav_save(text, jsonb, jsonb, integer) to service_role;

-- Les fonctions viennent de changer : on demande à l'API de relire le schéma tout de suite.
notify pgrst, 'reload schema';

-- ───────────────────────── 6 · Vérification ─────────────────────────
-- Doit afficher une ligne : nombre de produits, combien ont un fournisseur, pièces en stock, demandes de SAV.
select (select count(*) from public.deco_articles)                       as produits,
       (select count(*) from public.deco_articles where supplier <> '')  as avec_fournisseur,
       (select coalesce(sum(stock), 0) from public.deco_articles)        as pieces_disponibles,
       (select coalesce(sum(showroom), 0) from public.deco_articles)     as pieces_showroom,
       (select count(*) from public.deco_sav where scope = 'real')       as demandes_sav;


-- ════════════════════════════════════════════════════════════════════════════════════════
-- 09 · Chiffre d'affaires (bouton « Chiffre d'affaires » de l'accueil)
--
-- À lancer UNE fois dans Supabase : SQL Editor → coller tout ce fichier → Run.
-- Sans danger si on le relance : rien n'est effacé, rien n'est créé en double.
--
-- Crée la table deco_ca : une ligne par saisie, soit un chiffre d'affaires (mode « CA »),
-- soit un encaissement (CB, ESPECE, FLOA, VIREMENT). Elle remplace la table « sales »
-- de l'ancien projet séparé, qui n'est plus utilisé.
-- ════════════════════════════════════════════════════════════════════════════════════════

create table if not exists public.deco_ca (
  id             uuid primary key default gen_random_uuid(),
  -- 'real' = vraies saisies ; 'test' = saisies faites en mode test (jamais mélangées aux vraies).
  scope          text not null default 'real' check (scope in ('real', 'test')),
  date           date not null,
  amount         numeric(12, 2) not null check (amount >= 0),
  payment_method text not null check (payment_method in ('CB', 'ESPECE', 'FLOA', 'VIREMENT', 'CA')),
  client_name    text not null default 'Client',
  description    text not null default '',
  order_number   text not null default '',
  created_at     timestamptz not null default now()
);

create index if not exists deco_ca_scope_date_idx on public.deco_ca (scope, date desc);

-- Sécurité : comme les autres tables, invisible avec la clé publique, réservée au serveur (clé secrète).
alter table public.deco_ca enable row level security;
revoke all on public.deco_ca from anon, authenticated;
grant select, insert, update, delete on public.deco_ca to service_role;

-- Prévient l'API de Supabase qu'une table vient d'arriver (sinon elle peut mettre un moment à la voir).
notify pgrst, 'reload schema';

-- Vérification : doit afficher une ligne avec 0 saisie la première fois.
select count(*) as saisies_reelles from public.deco_ca where scope = 'real';
