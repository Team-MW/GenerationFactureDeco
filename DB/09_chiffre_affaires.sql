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
