-- ============================================================================
-- 08 · RESYNCHRONISATION APRÈS LA MISE EN LIGNE
--
-- À lancer UNE fois, JUSTE APRÈS avoir mis en ligne la version du site qui accompagne le script 07,
-- et seulement si la page Paramètres > « État de la base » signale des fiches ou des demandes de SAV
-- modifiées par l'ancienne version du site.
--
-- Pourquoi : le script 07 a été lancé alors que l'ancienne version du site était encore en ligne.
-- Cette ancienne version a continué d'écrire dans les anciens blocs (« gestion_fiches », « gestion_sav »),
-- que la nouvelle version ne lit plus. Ce script recopie ces blocs dans les colonnes et dans la table deco_sav.
--
-- Sécurité : si les anciens blocs n'ont pas été modifiés depuis la mise à niveau, le script ne fait rien.
-- Ne pas le lancer plusieurs jours après la mise en ligne : il remplacerait les fiches par celles de l'ancien bloc.
-- ============================================================================

do $$
declare
  marque  timestamptz;
  ecrit   timestamptz;
  fiches  jsonb;
  bloc    jsonb;
  n       integer;
begin
  -- Fiches produits
  select updated_at into marque from public.deco_settings where key = 'migration_07_fiches';
  select updated_at, value into ecrit, fiches from public.deco_settings where key = 'gestion_fiches';
  if marque is null then
    raise notice 'Script 07 jamais lancé : rien à resynchroniser.';
  elsif ecrit is null or ecrit <= marque then
    raise notice 'Fiches produits : aucune modification par l''ancienne version, rien à faire.';
  else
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
    get diagnostics n = row_count;
    update public.deco_settings set updated_at = now() where key = 'migration_07_fiches';
    raise notice 'Fiches produits : % fiche(s) reprise(s) depuis l''ancien bloc.', n;
  end if;

  -- Demandes de SAV (les vraies, pas celles du mode test)
  select updated_at into marque from public.deco_settings where key = 'migration_07_sav';
  select updated_at, value into ecrit, bloc from public.deco_settings where key = 'gestion_sav';
  if marque is null or ecrit is null or ecrit <= marque then
    raise notice 'SAV : aucune modification par l''ancienne version, rien à faire.';
  else
    insert into public.deco_sav (
      id, scope, number, created_at, status, kind, customer, order_number, product, problem,
      visit_date, visit_moment, technician, visit_note, report, done_at, refunded, history
    )
    select t->>'id', 'real', t->>'number', coalesce(nullif(t->>'createdAt', '')::timestamptz, now()),
           case when t->>'status' in ('nouvelle', 'planifiee', 'terminee', 'annulee') then t->>'status' else 'nouvelle' end,
           coalesce(t->>'kind', 'autre'), coalesce(t->'customer', '{}'::jsonb), coalesce(t->>'orderNumber', ''),
           coalesce(t->>'product', ''), coalesce(t->>'problem', ''), nullif(t->>'visitDate', '')::date,
           coalesce(t->>'visitMoment', ''), coalesce(t->>'technician', ''), coalesce(t->>'visitNote', ''),
           coalesce(t->>'report', ''), nullif(t->>'doneAt', '')::timestamptz, (t->>'refunded')::numeric,
           coalesce(t->'history', '[]'::jsonb)
      from jsonb_array_elements(case when jsonb_typeof(bloc->'tickets') = 'array' then bloc->'tickets' else '[]'::jsonb end) t
     where coalesce(t->>'id', '') <> '' and coalesce(t->>'number', '') <> ''
    on conflict (id) do update
       set status = excluded.status, kind = excluded.kind, customer = excluded.customer, order_number = excluded.order_number,
           product = excluded.product, problem = excluded.problem, visit_date = excluded.visit_date,
           visit_moment = excluded.visit_moment, technician = excluded.technician, visit_note = excluded.visit_note,
           report = excluded.report, done_at = excluded.done_at, refunded = excluded.refunded, history = excluded.history
     where public.deco_sav.scope = 'real';
    get diagnostics n = row_count;
    insert into public.deco_settings (key, value)
    values ('gestion_sav_compteur_real', to_jsonb(greatest(0, coalesce((bloc->>'counter')::integer, 0))))
    on conflict (key) do update
       set value = to_jsonb(greatest((public.deco_settings.value #>> '{}')::integer, (excluded.value #>> '{}')::integer)), updated_at = now();
    update public.deco_settings set updated_at = now() where key = 'migration_07_sav';
    raise notice 'SAV : % demande(s) reprise(s) depuis l''ancien bloc.', n;
  end if;
end;
$$;

-- Vérification : même ligne de contrôle que le script 07.
select (select count(*) from public.deco_articles)                       as produits,
       (select count(*) from public.deco_articles where supplier <> '')  as avec_fournisseur,
       (select coalesce(sum(stock), 0) from public.deco_articles)        as pieces_disponibles,
       (select coalesce(sum(showroom), 0) from public.deco_articles)     as pieces_showroom,
       (select count(*) from public.deco_sav where scope = 'real')       as demandes_sav;
