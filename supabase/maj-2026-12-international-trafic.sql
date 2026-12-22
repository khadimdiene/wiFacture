-- ═════════════════════════════════════════════════════════════════════════════
-- WURE : mise à jour de décembre 2026
--   1. Pays et couleur des factures (Paramètres › Entreprise)
--   2. Essai de 14 jours pour les comptes créés avec Google / Facebook (sans téléphone)
--   3. Compteur de visites du site (Administration › Trafic)
-- À coller une fois dans Supabase › SQL Editor, puis « Run ». Peut être relancé sans risque.
-- ═════════════════════════════════════════════════════════════════════════════

-- 1. Pays et couleur des factures
alter table public.company_settings add column if not exists brand_color text;
alter table public.company_settings add column if not exists country text default 'SN';

-- 2. Essai pour les inscriptions Google / Facebook
--    Ces comptes n'ont pas de téléphone à l'inscription : l'essai démarre quand le
--    propriétaire donne son numéro WhatsApp (même règle anti-abus : un essai par
--    téléphone et par email).
create or replace function public.claim_trial(p_phone text)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare
  o organizations%rowtype;
  v_phone text := public.normalize_phone(p_phone);
  v_email text;
  v_claimed integer;
begin
  if auth.uid() is null then raise exception 'Non connecté.'; end if;
  select * into o from organizations where id = public.current_org_id() for update;
  if not found then raise exception 'Entreprise introuvable.'; end if;
  if o.owner_id <> auth.uid() then raise exception 'Seul le propriétaire peut activer l''essai.'; end if;
  if v_phone is null then raise exception 'Indiquez votre numéro WhatsApp (9 chiffres minimum).'; end if;
  if o.plan <> 'gratuit' or o.plan_expires_at is not null or o.is_trial then
    raise exception 'Cet espace a déjà eu son essai ou un abonnement.';
  end if;
  if exists (select 1 from trial_claims where organization_id = o.id) then
    raise exception 'Cet espace a déjà eu son essai.';
  end if;

  select public.normalize_email(email) into v_email from profiles where id = auth.uid();
  if v_email is null or public.is_disposable_email(v_email) then
    raise exception 'L''essai n''est pas disponible pour cette adresse email.';
  end if;

  -- Le numéro est enregistré dans tous les cas (support WhatsApp).
  update profiles set phone = coalesce(nullif(phone, ''), p_phone) where id = auth.uid();
  update organizations set phone = coalesce(nullif(phone, ''), p_phone) where id = o.id;

  insert into trial_claims (claim, organization_id)
  values ('phone:' || v_phone, o.id), ('email:' || v_email, o.id)
  on conflict (claim) do nothing;
  get diagnostics v_claimed = row_count;
  if v_claimed < 2 then
    raise exception 'Ce numéro ou cet email a déjà bénéficié d''un essai. Le forfait Gratuit reste disponible, ou choisissez un abonnement.';
  end if;

  update organizations set plan = 'entreprise', plan_expires_at = now() + interval '14 days', is_trial = true
   where id = o.id;
  return now() + interval '14 days';
end $$;

revoke execute on function public.claim_trial(text) from public, anon;
grant execute on function public.claim_trial(text) to authenticated;

-- 3. Visites du site (sans cookie : une empreinte anonyme qui change chaque jour,
--    aucune adresse IP n'est conservée). Écriture réservée au serveur WURE.
create table if not exists public.site_visits (
  id          bigserial primary key,
  created_at  timestamptz not null default now(),
  visitor     text not null,
  path        text not null,
  referrer    text,
  country     text,
  device      text,
  is_app      boolean not null default false
);
create index if not exists site_visits_created_idx on public.site_visits (created_at);
alter table public.site_visits enable row level security;  -- aucune règle : invisible depuis l'application

create or replace function public.track_visit(
  p_visitor text, p_path text, p_referrer text, p_country text, p_device text, p_app boolean
) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into site_visits (visitor, path, referrer, country, device, is_app)
  values (left(p_visitor, 64), left(coalesce(p_path, '/'), 200), left(p_referrer, 120),
          left(upper(p_country), 2), left(p_device, 10), coalesce(p_app, false));
  -- Ménage : on garde 13 mois.
  if random() < 0.002 then
    delete from site_visits where created_at < now() - interval '400 days';
  end if;
end $$;

revoke execute on function public.track_visit(text, text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.track_visit(text, text, text, text, text, boolean) to service_role;

create or replace function public.admin_traffic(p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_from timestamptz := date_trunc('day', now()) - make_interval(days => v_days - 1);
  v_out jsonb;
begin
  if not public.is_super_admin() then raise exception 'Accès réservé au super administrateur.'; end if;

  with v as (select * from site_visits where created_at >= v_from),
  site as (select * from v where not is_app)
  select jsonb_build_object(
    'days', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d::date, 'visitors', coalesce(x.visitors, 0), 'views', coalesce(x.views, 0)) order by d), '[]'::jsonb)
      from generate_series(v_from, date_trunc('day', now()), interval '1 day') d
      left join (
        select date_trunc('day', created_at) as day, count(distinct visitor) as visitors, count(*) as views
        from site group by 1
      ) x on x.day = d
    ),
    'now', (select count(distinct visitor) from v where created_at >= now() - interval '5 minutes'),
    'today', (select count(distinct visitor) from site where created_at >= date_trunc('day', now())),
    'visits', (select count(*) from (select distinct visitor, date_trunc('day', created_at) from site) s),
    'views', (select count(*) from site),
    'app_users', (select count(distinct visitor) from v where is_app),
    'signups', (select count(*) from organizations where created_at >= v_from),
    'pages', (select coalesce(jsonb_agg(p), '[]'::jsonb) from (
      select path as label, count(*) as views, count(distinct visitor) as visitors from site group by path order by 2 desc limit 10) p),
    'sources', (select coalesce(jsonb_agg(p), '[]'::jsonb) from (
      select coalesce(referrer, 'Accès direct') as label, count(distinct visitor) as visitors from site group by 1 order by 2 desc limit 10) p),
    'countries', (select coalesce(jsonb_agg(p), '[]'::jsonb) from (
      select coalesce(country, '??') as label, count(distinct visitor) as visitors from site group by 1 order by 2 desc limit 12) p),
    'devices', (select coalesce(jsonb_agg(p), '[]'::jsonb) from (
      select coalesce(device, 'autre') as label, count(distinct visitor) as visitors from site group by 1 order by 2 desc) p)
  ) into v_out;
  return v_out;
end $$;

revoke execute on function public.admin_traffic(integer) from public, anon;
grant execute on function public.admin_traffic(integer) to authenticated;

select 'Mise à jour WURE (pays, essai Google, trafic) OK' as resultat;
