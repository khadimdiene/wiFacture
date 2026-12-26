-- ============================================================================
-- WiFacture — Schéma complet multi-entreprises (SaaS)
-- ----------------------------------------------------------------------------
-- À coller en entier dans Supabase > SQL Editor > Run.
-- Le script est ré-exécutable : il crée ce qui manque et met à niveau
-- l'existant sans supprimer de données.
--
-- Principe (comme Odoo) : un seul tableau de bord, plusieurs entreprises.
--   * organizations         = une entreprise cliente (un « espace »)
--   * organization_members  = qui a accès à quelle entreprise, avec quel rôle
--   * chaque table métier porte organization_id ; la sécurité RLS garantit
--     qu'un utilisateur ne voit QUE les données de son entreprise active.
--   * plans                 = forfaits (Gratuit / Pro / Entreprise) et limites,
--     appliquées directement par la base (impossible à contourner côté navigateur).
-- ============================================================================

create extension if not exists "uuid-ossp";
create extension if not exists pgcrypto;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. FORFAITS
-- null = illimité
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.plans (
  code                text primary key,
  name                text not null,
  price_monthly       integer,          -- FCFA / mois (null = pas d'offre mensuelle)
  price_yearly        integer,          -- FCFA / an
  max_stores          integer,
  max_users           integer,
  max_products        integer,
  max_invoices_month  integer,
  modules             text[] not null default '{}',
  sort                integer not null default 0
);

insert into public.plans (code, name, price_monthly, price_yearly, max_stores, max_users, max_products, max_invoices_month, modules, sort) values
  ('gratuit', 'Gratuit', 0, 0, 1, 1, 50, 20,
    array['dashboard','invoices','quotes','contacts','pos','inventory','settings'], 1),
  ('pro', 'Pro', 5000, 50000, 2, 3, null, null,
    array['dashboard','invoices','quotes','orders','contacts','pos','inventory','purchases','cessions','reporting','team','settings'], 2),
  ('entreprise', 'Entreprise', null, 150000, null, null, null, null,
    array['dashboard','invoices','quotes','orders','contacts','pos','inventory','purchases','cessions','reporting','team','settings','logistics','manufacturing','accounting'], 3)
on conflict (code) do update set
  name = excluded.name, price_monthly = excluded.price_monthly, price_yearly = excluded.price_yearly,
  max_stores = excluded.max_stores, max_users = excluded.max_users, max_products = excluded.max_products,
  max_invoices_month = excluded.max_invoices_month, modules = excluded.modules, sort = excluded.sort;

-- L'ancien plan « Business » est remplacé par « Entreprise ».
delete from public.plans where code not in ('gratuit','pro','entreprise');

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. ENTREPRISES, MEMBRES, INVITATIONS, PROFILS
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.organizations (
  id               uuid primary key default gen_random_uuid(),
  name             text not null,
  owner_id         uuid references auth.users(id) on delete set null,
  plan             text not null default 'gratuit' references public.plans(code),
  billing_cycle    text not null default 'mensuel' check (billing_cycle in ('mensuel','annuel')),
  plan_expires_at  timestamptz,
  is_trial         boolean not null default false,
  status           text not null default 'actif' check (status in ('actif','suspendu')),
  phone            text,
  created_at       timestamptz not null default now()
);

create table if not exists public.stores (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  location    text,
  created_at  timestamptz not null default now()
);

create table if not exists public.organization_members (
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  user_id          uuid not null references auth.users(id) on delete cascade,
  role             text not null default 'owner'
                   check (role in ('owner','admin','comptable','commercial','caissier','lecture')),
  store_id         uuid references public.stores(id) on delete set null,
  created_at       timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index if not exists organization_members_user_idx on public.organization_members(user_id);

create table if not exists public.organization_invites (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  email            text not null,
  role             text not null default 'commercial'
                   check (role in ('admin','comptable','commercial','caissier','lecture')),
  invited_by       uuid references auth.users(id) on delete set null,
  created_at       timestamptz not null default now()
);
create unique index if not exists organization_invites_org_email_idx
  on public.organization_invites(organization_id, lower(email));
-- Lien d'invitation personnel (jeton secret) et boutique attribuée à l'invité.
alter table public.organization_invites add column if not exists token uuid not null default gen_random_uuid();
alter table public.organization_invites add column if not exists store_id uuid references public.stores(id) on delete set null;
create unique index if not exists organization_invites_token_idx on public.organization_invites(token);

create table if not exists public.profiles (
  id          uuid primary key,
  full_name   text,
  email       text not null,
  created_at  timestamptz default now()
);
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists current_org_id uuid references public.organizations(id) on delete set null;
alter table public.profiles add column if not exists is_super_admin boolean not null default false;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. FONCTIONS DE SÉCURITÉ (utilisées par les règles RLS)
-- ─────────────────────────────────────────────────────────────────────────────

-- Entreprises dont l'utilisateur connecté est membre (évite la récursion dans les règles RLS).
create or replace function public.my_org_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select organization_id from organization_members where user_id = auth.uid()
$$;

-- Entreprise active de l'utilisateur connecté (vérifie qu'il en est bien membre).
create or replace function public.current_org_id()
returns uuid language sql stable security definer set search_path = public as $$
  select p.current_org_id
  from profiles p
  where p.id = auth.uid()
    and exists (select 1 from organization_members m
                where m.user_id = p.id and m.organization_id = p.current_org_id)
$$;

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_super_admin from profiles where id = auth.uid()), false)
$$;

create or replace function public.member_role(p_org uuid)
returns text language sql stable security definer set search_path = public as $$
  select role from organization_members where organization_id = p_org and user_id = auth.uid()
$$;

-- Forfait réellement appliqué : un forfait payant expiré retombe sur « gratuit ».
create or replace function public.org_plan(p_org uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
           when o.plan <> 'gratuit' and o.plan_expires_at is not null and o.plan_expires_at < now()
             then 'gratuit'
           else o.plan
         end
  from organizations o where o.id = p_org
$$;

create or replace function public.org_has_module(p_org uuid, p_module text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(p_module = any(pl.modules), false)
  from plans pl where pl.code = public.org_plan(p_org)
$$;

-- Écriture autorisée : membre non « lecture seule » d'une entreprise non suspendue.
create or replace function public.can_write(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from organization_members m
    join organizations o on o.id = m.organization_id
    where m.organization_id = p_org and m.user_id = auth.uid()
      and m.role <> 'lecture' and o.status = 'actif'
  )
$$;

create or replace function public.can_admin(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from organization_members
    where organization_id = p_org and user_id = auth.uid() and role in ('owner','admin')
  )
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. TABLES MÉTIER
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null, email text, phone text, address text,
  type text default 'client', status text default 'Actif',
  created_at timestamptz default now()
);

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  reference text not null,
  client_id uuid references public.clients(id) on delete set null,
  customer text not null,
  salesman text,
  amount numeric default 0, subtotal numeric default 0, tax_amount numeric default 0,
  status text default 'brouillon' check (status in ('brouillon','envoyée','payée','en retard')),
  date date not null default current_date,
  due_date date,
  invoice_number text,
  items jsonb default '[]',
  created_at timestamptz default now()
);
alter table public.invoices add column if not exists document_type text default 'Facture';

create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  reference text not null, customer text not null,
  amount numeric default 0, date date default current_date,
  status text default 'En attente',
  created_at timestamptz default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null, customer text not null,
  amount numeric default 0, date date default current_date,
  status text default 'En cours',
  created_at timestamptz default now()
);

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  reference text not null, supplier text not null, item_name text,
  quantity integer default 1, unit text default 'Pièce',
  date date default current_date, amount numeric default 0,
  status text default 'en attente' check (status in ('reçue','en attente','annulée')),
  created_at timestamptz default now()
);

create table if not exists public.deliveries (
  id uuid primary key default gen_random_uuid(),
  reference text not null, customer text not null, address text,
  driver text default 'Non assigné',
  status text default 'en préparation' check (status in ('en préparation','en transit','livré')),
  expected_date date,
  created_at timestamptz default now()
);

create table if not exists public.manufacturing_orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null, product text not null,
  quantity integer default 1, start_date date default current_date, end_date date,
  status text default 'planifié' check (status in ('planifié','en cours','terminé')),
  progress integer default 0,
  created_at timestamptz default now()
);

create table if not exists public.consignments (
  id uuid primary key default gen_random_uuid(),
  reference text not null,
  client_id uuid references public.clients(id) on delete set null,
  item_name text not null, quantity integer default 1,
  unit_price numeric default 0, total_amount numeric default 0, paid_amount numeric default 0,
  status text default 'En cours' check (status in ('En cours','Vendu','Retourné')),
  created_at timestamptz default now()
);

create table if not exists public.company_settings (
  id uuid primary key default gen_random_uuid(),
  legal_name text default 'WiFacture', logo_url text, ninea text, rccm text,
  social_address text, email text, pro_phone text,
  region text default 'Dakar', currency text default 'XOF',
  invoice_template text default 'Standard',
  created_at timestamptz default now()
);

-- Produits : rattachés à une boutique (le stock est suivi par boutique).
create table if not exists public.products (
  id          uuid primary key default gen_random_uuid(),
  store_id    uuid references public.stores(id) on delete cascade,
  name        text not null,
  sku         text,
  category    text,
  price       numeric not null default 0,
  cost_price  numeric not null default 0,
  stock       integer not null default 0,
  min_stock   integer not null default 0,
  track_stock boolean not null default true,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);
alter table public.products add column if not exists store_id uuid references public.stores(id) on delete cascade;
alter table public.products add column if not exists cost_price numeric not null default 0;
alter table public.products add column if not exists min_stock integer not null default 0;
alter table public.products add column if not exists track_stock boolean not null default true;
alter table public.products add column if not exists is_active boolean not null default true;
-- Photos du produit (2 au maximum), pour le reconnaître d'un coup d'œil à la caisse.
alter table public.products add column if not exists images text[] not null default '{}';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'products_images_max') then
    alter table public.products add constraint products_images_max check (cardinality(images) <= 2);
  end if;
end $$;

-- Ventes de caisse (POS)
create table if not exists public.sales (
  id              uuid primary key default gen_random_uuid(),
  store_id        uuid references public.stores(id) on delete set null,
  reference       text not null,
  total           numeric not null default 0,
  payment_method  text not null check (payment_method in ('Espèces','Wave','Orange Money','Carte')),
  status          text not null default 'validée' check (status in ('validée','annulée')),
  cashier_id      uuid default auth.uid(),
  created_at      timestamptz not null default now()
);

-- Sessions de caisse : ouverture (fond de caisse) puis fermeture validée et comptée.
create table if not exists public.cash_sessions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  store_id         uuid not null references public.stores(id) on delete cascade,
  status           text not null default 'ouverte' check (status in ('ouverte','fermée')),
  opened_by        uuid references auth.users(id) on delete set null,
  opened_at        timestamptz not null default now(),
  opening_float    integer not null default 0 check (opening_float >= 0),
  closed_by        uuid references auth.users(id) on delete set null,
  closed_at        timestamptz,
  counted_cash     integer check (counted_cash is null or counted_cash >= 0),
  expected_cash    integer,
  totals           jsonb,
  note             text check (note is null or char_length(note) <= 500)
);
create unique index if not exists cash_sessions_one_open_idx on public.cash_sessions(store_id) where status = 'ouverte';
create index if not exists cash_sessions_store_idx on public.cash_sessions(store_id, opened_at desc);
alter table public.sales add column if not exists session_id uuid references public.cash_sessions(id) on delete set null;
create index if not exists sales_session_idx on public.sales(session_id);

create table if not exists public.sale_items (
  id          uuid primary key default gen_random_uuid(),
  sale_id     uuid not null references public.sales(id) on delete cascade,
  product_id  uuid references public.products(id) on delete set null,
  name        text not null,
  unit_price  numeric not null default 0,
  quantity    integer not null default 1,
  total       numeric not null default 0
);

-- Colonnes éventuellement absentes sur des tables créées à la main auparavant.
alter table public.quotes  add column if not exists reference text;
alter table public.quotes  add column if not exists customer text;
alter table public.quotes  add column if not exists amount numeric default 0;
alter table public.quotes  add column if not exists date date default current_date;
alter table public.quotes  add column if not exists status text default 'En attente';
alter table public.quotes  add column if not exists created_at timestamptz default now();
alter table public.orders  add column if not exists reference text;
alter table public.orders  add column if not exists customer text;
alter table public.orders  add column if not exists amount numeric default 0;
alter table public.orders  add column if not exists date date default current_date;
alter table public.orders  add column if not exists status text default 'En cours';
alter table public.orders  add column if not exists created_at timestamptz default now();
alter table public.stores  add column if not exists location text;
alter table public.stores  add column if not exists created_at timestamptz default now();
alter table public.company_settings add column if not exists logo_url text;
alter table public.company_settings add column if not exists rccm text;
-- Couleur des factures (#rrggbb), choisie dans Paramètres ; vide = couleur reprise du logo.
alter table public.company_settings add column if not exists brand_color text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'company_settings_brand_color_hex') then
    alter table public.company_settings add constraint company_settings_brand_color_hex
      check (brand_color is null or brand_color ~ '^#[0-9a-fA-F]{6}$');
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. organization_id SUR TOUTES LES TABLES MÉTIER + unicité par entreprise
-- ─────────────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
  c record;
  tenant_tables text[] := array['stores','clients','invoices','quotes','orders','purchases','deliveries',
                                'manufacturing_orders','consignments','company_settings','products',
                                'sales','sale_items'];
begin
  foreach t in array tenant_tables loop
    execute format('alter table public.%I add column if not exists organization_id uuid references public.organizations(id) on delete cascade', t);
    execute format('alter table public.%I alter column organization_id set default public.current_org_id()', t);
    execute format('create index if not exists %I on public.%I(organization_id)', t || '_org_idx', t);

    -- Les anciennes contraintes UNIQUE globales (reference, sku) empêcheraient deux
    -- entreprises d'avoir la même numérotation : on les supprime.
    for c in
      select con.conname
      from pg_constraint con
      join pg_attribute a on a.attrelid = con.conrelid and a.attnum = any(con.conkey)
      where con.conrelid = format('public.%I', t)::regclass
        and con.contype = 'u'
        and array_length(con.conkey, 1) = 1
        and a.attname in ('reference','sku')
    loop
      execute format('alter table public.%I drop constraint %I', t, c.conname);
    end loop;
  end loop;
end $$;

create unique index if not exists invoices_org_reference_idx             on public.invoices(organization_id, reference);
create unique index if not exists quotes_org_reference_idx               on public.quotes(organization_id, reference);
create unique index if not exists orders_org_reference_idx               on public.orders(organization_id, reference);
create unique index if not exists purchases_org_reference_idx            on public.purchases(organization_id, reference);
create unique index if not exists deliveries_org_reference_idx           on public.deliveries(organization_id, reference);
create unique index if not exists manufacturing_orders_org_reference_idx on public.manufacturing_orders(organization_id, reference);
create unique index if not exists consignments_org_reference_idx         on public.consignments(organization_id, reference);
create unique index if not exists products_store_sku_idx                 on public.products(store_id, sku) where sku is not null and sku <> '';
create unique index if not exists company_settings_org_idx               on public.company_settings(organization_id);
create index if not exists products_store_idx      on public.products(store_id);
create index if not exists sales_org_created_idx   on public.sales(organization_id, created_at desc);
create index if not exists sale_items_sale_idx     on public.sale_items(sale_id);
create index if not exists invoices_org_created_idx on public.invoices(organization_id, created_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. LIMITES DES FORFAITS (appliquées par la base)
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.enforce_plan_limits()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_plan plans%rowtype;
  v_count integer;
begin
  select * into v_plan from plans where code = public.org_plan(new.organization_id);
  if not found then return new; end if;

  if tg_table_name = 'stores' and v_plan.max_stores is not null then
    select count(*) into v_count from stores where organization_id = new.organization_id;
    if v_count >= v_plan.max_stores then
      raise exception 'LIMITE_FORFAIT: Votre forfait % permet % boutique(s). Passez au forfait supérieur pour en ajouter.', v_plan.name, v_plan.max_stores;
    end if;
  elsif tg_table_name = 'products' and v_plan.max_products is not null then
    select count(*) into v_count from products where organization_id = new.organization_id;
    if v_count >= v_plan.max_products then
      raise exception 'LIMITE_FORFAIT: Votre forfait % permet % produits. Passez au forfait supérieur pour en ajouter.', v_plan.name, v_plan.max_products;
    end if;
  elsif tg_table_name = 'invoices' and v_plan.max_invoices_month is not null then
    select count(*) into v_count from invoices
      where organization_id = new.organization_id and created_at >= date_trunc('month', now());
    if v_count >= v_plan.max_invoices_month then
      raise exception 'LIMITE_FORFAIT: Votre forfait % permet % factures par mois. Passez au forfait supérieur pour continuer.', v_plan.name, v_plan.max_invoices_month;
    end if;
  elsif tg_table_name = 'organization_members' and v_plan.max_users is not null then
    select count(*) into v_count from organization_members where organization_id = new.organization_id;
    if v_count >= v_plan.max_users then
      raise exception 'LIMITE_FORFAIT: Votre forfait % permet % utilisateur(s).', v_plan.name, v_plan.max_users;
    end if;
  elsif tg_table_name = 'organization_invites' and v_plan.max_users is not null then
    select (select count(*) from organization_members where organization_id = new.organization_id)
         + (select count(*) from organization_invites where organization_id = new.organization_id)
      into v_count;
    if v_count >= v_plan.max_users then
      raise exception 'LIMITE_FORFAIT: Votre forfait % permet % utilisateur(s). Passez au forfait supérieur pour inviter plus de collaborateurs.', v_plan.name, v_plan.max_users;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists stores_plan_limit on public.stores;
create trigger stores_plan_limit before insert on public.stores
  for each row execute function public.enforce_plan_limits();
drop trigger if exists products_plan_limit on public.products;
create trigger products_plan_limit before insert on public.products
  for each row execute function public.enforce_plan_limits();
drop trigger if exists invoices_plan_limit on public.invoices;
create trigger invoices_plan_limit before insert on public.invoices
  for each row execute function public.enforce_plan_limits();
drop trigger if exists members_plan_limit on public.organization_members;
create trigger members_plan_limit before insert on public.organization_members
  for each row execute function public.enforce_plan_limits();
drop trigger if exists invites_plan_limit on public.organization_invites;
create trigger invites_plan_limit before insert on public.organization_invites
  for each row execute function public.enforce_plan_limits();

-- Un produit doit appartenir à une boutique de la même entreprise.
create or replace function public.check_product_store()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.store_id is not null and not exists (
    select 1 from stores where id = new.store_id and organization_id = new.organization_id
  ) then
    raise exception 'Boutique invalide pour ce produit.';
  end if;
  return new;
end $$;
drop trigger if exists products_store_check on public.products;
create trigger products_store_check before insert or update of store_id on public.products
  for each row execute function public.check_product_store();

-- Une invitation ne peut donner accès qu'à une boutique de l'entreprise qui invite.
create or replace function public.check_invite_store()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.store_id is not null and not exists (
    select 1 from stores where id = new.store_id and organization_id = new.organization_id
  ) then
    raise exception 'Boutique invalide pour cette invitation.';
  end if;
  return new;
end $$;
drop trigger if exists invites_store_check on public.organization_invites;
create trigger invites_store_check before insert or update of store_id, organization_id on public.organization_invites
  for each row execute function public.check_invite_store();

-- ─────────────────────────────────────────────────────────────────────────────
-- 6 bis. ANTI-ABUS : un seul essai gratuit par téléphone et par adresse email
--   Créer plusieurs emails ne donne pas plusieurs essais : le numéro WhatsApp et
--   l'email « normalisé » (gmail sans points ni +alias) sont mémorisés.
--   Les emails jetables n'ont pas d'essai (forfait Gratuit directement).
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.trial_claims (
  claim            text primary key,          -- 'phone:221771234567' ou 'email:aminata@gmail.com'
  organization_id  uuid references public.organizations(id) on delete set null,
  created_at       timestamptz not null default now()
);
alter table public.trial_claims enable row level security;  -- aucune règle : invisible depuis l'application

create or replace function public.normalize_phone(p text)
returns text language sql immutable set search_path = public as $$
  select case
           when d is null or length(d) < 9 then null
           when d like '00%' then substr(d, 3)
           when length(d) = 9 then '221' || d        -- numéro sénégalais saisi sans indicatif
           else d
         end
  from (select nullif(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '') as d) s
$$;

create or replace function public.normalize_email(p text)
returns text language sql immutable set search_path = public as $$
  select case when dom in ('gmail.com', 'googlemail.com')
              then replace(loc, '.', '') || '@gmail.com'
              else loc || '@' || dom end
  from (select split_part(split_part(lower(trim(coalesce(p, ''))), '@', 1), '+', 1) as loc,
               split_part(lower(trim(coalesce(p, ''))), '@', 2) as dom) s
$$;

create or replace function public.is_disposable_email(p text)
returns boolean language sql immutable set search_path = public as $$
  select split_part(lower(trim(coalesce(p, ''))), '@', 2) = any (array[
    'mailinator.com','yopmail.com','yopmail.fr','yopmail.net','guerrillamail.com','guerrillamail.net',
    'sharklasers.com','grr.la','10minutemail.com','10minutemail.net','temp-mail.org','tempmail.com',
    'tempmail.net','tempmailo.com','tempail.com','tmpmail.org','tmpmail.net','trashmail.com','trashmail.de',
    'getnada.com','nada.email','dispostable.com','maildrop.cc','mohmal.com','fakeinbox.com',
    'throwawaymail.com','mintemail.com','emailondeck.com','moakt.com','burnermail.io','mailnesia.com',
    'mytemp.email','inboxkitten.com','mailcatch.com','tempr.email','discard.email','spamgourmet.com',
    'jetable.org','minuteinbox.com','emailfake.com','email-fake.com','crazymailing.com','mail.tm',
    'mailpoof.com','tempinbox.com','spambox.us','33mail.com','byom.de','harakirimail.com','luxusmail.org'
  ])
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. INSCRIPTION : création automatique de l'espace entreprise
--    (ou rattachement à l'entreprise qui a invité cet email)
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.setup_user_workspace(p_user uuid, p_email text, p_meta jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  v_inv organization_invites%rowtype;
  v_name text;
  v_phone text;
  v_email_key text;
  v_trial boolean;
  v_claimed integer;
  v_token text := p_meta->>'invite_token';
begin
  insert into profiles (id, email, full_name, phone)
  values (p_user, p_email, coalesce(p_meta->>'full_name', ''), p_meta->>'phone')
  on conflict (id) do update set email = excluded.email;

  -- 1) Lien d'invitation personnel : il fait foi, même si l'email saisi diffère.
  if v_token ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into v_inv from organization_invites where token = v_token::uuid;
  end if;
  -- 2) Sinon, une invitation enregistrée pour cet email.
  if v_inv.id is null then
    select * into v_inv from organization_invites
     where lower(email) = lower(p_email) order by created_at limit 1;
  end if;

  if v_inv.id is not null then
    -- Invité par une entreprise : il rejoint cet espace avec le rôle et la boutique prévus.
    delete from organization_invites where id = v_inv.id;
    insert into organization_members (organization_id, user_id, role, store_id)
    values (v_inv.organization_id, p_user, v_inv.role, v_inv.store_id)
    on conflict do nothing;
    v_org := v_inv.organization_id;
  else
    -- Nouveau commerçant : nouvel espace avec 14 jours d'essai du forfait Entreprise,
    -- seulement si ce téléphone et cet email n'ont jamais eu d'essai.
    v_name := coalesce(nullif(trim(p_meta->>'company_name'), ''),
                       nullif(trim(p_meta->>'full_name'), ''),
                       split_part(p_email, '@', 1));
    v_phone := public.normalize_phone(p_meta->>'phone');
    v_email_key := public.normalize_email(p_email);
    v_trial := v_phone is not null
               and not public.is_disposable_email(p_email)
               and not exists (select 1 from trial_claims
                               where claim in ('phone:' || v_phone, 'email:' || v_email_key));

    insert into organizations (name, owner_id, plan, phone)
    values (v_name, p_user, 'gratuit', p_meta->>'phone')
    returning id into v_org;

    -- Réservation atomique : l'essai n'est accordé que si les DEUX réservations
    -- (téléphone + email) ont réussi. Deux inscriptions simultanées ne peuvent pas en profiter.
    if v_trial then
      insert into trial_claims (claim, organization_id)
      values ('phone:' || v_phone, v_org), ('email:' || v_email_key, v_org)
      on conflict (claim) do nothing;
      get diagnostics v_claimed = row_count;
      if v_claimed = 2 then
        update organizations set plan = 'entreprise', plan_expires_at = now() + interval '14 days', is_trial = true
         where id = v_org;
      end if;
    end if;
    insert into organization_members (organization_id, user_id, role) values (v_org, p_user, 'owner');
    insert into stores (organization_id, name) values (v_org, 'Boutique principale');
    insert into company_settings (organization_id, legal_name, email, pro_phone)
    values (v_org, v_name, p_email, p_meta->>'phone');
  end if;

  update profiles set current_org_id = v_org,
                      is_super_admin = is_super_admin or lower(p_email) = 'khadimdiene47@gmail.com'
   where id = p_user;
  if lower(p_email) = 'khadimdiene47@gmail.com' then
    update organizations set plan = 'entreprise', plan_expires_at = null, is_trial = false
     where id = v_org and owner_id = p_user;
  end if;
  return v_org;
end $$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.setup_user_workspace(new.id, new.email, coalesce(new.raw_user_meta_data, '{}'::jsonb));
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ─────────────────────────────────────────────────────────────────────────────
-- 8. MIGRATION DES COMPTES ET DONNÉES EXISTANTS
-- ─────────────────────────────────────────────────────────────────────────────
do $$
declare
  u record;
  v_admin_org uuid;
  v_has_null boolean;
  t text;
begin
  -- Chaque utilisateur existant sans entreprise reçoit son espace.
  for u in
    select au.id, au.email, au.raw_user_meta_data
    from auth.users au
    where not exists (select 1 from organization_members m where m.user_id = au.id)
  loop
    perform public.setup_user_workspace(u.id, u.email, coalesce(u.raw_user_meta_data, '{}'::jsonb));
  end loop;

  -- Super administrateur de la plateforme : son propre espace est en Entreprise, sans échéance.
  update profiles set is_super_admin = true where lower(email) = 'khadimdiene47@gmail.com';
  update organizations set plan = 'entreprise', plan_expires_at = null, is_trial = false, status = 'actif'
   where owner_id in (select id from profiles where is_super_admin);

  -- Les données de test créées avant le multi-entreprises sont rattachées
  -- à l'espace du super administrateur.
  select m.organization_id into v_admin_org
  from organization_members m join profiles p on p.id = m.user_id
  where p.is_super_admin and m.role = 'owner'
  order by m.created_at limit 1;

  if v_admin_org is not null then
    foreach t in array array['stores','clients','invoices','quotes','orders','purchases','deliveries',
                             'manufacturing_orders','consignments','products','sales','sale_items'] loop
      execute format('update public.%I set organization_id = $1 where organization_id is null', t) using v_admin_org;
    end loop;
    -- Paramètres orphelins : seulement si l'espace n'en a pas déjà.
    if not exists (select 1 from company_settings where organization_id = v_admin_org) then
      update company_settings set organization_id = v_admin_org
       where id = (select id from company_settings where organization_id is null order by created_at limit 1);
    end if;
  end if;

  -- Produits sans boutique : rattachés à la première boutique de leur entreprise.
  update products p set store_id = (
    select s.id from stores s where s.organization_id = p.organization_id order by s.created_at limit 1)
  where p.store_id is null;

  -- organization_id devient obligatoire quand il n'y a plus de ligne orpheline.
  foreach t in array array['stores','clients','invoices','quotes','orders','purchases','deliveries',
                           'manufacturing_orders','consignments','company_settings','products','sales','sale_items'] loop
    if not exists (select 1 from information_schema.columns
                   where table_schema='public' and table_name=t and column_name='organization_id' and is_nullable='NO') then
      execute format('select exists (select 1 from public.%I where organization_id is null)', t) into v_has_null;
      if not v_has_null then
        execute format('alter table public.%I alter column organization_id set not null', t);
      end if;
    end if;
  end loop;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 9. SÉCURITÉ RLS : chaque entreprise ne voit que ses propres données
-- ─────────────────────────────────────────────────────────────────────────────
do $$
declare
  t text;
  pol record;
  module_of jsonb := '{
    "quotes":"quotes","orders":"orders","purchases":"purchases","deliveries":"logistics",
    "manufacturing_orders":"manufacturing","consignments":"cessions"
  }'::jsonb;
  write_check text;
begin
  foreach t in array array['stores','clients','invoices','quotes','orders','purchases','deliveries',
                           'manufacturing_orders','consignments','company_settings','products','sales','sale_items'] loop
    execute format('alter table public.%I enable row level security', t);
    for pol in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', pol.policyname, t);
    end loop;

    write_check := 'organization_id = (select public.current_org_id()) and public.can_write(organization_id)';
    if module_of ? t then
      write_check := write_check || format(' and public.org_has_module(organization_id, %L)', module_of->>t);
    end if;

    execute format('create policy tenant_select on public.%I for select to authenticated using (organization_id = (select public.current_org_id()))', t);
    execute format('create policy tenant_insert on public.%I for insert to authenticated with check (%s)', t, write_check);
    execute format('create policy tenant_update on public.%I for update to authenticated using (organization_id = (select public.current_org_id())) with check (%s)', t, write_check);
    execute format('create policy tenant_delete on public.%I for delete to authenticated using (organization_id = (select public.current_org_id()) and public.can_write(organization_id))', t);
  end loop;
end $$;

-- Paramètres et boutiques : modification réservée au propriétaire / administrateur.
do $$
declare t text;
begin
  foreach t in array array['stores','company_settings'] loop
    execute format('drop policy if exists tenant_insert on public.%I', t);
    execute format('drop policy if exists tenant_update on public.%I', t);
    execute format('drop policy if exists tenant_delete on public.%I', t);
    execute format('create policy tenant_insert on public.%I for insert to authenticated
      with check (organization_id = (select public.current_org_id()) and public.can_admin(organization_id))', t);
    execute format('create policy tenant_update on public.%I for update to authenticated
      using (organization_id = (select public.current_org_id()))
      with check (organization_id = (select public.current_org_id()) and public.can_admin(organization_id))', t);
    execute format('create policy tenant_delete on public.%I for delete to authenticated
      using (organization_id = (select public.current_org_id()) and public.can_admin(organization_id))', t);
  end loop;
end $$;

-- Plans : lisibles par tous (affichage des tarifs).
alter table public.plans enable row level security;
drop policy if exists plans_read on public.plans;
create policy plans_read on public.plans for select to anon, authenticated using (true);

-- Entreprises : visibles par leurs membres ; seuls nom et téléphone sont modifiables
-- par l'entreprise elle-même. Forfait et statut passent par les fonctions admin.
alter table public.organizations enable row level security;
drop policy if exists org_select on public.organizations;
drop policy if exists org_update on public.organizations;
create policy org_select on public.organizations for select to authenticated
  using (id in (select public.my_org_ids()));
create policy org_update on public.organizations for update to authenticated
  using (public.can_admin(id)) with check (public.can_admin(id));
revoke update on public.organizations from anon, authenticated;
grant update (name, phone) on public.organizations to authenticated;

alter table public.organization_members enable row level security;
drop policy if exists members_select on public.organization_members;
create policy members_select on public.organization_members for select to authenticated
  using (organization_id in (select public.my_org_ids()));

alter table public.organization_invites enable row level security;
drop policy if exists invites_select on public.organization_invites;
drop policy if exists invites_insert on public.organization_invites;
drop policy if exists invites_delete on public.organization_invites;
create policy invites_select on public.organization_invites for select to authenticated
  using (public.can_admin(organization_id));
create policy invites_insert on public.organization_invites for insert to authenticated
  with check (public.can_admin(organization_id) and organization_id = (select public.current_org_id()));
create policy invites_delete on public.organization_invites for delete to authenticated
  using (public.can_admin(organization_id));

alter table public.profiles enable row level security;
do $$ declare pol record; begin
  for pol in select policyname from pg_policies where schemaname='public' and tablename='profiles' loop
    execute format('drop policy %I on public.profiles', pol.policyname);
  end loop;
end $$;
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or id in (select m.user_id from public.organization_members m
              where m.organization_id in (select public.my_org_ids()))
  );
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from anon, authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

-- Anciennes tables non utilisées : verrouillées.
do $$ begin
  if to_regclass('public.inventory') is not null then
    execute 'alter table public.inventory enable row level security';
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 10. FONCTIONS APPELÉES PAR L'APPLICATION
-- ─────────────────────────────────────────────────────────────────────────────

-- Contexte complet de l'utilisateur connecté (entreprise active, forfait, rôle, limites).
create or replace function public.my_context()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_org uuid := public.current_org_id();
  v_res jsonb;
begin
  if auth.uid() is null then return null; end if;

  -- Utilisateur sans entreprise active valide : on prend sa première entreprise.
  if v_org is null then
    select organization_id into v_org from organization_members
     where user_id = auth.uid() order by created_at limit 1;
  end if;

  select jsonb_build_object(
    'user_id', p.id,
    'email', p.email,
    'full_name', p.full_name,
    'is_super_admin', p.is_super_admin,
    'organization', case when o.id is null then null else jsonb_build_object(
        'id', o.id, 'name', o.name, 'plan', o.plan, 'effective_plan', public.org_plan(o.id),
        'billing_cycle', o.billing_cycle, 'plan_expires_at', o.plan_expires_at,
        'is_trial', o.is_trial, 'status', o.status, 'phone', o.phone) end,
    'role', m.role,
    'store_id', m.store_id,
    'plan', (select to_jsonb(pl) from plans pl where pl.code = public.org_plan(o.id)),
    'usage', case when o.id is null then null else jsonb_build_object(
        'stores',   (select count(*) from stores   where organization_id = o.id),
        'users',    (select count(*) from organization_members where organization_id = o.id),
        'products', (select count(*) from products where organization_id = o.id),
        'invoices_month', (select count(*) from invoices where organization_id = o.id
                                                     and created_at >= date_trunc('month', now()))) end,
    'organizations', (select coalesce(jsonb_agg(jsonb_build_object('id', o2.id, 'name', o2.name, 'role', m2.role) order by o2.name), '[]'::jsonb)
                      from organization_members m2 join organizations o2 on o2.id = m2.organization_id
                      where m2.user_id = auth.uid())
  ) into v_res
  from profiles p
  left join organizations o on o.id = v_org
  left join organization_members m on m.organization_id = o.id and m.user_id = p.id
  where p.id = auth.uid();

  return v_res;
end $$;

-- Assure qu'un utilisateur connecté a bien un espace (comptes créés avant ce script).
create or replace function public.ensure_workspace()
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  v_user auth.users%rowtype;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;

  -- Invitations reçues alors que le compte existait déjà : on les accepte.
  declare v_inv organization_invites%rowtype;
  begin
    for v_inv in select * from organization_invites
                  where lower(email) = lower((select email from auth.users where id = auth.uid())) loop
      begin
        delete from organization_invites where id = v_inv.id;
        insert into organization_members (organization_id, user_id, role, store_id)
        values (v_inv.organization_id, auth.uid(), v_inv.role, v_inv.store_id)
        on conflict do nothing;
      exception when others then
        null; -- limite du forfait atteinte entre-temps : l'invitation est ignorée
      end;
    end loop;
  end;

  v_org := public.current_org_id();
  if v_org is not null then return v_org; end if;

  select organization_id into v_org from organization_members
   where user_id = auth.uid() order by created_at limit 1;
  if v_org is not null then
    update profiles set current_org_id = v_org where id = auth.uid();
    return v_org;
  end if;

  select * into v_user from auth.users where id = auth.uid();
  return public.setup_user_workspace(v_user.id, v_user.email, coalesce(v_user.raw_user_meta_data, '{}'::jsonb));
end $$;

-- Changer d'entreprise active (utilisateur membre de plusieurs espaces).
create or replace function public.switch_organization(p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from organization_members where organization_id = p_org and user_id = auth.uid()) then
    raise exception 'Accès refusé à cette entreprise.';
  end if;
  update profiles set current_org_id = p_org where id = auth.uid();
end $$;

-- Encaissement POS : vérifie le stock, le décrémente et enregistre la vente en une seule transaction.
create or replace function public.pos_checkout(p_store_id uuid, p_payment_method text, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  v_sale sales%rowtype;
  v_item jsonb;
  v_prod products%rowtype;
  v_qty integer;
  v_total numeric := 0;
  v_session uuid;
begin
  select organization_id into v_org from stores where id = p_store_id;
  if v_org is null or v_org is distinct from public.current_org_id() then
    raise exception 'Boutique introuvable.';
  end if;
  if not public.can_write(v_org) then
    raise exception 'Vous n''avez pas le droit d''encaisser dans cette entreprise.';
  end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Le panier est vide.';
  end if;

  -- Session de caisse : celle qui est ouverte, sinon une nouvelle (fond de caisse 0).
  select id into v_session from cash_sessions where store_id = p_store_id and status = 'ouverte';
  if v_session is null then
    insert into cash_sessions (organization_id, store_id, opened_by)
    values (v_org, p_store_id, auth.uid())
    on conflict (store_id) where status = 'ouverte' do nothing
    returning id into v_session;
    if v_session is null then
      select id into v_session from cash_sessions where store_id = p_store_id and status = 'ouverte';
    end if;
  end if;

  insert into sales (organization_id, store_id, reference, total, payment_method, cashier_id, session_id)
  values (v_org, p_store_id, 'T' || to_char(clock_timestamp(), 'YYMMDD-HH24MISS-MS'), 0, p_payment_method, auth.uid(), v_session)
  returning * into v_sale;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := greatest((v_item->>'quantity')::integer, 1);
    select * into v_prod from products
     where id = (v_item->>'product_id')::uuid and organization_id = v_org and store_id = p_store_id
     for update;
    if not found then
      raise exception 'Produit introuvable dans cette boutique.';
    end if;
    if v_prod.track_stock then
      if v_prod.stock < v_qty then
        raise exception 'Stock insuffisant pour « % » (reste %).', v_prod.name, v_prod.stock;
      end if;
      update products set stock = stock - v_qty where id = v_prod.id;
    end if;
    insert into sale_items (organization_id, sale_id, product_id, name, unit_price, quantity, total)
    values (v_org, v_sale.id, v_prod.id, v_prod.name, v_prod.price, v_qty, v_prod.price * v_qty);
    v_total := v_total + v_prod.price * v_qty;
  end loop;

  update sales set total = v_total where id = v_sale.id returning * into v_sale;
  return to_jsonb(v_sale);
end $$;

-- Annulation d'une vente : remet les articles en stock.
create or replace function public.pos_cancel_sale(p_sale_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_sale sales%rowtype;
begin
  select * into v_sale from sales where id = p_sale_id for update;
  if not found or v_sale.organization_id is distinct from public.current_org_id() then
    raise exception 'Vente introuvable.';
  end if;
  if not public.can_write(v_sale.organization_id) then
    raise exception 'Action non autorisée.';
  end if;
  if v_sale.status = 'annulée' then return; end if;
  if exists (select 1 from cash_sessions where id = v_sale.session_id and status = 'fermée') then
    raise exception 'Cette vente appartient à une caisse déjà fermée : elle ne peut plus être annulée.';
  end if;

  update products p set stock = p.stock + si.quantity
    from sale_items si
   where si.sale_id = v_sale.id and si.product_id = p.id and p.track_stock;
  update sales set status = 'annulée' where id = v_sale.id;
end $$;

-- Gestion d'équipe (réservée au propriétaire / administrateur).
create or replace function public.org_update_member(p_user uuid, p_role text, p_store uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid := public.current_org_id();
begin
  if not public.can_admin(v_org) then raise exception 'Action réservée aux administrateurs.'; end if;
  if p_role not in ('admin','comptable','commercial','caissier','lecture') then raise exception 'Rôle invalide.'; end if;
  if exists (select 1 from organization_members where organization_id = v_org and user_id = p_user and role = 'owner') then
    raise exception 'Le rôle du propriétaire ne peut pas être modifié.';
  end if;
  if p_store is not null and not exists (select 1 from stores where id = p_store and organization_id = v_org) then
    raise exception 'Boutique invalide.';
  end if;
  update organization_members set role = p_role, store_id = p_store
   where organization_id = v_org and user_id = p_user;
end $$;

create or replace function public.org_remove_member(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_org uuid := public.current_org_id();
begin
  if not public.can_admin(v_org) then raise exception 'Action réservée aux administrateurs.'; end if;
  if exists (select 1 from organization_members where organization_id = v_org and user_id = p_user and role = 'owner') then
    raise exception 'Le propriétaire ne peut pas être retiré.';
  end if;
  delete from organization_members where organization_id = v_org and user_id = p_user;
  update profiles set current_org_id = null where id = p_user and current_org_id = v_org;
end $$;

-- Liste des membres avec leur email (pour l'écran Équipe).
create or replace function public.org_members()
returns table (user_id uuid, email text, full_name text, role text, store_id uuid, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.user_id, p.email, p.full_name, m.role, m.store_id, m.created_at
  from organization_members m join profiles p on p.id = m.user_id
  where m.organization_id = public.current_org_id()
  order by m.created_at
$$;

-- ── Super administration de la plateforme ──
drop function if exists public.admin_list_organizations();
create or replace function public.admin_list_organizations()
returns table (
  id uuid, name text, owner_email text, owner_name text, phone text, plan text, effective_plan text,
  billing_cycle text, plan_expires_at timestamptz, is_trial boolean, status text,
  stores_count bigint, users_count bigint, products_count bigint,
  sales_30d numeric, invoices_count bigint, paid_total bigint, last_paid_at timestamptz,
  created_at timestamptz, last_activity_at timestamptz
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Accès réservé au super administrateur.'; end if;
  return query
  select o.id, o.name, p.email, p.full_name, coalesce(o.phone, p.phone), o.plan, public.org_plan(o.id),
         o.billing_cycle, o.plan_expires_at, o.is_trial, o.status,
         (select count(*) from stores s where s.organization_id = o.id),
         (select count(*) from organization_members m where m.organization_id = o.id),
         (select count(*) from products pr where pr.organization_id = o.id),
         (select coalesce(sum(sa.total), 0) from sales sa
           where sa.organization_id = o.id and sa.status = 'validée' and sa.created_at >= now() - interval '30 days'),
         (select count(*) from invoices i where i.organization_id = o.id),
         (select coalesce(sum(pa.amount), 0)::bigint from payments pa where pa.organization_id = o.id and pa.status = 'payé'),
         (select max(pa.paid_at) from payments pa where pa.organization_id = o.id and pa.status = 'payé'),
         o.created_at,
         greatest((select max(sa.created_at) from sales sa where sa.organization_id = o.id),
                  (select max(i.created_at) from invoices i where i.organization_id = o.id))
  from organizations o left join profiles p on p.id = o.owner_id
  order by o.created_at desc;
end $$;

create or replace function public.admin_update_organization(
  p_org uuid, p_plan text, p_billing_cycle text, p_expires_at timestamptz, p_status text
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Accès réservé au super administrateur.'; end if;
  update organizations set
    plan = p_plan,
    billing_cycle = p_billing_cycle,
    plan_expires_at = p_expires_at,
    status = p_status,
    is_trial = false
  where id = p_org;
end $$;

-- Droits d'exécution
revoke execute on function public.setup_user_workspace(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.my_context() to authenticated;
grant execute on function public.ensure_workspace() to authenticated;
grant execute on function public.switch_organization(uuid) to authenticated;
grant execute on function public.pos_checkout(uuid, text, jsonb) to authenticated;
grant execute on function public.pos_cancel_sale(uuid) to authenticated;
grant execute on function public.org_update_member(uuid, text, uuid) to authenticated;
grant execute on function public.org_remove_member(uuid) to authenticated;
grant execute on function public.org_members() to authenticated;
grant execute on function public.admin_list_organizations() to authenticated;
grant execute on function public.admin_update_organization(uuid, text, text, timestamptz, text) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 11. STOCKAGE DES LOGOS (un dossier par entreprise)
-- ─────────────────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public) values ('logos', 'logos', true)
on conflict (id) do nothing;

drop policy if exists logos_read on storage.objects;
drop policy if exists logos_write on storage.objects;
drop policy if exists logos_update on storage.objects;
drop policy if exists logos_delete on storage.objects;
create policy logos_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'logos');
create policy logos_write on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and (storage.foldername(name))[1] = (select public.current_org_id())::text);
create policy logos_update on storage.objects for update to authenticated
  using (bucket_id = 'logos' and (storage.foldername(name))[1] = (select public.current_org_id())::text);
create policy logos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and (storage.foldername(name))[1] = (select public.current_org_id())::text);

-- ─────────────────────────────────────────────────────────────────────────────
-- 12. PAIEMENTS EN LIGNE, RENOUVELLEMENTS ET RELANCES
--   * Le montant est TOUJOURS calculé par la base à partir de la table plans :
--     le navigateur ne choisit jamais le prix.
--   * Un paiement n'active le forfait qu'après confirmation du prestataire
--     (webhook signé + revérification auprès de Wave), via le serveur.
--   * Le super administrateur peut aussi encaisser à la main (espèces, Wave
--     reçu sur son téléphone…) et activer le forfait en un clic.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.payments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  plan             text not null references public.plans(code),
  billing_cycle    text not null check (billing_cycle in ('mensuel','annuel')),
  months           integer not null check (months between 1 and 36),
  amount           integer not null check (amount >= 0),
  currency         text not null default 'XOF',
  provider         text not null check (provider in ('wave','orange_money','manuel','fedapay','saspay')),
  status           text not null default 'en_attente' check (status in ('en_attente','payé','échoué','expiré')),
  provider_ref     text,          -- session du prestataire (Wave : cos-…)
  provider_txn     text,          -- transaction du prestataire (Wave : T_…)
  checkout_url     text,
  note             text,
  created_by       uuid default auth.uid() references auth.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  paid_at          timestamptz,
  period_end       timestamptz
);
create index if not exists payments_org_idx on public.payments(organization_id, created_at desc);
-- FedaPay (Mobile Money de plusieurs pays et cartes) s'ajoute aux moyens de paiement.
do $$ begin
  alter table public.payments drop constraint if exists payments_provider_check;
  alter table public.payments add constraint payments_provider_check
    check (provider in ('wave','orange_money','manuel','fedapay','saspay'));
end $$;
create unique index if not exists payments_provider_ref_idx on public.payments(provider, provider_ref) where provider_ref is not null;

alter table public.payments enable row level security;
drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments for select to authenticated
  using (public.can_admin(organization_id) or public.is_super_admin());
-- Aucune règle d'écriture : seules les fonctions ci-dessous et le serveur écrivent.

create table if not exists public.billing_reminders (
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  kind             text not null,          -- J-7, J-3, J-1, expire
  expires_at       timestamptz not null,
  channel          text not null default 'email',
  sent_at          timestamptz not null default now(),
  primary key (organization_id, kind, expires_at)
);
alter table public.billing_reminders enable row level security;

-- Prix d'un forfait pour une période (null = combinaison non vendue).
create or replace function public.plan_price(p_plan text, p_cycle text)
returns integer language sql stable security definer set search_path = public as $$
  select case p_cycle when 'annuel' then price_yearly when 'mensuel' then price_monthly end
  from plans where code = p_plan and code <> 'gratuit'
$$;

-- Applique une période payée à une entreprise.
--   * même forfait encore actif (essai compris) : la période s'ajoute à la fin de l'actuelle ;
--   * changement de forfait : les jours restants sont convertis au prorata du prix annuel.
create or replace function public.apply_subscription(p_org uuid, p_plan text, p_cycle text, p_months integer)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare
  o organizations%rowtype;
  v_old integer;
  v_new integer;
  v_base timestamptz := now();
  v_end timestamptz;
begin
  select * into o from organizations where id = p_org for update;
  if not found then raise exception 'Entreprise introuvable.'; end if;
  if p_plan not in (select code from plans where code <> 'gratuit') then raise exception 'Forfait invalide.'; end if;

  if o.plan_expires_at is not null and o.plan_expires_at > now() and o.plan <> 'gratuit' then
    if o.plan = p_plan then
      v_base := o.plan_expires_at;
    elsif not o.is_trial then
      select price_yearly into v_old from plans where code = o.plan;
      select price_yearly into v_new from plans where code = p_plan;
      if coalesce(v_old, 0) > 0 and coalesce(v_new, 0) > 0 then
        v_base := now() + (o.plan_expires_at - now()) * (v_old::numeric / v_new);
      end if;
    end if;
  end if;

  v_end := v_base + make_interval(months => p_months);
  update organizations
     set plan = p_plan, billing_cycle = p_cycle, plan_expires_at = v_end, is_trial = false
   where id = p_org;
  return v_end;
end $$;

-- Étape 1 (appelée par le serveur au nom de l'utilisateur) : créer un paiement en attente.
create or replace function public.billing_start_payment(p_plan text, p_cycle text, p_provider text default 'wave')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_org uuid := public.current_org_id();
  v_amount integer;
  v_recent integer;
  v_pay payments%rowtype;
begin
  if auth.uid() is null or v_org is null then raise exception 'Non connecté.'; end if;
  if not public.can_admin(v_org) then
    raise exception 'Seul le propriétaire ou un administrateur peut payer l''abonnement.';
  end if;
  if p_provider not in ('wave','orange_money','fedapay','saspay') then raise exception 'Moyen de paiement invalide.'; end if;
  if p_cycle not in ('mensuel','annuel') then raise exception 'Période invalide.'; end if;

  v_amount := public.plan_price(p_plan, p_cycle);
  if v_amount is null or v_amount <= 0 then
    raise exception 'Ce forfait n''est pas disponible pour cette période.';
  end if;

  select count(*) into v_recent from payments
   where organization_id = v_org and created_at > now() - interval '1 hour';
  if v_recent >= 10 then raise exception 'Trop de tentatives de paiement. Réessayez dans une heure.'; end if;

  -- Les anciennes tentatives non abouties sont closes.
  update payments set status = 'expiré'
   where organization_id = v_org and status = 'en_attente' and created_at < now() - interval '1 hour';

  insert into payments (organization_id, plan, billing_cycle, months, amount, provider, created_by)
  values (v_org, p_plan, p_cycle, case when p_cycle = 'annuel' then 12 else 1 end, v_amount, p_provider, auth.uid())
  returning * into v_pay;

  return jsonb_build_object('id', v_pay.id, 'amount', v_pay.amount, 'currency', v_pay.currency,
                            'plan', v_pay.plan, 'billing_cycle', v_pay.billing_cycle, 'organization_id', v_org);
end $$;

-- Étape 2 (serveur uniquement, après vérification auprès du prestataire) : confirmer et activer.
create or replace function public.billing_confirm_payment(
  p_payment uuid, p_provider_ref text, p_txn text, p_amount integer, p_currency text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_pay payments%rowtype;
  v_end timestamptz;
begin
  select * into v_pay from payments where id = p_payment for update;
  if not found then return jsonb_build_object('status', 'introuvable'); end if;
  if v_pay.status = 'payé' then
    return jsonb_build_object('status', 'payé', 'period_end', v_pay.period_end, 'deja', true);
  end if;
  if v_pay.provider_ref is not null and p_provider_ref is not null and v_pay.provider_ref <> p_provider_ref then
    update payments set status = 'échoué', note = 'Référence prestataire incohérente' where id = p_payment;
    return jsonb_build_object('status', 'échoué');
  end if;
  if p_amount is distinct from v_pay.amount or upper(coalesce(p_currency, '')) <> v_pay.currency then
    update payments set status = 'échoué',
           note = format('Montant reçu incohérent : %s %s au lieu de %s %s', p_amount, p_currency, v_pay.amount, v_pay.currency)
     where id = p_payment;
    return jsonb_build_object('status', 'échoué');
  end if;

  v_end := public.apply_subscription(v_pay.organization_id, v_pay.plan, v_pay.billing_cycle, v_pay.months);
  update payments
     set status = 'payé', paid_at = now(), period_end = v_end,
         provider_ref = coalesce(provider_ref, p_provider_ref), provider_txn = p_txn
   where id = p_payment;
  return jsonb_build_object('status', 'payé', 'period_end', v_end);
end $$;

-- Paiement abandonné, refusé ou expiré (serveur uniquement).
create or replace function public.billing_close_payment(p_payment uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('échoué','expiré') then raise exception 'Statut invalide.'; end if;
  update payments set status = p_status, note = coalesce(p_note, note)
   where id = p_payment and status = 'en_attente';
end $$;

-- Super admin : encaisser à la main et activer le forfait en un clic.
create or replace function public.admin_record_payment(
  p_org uuid, p_plan text, p_cycle text, p_months integer, p_amount integer,
  p_method text default 'manuel', p_note text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_end timestamptz;
begin
  if not public.is_super_admin() then raise exception 'Accès réservé au super administrateur.'; end if;
  if p_months is null or p_months not between 1 and 36 then raise exception 'Durée invalide.'; end if;
  if p_amount is null or p_amount < 0 then raise exception 'Montant invalide.'; end if;
  if p_method not in ('manuel','wave','orange_money') then raise exception 'Moyen de paiement invalide.'; end if;
  if p_cycle not in ('mensuel','annuel') then raise exception 'Période invalide.'; end if;

  v_end := public.apply_subscription(p_org, p_plan, p_cycle, p_months);
  insert into payments (organization_id, plan, billing_cycle, months, amount, provider, status, paid_at, period_end, note, created_by)
  values (p_org, p_plan, p_cycle, p_months, p_amount, p_method, 'payé', now(), v_end, p_note, auth.uid());
  return jsonb_build_object('period_end', v_end);
end $$;

-- Super admin : historique des paiements de toute la plateforme.
create or replace function public.admin_list_payments(p_limit integer default 200)
returns table (
  id uuid, organization_id uuid, organization_name text, plan text, billing_cycle text, months integer,
  amount integer, provider text, status text, note text, created_at timestamptz, paid_at timestamptz
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Accès réservé au super administrateur.'; end if;
  return query
  select pa.id, pa.organization_id, o.name, pa.plan, pa.billing_cycle, pa.months,
         pa.amount, pa.provider, pa.status, pa.note, pa.created_at, pa.paid_at
  from payments pa join organizations o on o.id = pa.organization_id
  order by pa.created_at desc
  limit least(greatest(coalesce(p_limit, 200), 1), 1000);
end $$;

-- Relances (serveur uniquement, appelé chaque jour) : entreprises dont le forfait
-- expire dans 7, 3 ou 1 jour(s), ou vient d'expirer. Chaque relance n'est envoyée qu'une fois.
create or replace function public.billing_due_reminders()
returns table (
  organization_id uuid, name text, owner_email text, owner_name text, phone text,
  plan text, plan_name text, is_trial boolean, plan_expires_at timestamptz, kind text
) language sql stable security definer set search_path = public as $$
  select x.org_id, x.org_name, x.email, x.full_name, x.tel, x.plan_code, x.pl_name, x.trial, x.expires, x.k
  from (
    select o.id as org_id, o.name as org_name, p.email, p.full_name, coalesce(o.phone, p.phone) as tel,
           o.plan as plan_code, pl.name as pl_name, o.is_trial as trial, o.plan_expires_at as expires,
           case when o.plan_expires_at <= now()                     then 'expire'
                when o.plan_expires_at <= now() + interval '1 day'  then 'J-1'
                when o.plan_expires_at <= now() + interval '3 days' then 'J-3'
                when o.plan_expires_at <= now() + interval '7 days' then 'J-7' end as k
    from organizations o
    join plans pl on pl.code = o.plan
    left join profiles p on p.id = o.owner_id
    where o.plan <> 'gratuit' and o.status = 'actif' and o.plan_expires_at is not null
      and o.plan_expires_at between now() - interval '5 days' and now() + interval '7 days'
  ) x
  where x.k is not null
    and not exists (select 1 from billing_reminders r
                    where r.organization_id = x.org_id and r.kind = x.k and r.expires_at = x.expires)
$$;

-- Comptes déjà inscrits : leur téléphone et leur email ont déjà « consommé » l'essai.
insert into public.trial_claims (claim, organization_id)
select 'email:' || public.normalize_email(p.email), o.id
from public.organizations o join public.profiles p on p.id = o.owner_id
where p.email is not null
on conflict (claim) do nothing;
insert into public.trial_claims (claim, organization_id)
select 'phone:' || public.normalize_phone(o.phone), o.id
from public.organizations o
where public.normalize_phone(o.phone) is not null
on conflict (claim) do nothing;

-- Droits : les fonctions « serveur uniquement » ne sont pas appelables depuis le navigateur.
revoke execute on function public.apply_subscription(uuid, text, text, integer) from public, anon, authenticated;
revoke execute on function public.billing_confirm_payment(uuid, text, text, integer, text) from public, anon, authenticated;
revoke execute on function public.billing_close_payment(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.billing_due_reminders() from public, anon, authenticated;
grant execute on function public.billing_confirm_payment(uuid, text, text, integer, text) to service_role;
grant execute on function public.billing_close_payment(uuid, text, text) to service_role;
grant execute on function public.billing_due_reminders() to service_role;
grant select, insert, update, delete on public.payments, public.billing_reminders to service_role;
revoke execute on function public.billing_start_payment(text, text, text) from public, anon;
grant execute on function public.billing_start_payment(text, text, text) to authenticated;
revoke execute on function public.admin_record_payment(uuid, text, text, integer, integer, text, text) from public, anon;
revoke execute on function public.admin_list_payments(integer) from public, anon;
revoke execute on function public.admin_update_organization(uuid, text, text, timestamptz, text) from public, anon;
grant execute on function public.admin_record_payment(uuid, text, text, integer, integer, text, text) to authenticated;
grant execute on function public.admin_list_payments(integer) to authenticated;
grant execute on function public.plan_price(text, text) to anon, authenticated;
revoke execute on function public.admin_list_organizations() from public, anon;
grant execute on function public.admin_list_organizations() to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 13. SUPPORT : les utilisateurs signalent un bug ou posent une question
--   * Chaque demande garde l'email et l'entreprise de l'auteur (remplis par la
--     base, pas par le navigateur) : l'équipe sait à qui répondre.
--   * L'auteur voit ses demandes et la réponse ; le super administrateur voit tout,
--     répond et marque la demande « résolue ».
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.support_tickets (
  id                 uuid primary key default gen_random_uuid(),
  number             bigint generated always as identity,
  organization_id    uuid references public.organizations(id) on delete set null,
  user_id            uuid references auth.users(id) on delete set null,
  email              text not null,
  full_name          text,
  category           text not null default 'bug' check (category in ('bug','question','idee')),
  subject            text not null check (char_length(subject) between 3 and 140),
  message            text not null check (char_length(message) between 5 and 4000),
  page               text,
  status             text not null default 'ouvert' check (status in ('ouvert','en_cours','résolu')),
  admin_reply        text check (admin_reply is null or char_length(admin_reply) <= 4000),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  replied_at         timestamptz,
  resolved_at        timestamptz,
  seen_at            timestamptz,
  admin_notified_at  timestamptz
);
-- Conversation : messages échangés entre le client et l'équipe WiFacture.
alter table public.support_tickets add column if not exists last_client_message_at timestamptz;
create table if not exists public.support_messages (
  id           uuid primary key default gen_random_uuid(),
  ticket_id    uuid not null references public.support_tickets(id) on delete cascade,
  author_id    uuid references auth.users(id) on delete set null,
  from_admin   boolean not null default false,
  body         text not null check (char_length(body) between 1 and 4000),
  attachments  text[] not null default '{}',
  created_at   timestamptz not null default now()
);
create index if not exists support_messages_ticket_idx on public.support_messages(ticket_id, created_at);
-- Captures d'écran jointes (chemins dans le stockage privé « support »).
alter table public.support_tickets add column if not exists attachments text[] not null default '{}';
create index if not exists support_tickets_user_idx on public.support_tickets(user_id, created_at desc);
create index if not exists support_tickets_status_idx on public.support_tickets(status, created_at desc);

alter table public.support_tickets enable row level security;
drop policy if exists support_select on public.support_tickets;
create policy support_select on public.support_tickets for select to authenticated
  using (user_id = auth.uid() or public.is_super_admin());
-- Aucune règle d'écriture : création et réponses passent par les fonctions ci-dessous.

-- Nouvelle demande (l'email, le nom et l'entreprise viennent du compte connecté).
drop function if exists public.support_create_ticket(text, text, text, text);
create or replace function public.support_create_ticket(
  p_category text, p_subject text, p_message text, p_page text default null, p_attachments text[] default '{}'
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_subject text := trim(coalesce(p_subject, ''));
  v_message text := trim(coalesce(p_message, ''));
  v_files text[] := coalesce(p_attachments, '{}');
  v_recent integer;
  v_t support_tickets%rowtype;
begin
  -- Captures : 3 au maximum, et uniquement dans le dossier de l'auteur.
  if cardinality(v_files) > 3 then raise exception 'Trois captures d''écran au maximum.'; end if;
  if exists (select 1 from unnest(v_files) f where f not like auth.uid()::text || '/%' or f like '%..%') then
    raise exception 'Capture d''écran invalide.';
  end if;
  if auth.uid() is null then raise exception 'Non connecté.'; end if;
  if coalesce(p_category, '') not in ('bug','question','idee') then raise exception 'Type de demande invalide.'; end if;
  if char_length(v_subject) < 3 then raise exception 'Le sujet est trop court.'; end if;
  if char_length(v_subject) > 140 then raise exception 'Le sujet est trop long (140 caractères maximum).'; end if;
  if char_length(v_message) < 5 then raise exception 'Décrivez le problème en quelques mots.'; end if;
  if char_length(v_message) > 4000 then raise exception 'Le message est trop long (4000 caractères maximum).'; end if;

  select count(*) into v_recent from support_tickets
   where user_id = auth.uid() and created_at > now() - interval '1 hour';
  if v_recent >= 5 then raise exception 'Vous avez envoyé beaucoup de demandes : réessayez dans une heure.'; end if;

  insert into support_tickets (organization_id, user_id, email, full_name, category, subject, message, page, attachments)
  select public.current_org_id(), u.id, u.email, nullif(p.full_name, ''), p_category, v_subject, v_message,
         left(nullif(trim(coalesce(p_page, '')), ''), 200), v_files
  from auth.users u left join profiles p on p.id = u.id
  where u.id = auth.uid()
  returning * into v_t;

  return to_jsonb(v_t);
end $$;

-- L'utilisateur a lu les réponses (fait disparaître la pastille « nouvelle réponse »).
create or replace function public.support_mark_seen()
returns void language sql security definer set search_path = public as $$
  update support_tickets set seen_at = now()
   where user_id = auth.uid() and replied_at is not null and (seen_at is null or seen_at < replied_at)
$$;

create or replace function public.support_unread_count()
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from support_tickets
   where user_id = auth.uid() and replied_at is not null and (seen_at is null or seen_at < replied_at)
$$;

-- Super admin : toutes les demandes, les plus urgentes d'abord.
drop function if exists public.admin_list_tickets();
create or replace function public.admin_list_tickets()
returns table (
  id uuid, number bigint, organization_id uuid, organization_name text, email text, full_name text,
  category text, subject text, message text, page text, status text, admin_reply text,
  created_at timestamptz, replied_at timestamptz, resolved_at timestamptz, attachments text[],
  messages_count bigint, last_client_message_at timestamptz, phone text
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Accès réservé au super administrateur.'; end if;
  return query
  select t.id, t.number, t.organization_id, o.name, t.email, t.full_name,
         t.category, t.subject, t.message, t.page, t.status, t.admin_reply,
         t.created_at, t.replied_at, t.resolved_at, t.attachments,
         (select count(*) from support_messages sm where sm.ticket_id = t.id),
         t.last_client_message_at,
         coalesce(pr.phone, o.phone)
  from support_tickets t
  left join organizations o on o.id = t.organization_id
  left join profiles pr on pr.id = t.user_id
  order by case t.status when 'ouvert' then 0 when 'en_cours' then 1 else 2 end,
           greatest(t.created_at, coalesce(t.last_client_message_at, t.created_at)) desc
  limit 500;
end $$;

-- Super admin : répondre et changer le statut.
create or replace function public.admin_update_ticket(p_id uuid, p_status text, p_reply text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_reply text := nullif(trim(coalesce(p_reply, '')), '');
  v_t support_tickets%rowtype;
begin
  if not public.is_super_admin() then raise exception 'Accès réservé au super administrateur.'; end if;
  if p_status not in ('ouvert','en_cours','résolu') then raise exception 'Statut invalide.'; end if;
  if char_length(coalesce(v_reply, '')) > 4000 then raise exception 'Réponse trop longue.'; end if;

  update support_tickets set
    status      = p_status,
    admin_reply = coalesce(v_reply, admin_reply),
    replied_at  = case when v_reply is not null and v_reply is distinct from admin_reply then now() else replied_at end,
    resolved_at = case when p_status = 'résolu' then coalesce(resolved_at, now()) else null end,
    updated_at  = now()
  where id = p_id
  returning * into v_t;
  if not found then raise exception 'Demande introuvable.'; end if;
  if v_reply is not null and not exists (
    select 1 from support_messages where ticket_id = p_id and from_admin and body = v_reply) then
    insert into support_messages (ticket_id, author_id, from_admin, body) values (p_id, auth.uid(), true, v_reply);
  end if;
  return to_jsonb(v_t);
end $$;

revoke execute on function public.support_create_ticket(text, text, text, text, text[]) from public, anon;
revoke execute on function public.support_mark_seen() from public, anon;
revoke execute on function public.support_unread_count() from public, anon;
revoke execute on function public.admin_list_tickets() from public, anon;
revoke execute on function public.admin_update_ticket(uuid, text, text) from public, anon;
grant execute on function public.support_create_ticket(text, text, text, text, text[]) to authenticated;
grant execute on function public.support_mark_seen() to authenticated;
grant execute on function public.support_unread_count() to authenticated;
grant execute on function public.admin_list_tickets() to authenticated;
grant execute on function public.admin_update_ticket(uuid, text, text) to authenticated;
revoke insert, update, delete on public.support_tickets from anon, authenticated;
grant select on public.support_tickets to authenticated;
grant select, update on public.support_tickets to service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 14. INVITATIONS PAR LIEN
--     L'invité ouvre /login?invite=<jeton> : il voit le nom de l'entreprise,
--     son rôle et sa boutique, et rejoint cette entreprise (sans en créer une).
-- ─────────────────────────────────────────────────────────────────────────────

-- Ce que voit la personne invitée avant de créer son compte (jeton secret obligatoire).
create or replace function public.invite_info(p_token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'organization', o.name,
    'role', i.role,
    'store', s.name,
    'email', i.email)
  from organization_invites i
  join organizations o on o.id = i.organization_id
  left join stores s on s.id = i.store_id
  where i.token = p_token
$$;

-- Une personne qui a déjà un compte rejoint l'entreprise depuis le lien.
create or replace function public.accept_invite(p_token uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_inv organization_invites%rowtype;
begin
  if auth.uid() is null then raise exception 'Connectez-vous pour accepter l''invitation.'; end if;
  select * into v_inv from organization_invites where token = p_token;
  if not found then raise exception 'Cette invitation n''existe plus : demandez un nouveau lien.'; end if;
  if exists (select 1 from organization_members
              where organization_id = v_inv.organization_id and user_id = auth.uid()) then
    raise exception 'Vous faites déjà partie de cette entreprise.';
  end if;
  insert into organization_members (organization_id, user_id, role, store_id)
  values (v_inv.organization_id, auth.uid(), v_inv.role, v_inv.store_id);
  delete from organization_invites where id = v_inv.id;
  update profiles set current_org_id = v_inv.organization_id where id = auth.uid();
  return v_inv.organization_id;
end $$;

revoke execute on function public.invite_info(uuid) from public;
grant execute on function public.invite_info(uuid) to anon, authenticated;
revoke execute on function public.accept_invite(uuid) from public, anon;
grant execute on function public.accept_invite(uuid) to authenticated;
-- La caisse est réservée aux comptes connectés.
revoke execute on function public.pos_checkout(uuid, text, jsonb) from public, anon;
revoke execute on function public.pos_cancel_sale(uuid) from public, anon;
grant execute on function public.pos_checkout(uuid, text, jsonb) to authenticated;
grant execute on function public.pos_cancel_sale(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 15. PHOTOS DES PRODUITS ET CAPTURES D'ÉCRAN DU SUPPORT
--   * products : photos publiques (affichées à la caisse), rangées par entreprise ;
--     seuls les membres pouvant modifier le stock en ajoutent ou en suppriment.
--   * support  : captures PRIVÉES, visibles par leur auteur et le super administrateur.
-- ─────────────────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public) values ('products', 'products', true)
on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('support', 'support', false)
on conflict (id) do update set public = false;
-- Images uniquement, 3 Mo au maximum (la caisse compresse les photos avant l'envoi).
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit') then
    execute $q$update storage.buckets set file_size_limit = 3145728,
             allowed_mime_types = array['image/jpeg','image/png','image/webp']
             where id in ('products','support')$q$;
  end if;
end $$;

drop policy if exists products_img_read on storage.objects;
drop policy if exists products_img_write on storage.objects;
drop policy if exists products_img_update on storage.objects;
drop policy if exists products_img_delete on storage.objects;
create policy products_img_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'products');
create policy products_img_write on storage.objects for insert to authenticated
  with check (bucket_id = 'products' and (storage.foldername(name))[1] = (select public.current_org_id())::text
              and public.can_write((select public.current_org_id())));
create policy products_img_update on storage.objects for update to authenticated
  using (bucket_id = 'products' and (storage.foldername(name))[1] = (select public.current_org_id())::text
         and public.can_write((select public.current_org_id())));
create policy products_img_delete on storage.objects for delete to authenticated
  using (bucket_id = 'products' and (storage.foldername(name))[1] = (select public.current_org_id())::text
         and public.can_write((select public.current_org_id())));

drop policy if exists support_files_read on storage.objects;
drop policy if exists support_files_write on storage.objects;
create policy support_files_read on storage.objects for select to authenticated
  using (bucket_id = 'support' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_super_admin()));
create policy support_files_write on storage.objects for insert to authenticated
  with check (bucket_id = 'support' and (storage.foldername(name))[1] = auth.uid()::text);

-- ─────────────────────────────────────────────────────────────────────────────
-- 16. CAMPAGNES DU SUPER ADMINISTRATEUR (ex. inviter les comptes gratuits à passer au Premium)
--     Une même entreprise ne reçoit pas la même campagne plus d'une fois par semaine.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.campaign_sends (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  kind             text not null,
  channel          text not null default 'email',
  sent_at          timestamptz not null default now()
);
create index if not exists campaign_sends_org_idx on public.campaign_sends(organization_id, kind, sent_at desc);
alter table public.campaign_sends enable row level security;  -- aucune règle : passe par la fonction ci-dessous

-- Réserve l'envoi (true) si l'entreprise n'a pas reçu cette campagne depuis 7 jours.
create or replace function public.admin_campaign_claim(p_org uuid, p_kind text, p_channel text default 'email')
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Accès réservé au super administrateur.'; end if;
  perform pg_advisory_xact_lock(hashtext(p_org::text || p_kind));
  if exists (select 1 from campaign_sends where organization_id = p_org and kind = p_kind
             and sent_at > now() - interval '7 days') then
    return false;
  end if;
  insert into campaign_sends (organization_id, kind, channel) values (p_org, p_kind, p_channel);
  return true;
end $$;

-- Dernière relance de chaque entreprise (affichée dans l'administration).
create or replace function public.admin_campaign_last()
returns table (organization_id uuid, kind text, sent_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Accès réservé au super administrateur.'; end if;
  return query select distinct on (c.organization_id) c.organization_id, c.kind, c.sent_at
               from campaign_sends c order by c.organization_id, c.sent_at desc;
end $$;

revoke execute on function public.admin_campaign_claim(uuid, text, text) from public, anon;
revoke execute on function public.admin_campaign_last() from public, anon;
grant execute on function public.admin_campaign_claim(uuid, text, text) to authenticated;
grant execute on function public.admin_campaign_last() to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 17. SESSIONS DE CAISSE
--     Le caissier ouvre la caisse (fond de caisse), encaisse, puis valide la
--     fermeture en comptant les espèces : la session est enregistrée, la suivante
--     repart de zéro. Écriture uniquement par les fonctions ci-dessous.
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.cash_sessions enable row level security;
drop policy if exists cash_sessions_select on public.cash_sessions;
create policy cash_sessions_select on public.cash_sessions for select to authenticated
  using (organization_id = (select public.current_org_id()));
revoke insert, update, delete on public.cash_sessions from anon, authenticated;
grant select on public.cash_sessions to authenticated;

-- Totaux d'une session : par moyen de paiement, ventes annulées, articles vendus.
create or replace function public.cash_session_totals(p_session uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'sales_count', count(*) filter (where s.status = 'validée'),
    'total', coalesce(sum(s.total) filter (where s.status = 'validée'), 0),
    'cancelled_count', count(*) filter (where s.status = 'annulée'),
    'cancelled_total', coalesce(sum(s.total) filter (where s.status = 'annulée'), 0),
    'by_method', coalesce((
      select jsonb_object_agg(m.payment_method, jsonb_build_object('count', m.n, 'amount', m.amount))
      from (select payment_method, count(*) n, sum(total) amount from sales
             where session_id = p_session and status = 'validée' group by payment_method) m), '{}'::jsonb),
    'items_count', coalesce((select sum(si.quantity) from sale_items si join sales s2 on s2.id = si.sale_id
                              where s2.session_id = p_session and s2.status = 'validée'), 0))
  from sales s where s.session_id = p_session
$$;
revoke execute on function public.cash_session_totals(uuid) from public, anon, authenticated;

-- Session ouverte d'une boutique, avec ses totaux en direct (null si la caisse est fermée).
create or replace function public.pos_current_session(p_store uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v cash_sessions%rowtype;
begin
  if not exists (select 1 from stores where id = p_store and organization_id = public.current_org_id()) then
    raise exception 'Boutique introuvable.';
  end if;
  select * into v from cash_sessions where store_id = p_store and status = 'ouverte';
  if not found then return null; end if;
  return to_jsonb(v) || jsonb_build_object(
    'totals', public.cash_session_totals(v.id),
    'opened_by_name', (select coalesce(nullif(full_name, ''), email) from profiles where id = v.opened_by));
end $$;

-- Ouvrir la caisse avec un fond de caisse.
create or replace function public.pos_open_session(p_store uuid, p_float integer default 0)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  v cash_sessions%rowtype;
begin
  select organization_id into v_org from stores where id = p_store;
  if v_org is null or v_org is distinct from public.current_org_id() then raise exception 'Boutique introuvable.'; end if;
  if not public.can_write(v_org) then raise exception 'Vous n''avez pas le droit d''ouvrir la caisse.'; end if;
  if coalesce(p_float, 0) < 0 then raise exception 'Le fond de caisse ne peut pas être négatif.'; end if;
  select * into v from cash_sessions where store_id = p_store and status = 'ouverte';
  if found then raise exception 'La caisse de cette boutique est déjà ouverte.'; end if;
  insert into cash_sessions (organization_id, store_id, opened_by, opening_float)
  values (v_org, p_store, auth.uid(), coalesce(p_float, 0))
  returning * into v;
  return to_jsonb(v);
end $$;

-- Valider la fermeture : totaux figés, espèces comptées et écart enregistrés.
create or replace function public.pos_close_session(p_session uuid, p_counted integer default null, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v cash_sessions%rowtype;
  v_totals jsonb;
  v_cash integer;
begin
  select * into v from cash_sessions where id = p_session for update;
  if not found or v.organization_id is distinct from public.current_org_id() then raise exception 'Session introuvable.'; end if;
  if not public.can_write(v.organization_id) then raise exception 'Vous n''avez pas le droit de fermer la caisse.'; end if;
  if v.status = 'fermée' then raise exception 'Cette caisse est déjà fermée.'; end if;
  if p_counted is not null and p_counted < 0 then raise exception 'Montant compté invalide.'; end if;
  if char_length(coalesce(p_note, '')) > 500 then raise exception 'Note trop longue (500 caractères maximum).'; end if;

  v_totals := public.cash_session_totals(v.id);
  v_cash := coalesce((v_totals->'by_method'->'Espèces'->>'amount')::numeric, 0)::integer;
  update cash_sessions set
    status = 'fermée', closed_at = now(), closed_by = auth.uid(),
    counted_cash = p_counted, expected_cash = v.opening_float + v_cash,
    totals = v_totals, note = nullif(trim(coalesce(p_note, '')), '')
  where id = v.id
  returning * into v;
  return to_jsonb(v) || jsonb_build_object(
    'opened_by_name', (select coalesce(nullif(full_name, ''), email) from profiles where id = v.opened_by),
    'closed_by_name', (select coalesce(nullif(full_name, ''), email) from profiles where id = v.closed_by));
end $$;

-- Historique des fermetures d'une boutique.
create or replace function public.pos_session_history(p_store uuid, p_limit integer default 30)
returns setof jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(c) || jsonb_build_object(
           'opened_by_name', (select coalesce(nullif(full_name, ''), email) from profiles where id = c.opened_by),
           'closed_by_name', (select coalesce(nullif(full_name, ''), email) from profiles where id = c.closed_by))
  from cash_sessions c
  where c.store_id = p_store and c.status = 'fermée' and c.organization_id = public.current_org_id()
  order by c.closed_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 200)
$$;

revoke execute on function public.pos_current_session(uuid) from public, anon;
revoke execute on function public.pos_open_session(uuid, integer) from public, anon;
revoke execute on function public.pos_close_session(uuid, integer, text) from public, anon;
revoke execute on function public.pos_session_history(uuid, integer) from public, anon;
grant execute on function public.pos_current_session(uuid) to authenticated;
grant execute on function public.pos_open_session(uuid, integer) to authenticated;
grant execute on function public.pos_close_session(uuid, integer, text) to authenticated;
grant execute on function public.pos_session_history(uuid, integer) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 18. SUPPORT : CONVERSATION ET ANNONCES DE MISES À JOUR
--   * Chaque demande devient une conversation entre le client et l'équipe.
--     Un message du client rouvre la demande (« ouvert ») ; une réponse de
--     l'équipe la passe « en cours » et allume la pastille du client.
--   * Annonces : le super administrateur publie une nouveauté, tous les
--     utilisateurs la voient dans la cloche de notifications.
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.support_messages enable row level security;
drop policy if exists support_messages_select on public.support_messages;
create policy support_messages_select on public.support_messages for select to authenticated
  using (exists (select 1 from public.support_tickets t
                 where t.id = ticket_id and (t.user_id = auth.uid() or public.is_super_admin())));
revoke insert, update, delete on public.support_messages from anon, authenticated;
grant select on public.support_messages to authenticated;

-- Les anciennes réponses (une seule par demande) deviennent le premier message.
insert into public.support_messages (ticket_id, from_admin, body, created_at)
select t.id, true, t.admin_reply, coalesce(t.replied_at, t.updated_at)
from public.support_tickets t
where t.admin_reply is not null
  and not exists (select 1 from public.support_messages m where m.ticket_id = t.id);

create or replace function public.support_send_message(p_ticket uuid, p_body text, p_attachments text[] default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_t support_tickets%rowtype;
  v_body text := trim(coalesce(p_body, ''));
  v_files text[] := coalesce(p_attachments, '{}');
  v_admin boolean;
  v_m support_messages%rowtype;
begin
  if auth.uid() is null then raise exception 'Non connecté.'; end if;
  select * into v_t from support_tickets where id = p_ticket for update;
  if not found or (v_t.user_id is distinct from auth.uid() and not public.is_super_admin()) then
    raise exception 'Demande introuvable.';
  end if;
  if char_length(v_body) < 1 then raise exception 'Écrivez votre message.'; end if;
  if char_length(v_body) > 4000 then raise exception 'Message trop long (4000 caractères maximum).'; end if;
  if cardinality(v_files) > 3 then raise exception 'Trois captures d''écran au maximum.'; end if;
  if exists (select 1 from unnest(v_files) f where f not like auth.uid()::text || '/%' or f like '%..%') then
    raise exception 'Capture d''écran invalide.';
  end if;
  -- L'équipe répond quand le super administrateur écrit sur la demande d'un autre.
  v_admin := public.is_super_admin() and v_t.user_id is distinct from auth.uid();
  if not v_admin and (select count(*) from support_messages
                       where author_id = auth.uid() and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Vous avez envoyé beaucoup de messages : réessayez dans une heure.';
  end if;

  insert into support_messages (ticket_id, author_id, from_admin, body, attachments)
  values (p_ticket, auth.uid(), v_admin, v_body, v_files)
  returning * into v_m;

  if v_admin then
    update support_tickets set admin_reply = v_body, replied_at = now(), updated_at = now(),
           status = case when status = 'ouvert' then 'en_cours' else status end
     where id = p_ticket;
  else
    update support_tickets set last_client_message_at = now(), updated_at = now(),
           status = 'ouvert', resolved_at = null
     where id = p_ticket;
  end if;
  return to_jsonb(v_m);
end $$;

-- Nombre de demandes à traiter (pastille du menu Administration).
create or replace function public.admin_support_pending()
returns integer language sql stable security definer set search_path = public as $$
  select case when public.is_super_admin()
              then (select count(*)::integer from support_tickets where status = 'ouvert')
              else 0 end
$$;

revoke execute on function public.support_send_message(uuid, text, text[]) from public, anon;
revoke execute on function public.admin_support_pending() from public, anon;
grant execute on function public.support_send_message(uuid, text, text[]) to authenticated;
grant execute on function public.admin_support_pending() to authenticated;

-- Annonces (nouveautés, mises à jour, maintenance).
create table if not exists public.announcements (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 3 and 120),
  body        text not null check (char_length(body) between 1 and 2000),
  link        text check (link is null or link ~ '^(https://|/)'),
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  emailed_at  timestamptz
);
create table if not exists public.announcement_reads (
  user_id          uuid not null references auth.users(id) on delete cascade,
  announcement_id  uuid not null references public.announcements(id) on delete cascade,
  read_at          timestamptz not null default now(),
  primary key (user_id, announcement_id)
);
alter table public.announcements enable row level security;
alter table public.announcement_reads enable row level security;
drop policy if exists announcements_read on public.announcements;
create policy announcements_read on public.announcements for select to authenticated using (true);
revoke insert, update, delete on public.announcements, public.announcement_reads from anon, authenticated;
grant select on public.announcements to authenticated;
grant select, update on public.announcements to service_role;

create or replace function public.my_announcements()
returns table (id uuid, title text, body text, link text, created_at timestamptz, is_read boolean)
language sql stable security definer set search_path = public as $$
  select a.id, a.title, a.body, a.link, a.created_at,
         exists (select 1 from announcement_reads r where r.announcement_id = a.id and r.user_id = auth.uid())
  from announcements a
  where auth.uid() is not null
  order by a.created_at desc
  limit 30
$$;

create or replace function public.mark_announcements_read()
returns void language sql security definer set search_path = public as $$
  insert into announcement_reads (user_id, announcement_id)
  select auth.uid(), a.id from announcements a where auth.uid() is not null
  on conflict do nothing
$$;

create or replace function public.admin_publish_announcement(p_title text, p_body text, p_link text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v announcements%rowtype;
begin
  if not public.is_super_admin() then raise exception 'Accès réservé au super administrateur.'; end if;
  if char_length(trim(coalesce(p_title, ''))) < 3 then raise exception 'Le titre est trop court.'; end if;
  if char_length(trim(coalesce(p_body, ''))) < 1 then raise exception 'Écrivez le message de l''annonce.'; end if;
  insert into announcements (title, body, link, created_by)
  values (trim(p_title), trim(p_body), nullif(trim(coalesce(p_link, '')), ''), auth.uid())
  returning * into v;
  -- L'auteur ne reçoit pas sa propre notification.
  insert into announcement_reads (user_id, announcement_id) values (auth.uid(), v.id) on conflict do nothing;
  return to_jsonb(v);
end $$;

create or replace function public.admin_delete_announcement(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Accès réservé au super administrateur.'; end if;
  delete from announcements where id = p_id;
end $$;

revoke execute on function public.my_announcements() from public, anon;
revoke execute on function public.mark_announcements_read() from public, anon;
revoke execute on function public.admin_publish_announcement(text, text, text) from public, anon;
revoke execute on function public.admin_delete_announcement(uuid) from public, anon;
grant execute on function public.my_announcements() to authenticated;
grant execute on function public.mark_announcements_read() to authenticated;
grant execute on function public.admin_publish_announcement(text, text, text) to authenticated;
grant execute on function public.admin_delete_announcement(uuid) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- Décembre 2026 : pays, essai Google/Facebook, trafic du site
-- (aussi dans supabase/maj-2026-12-international-trafic.sql)
-- ─────────────────────────────────────────────────────────────────────────────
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


select 'WiFacture multi-entreprises OK' as resultat;

-- ═════════════════════════════════════════════════════════════════════════════
-- WURE : TVA en option (Paramètres › Entreprise › Facturer la TVA)
--   Par défaut, les factures et devis sont SANS TVA. L'entreprise l'active
--   et choisit son taux (18 % par défaut).
-- À coller une fois dans Supabase › SQL Editor, puis « Run ». Peut être relancé sans risque.
-- Les factures déjà enregistrées gardent leur montant de TVA.
-- ═════════════════════════════════════════════════════════════════════════════

alter table public.company_settings add column if not exists vat_enabled boolean not null default false;
alter table public.company_settings add column if not exists vat_rate numeric not null default 18;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'company_settings_vat_rate_range') then
    alter table public.company_settings add constraint company_settings_vat_rate_range
      check (vat_rate > 0 and vat_rate <= 100);
  end if;
end $$;

notify pgrst, 'reload schema';

-- ═════════════════════════════════════════════════════════════════════════════
-- WURE : prix de gros (facultatif) en plus du prix de détail
--   Stock › produit › « Vendre aussi en gros » ; la caisse et les factures
--   proposent alors le choix Détail / Gros.
-- À coller une fois dans Supabase › SQL Editor, puis « Run ». Peut être relancé sans risque.
-- ═════════════════════════════════════════════════════════════════════════════

alter table public.products add column if not exists wholesale_price numeric;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'products_wholesale_price_positive') then
    alter table public.products add constraint products_wholesale_price_positive
      check (wholesale_price is null or wholesale_price >= 0);
  end if;
end $$;

-- Encaissement : chaque article peut être vendu au prix de gros ("tier": "gros").
create or replace function public.pos_checkout(p_store_id uuid, p_payment_method text, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  v_sale sales%rowtype;
  v_item jsonb;
  v_prod products%rowtype;
  v_qty integer;
  v_total numeric := 0;
  v_price numeric;
  v_name text;
  v_session uuid;
begin
  select organization_id into v_org from stores where id = p_store_id;
  if v_org is null or v_org is distinct from public.current_org_id() then
    raise exception 'Boutique introuvable.';
  end if;
  if not public.can_write(v_org) then
    raise exception 'Vous n''avez pas le droit d''encaisser dans cette entreprise.';
  end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Le panier est vide.';
  end if;

  -- Session de caisse : celle qui est ouverte, sinon une nouvelle (fond de caisse 0).
  select id into v_session from cash_sessions where store_id = p_store_id and status = 'ouverte';
  if v_session is null then
    insert into cash_sessions (organization_id, store_id, opened_by)
    values (v_org, p_store_id, auth.uid())
    on conflict (store_id) where status = 'ouverte' do nothing
    returning id into v_session;
    if v_session is null then
      select id into v_session from cash_sessions where store_id = p_store_id and status = 'ouverte';
    end if;
  end if;

  insert into sales (organization_id, store_id, reference, total, payment_method, cashier_id, session_id)
  values (v_org, p_store_id, 'T' || to_char(clock_timestamp(), 'YYMMDD-HH24MISS-MS'), 0, p_payment_method, auth.uid(), v_session)
  returning * into v_sale;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := greatest((v_item->>'quantity')::integer, 1);
    select * into v_prod from products
     where id = (v_item->>'product_id')::uuid and organization_id = v_org and store_id = p_store_id
     for update;
    if not found then
      raise exception 'Produit introuvable dans cette boutique.';
    end if;
    if v_prod.track_stock then
      if v_prod.stock < v_qty then
        raise exception 'Stock insuffisant pour « % » (reste %).', v_prod.name, v_prod.stock;
      end if;
      update products set stock = stock - v_qty where id = v_prod.id;
    end if;
    -- Prix de gros seulement si le produit en a un : le prix vient toujours de la base.
    if v_item->>'tier' = 'gros' and v_prod.wholesale_price is not null then
      v_price := v_prod.wholesale_price;
      v_name := v_prod.name || ' (gros)';
    else
      v_price := v_prod.price;
      v_name := v_prod.name;
    end if;
    insert into sale_items (organization_id, sale_id, product_id, name, unit_price, quantity, total)
    values (v_org, v_sale.id, v_prod.id, v_name, v_price, v_qty, v_price * v_qty);
    v_total := v_total + v_price * v_qty;
  end loop;

  update sales set total = v_total where id = v_sale.id returning * into v_sale;
  return to_jsonb(v_sale);
end $$;

revoke execute on function public.pos_checkout(uuid, text, jsonb) from public, anon;
grant execute on function public.pos_checkout(uuid, text, jsonb) to authenticated;

notify pgrst, 'reload schema';

-- ═════════════════════════════════════════════════════════════════════════════
-- WURE : les factures font bouger le stock
--   • Une facture enregistrée retire du stock les articles choisis dans la liste
--     des produits (devis et bons de commande ne touchent pas au stock).
--   • Modifier les quantités ajuste le stock (moins d'articles = retour en stock).
--   • Annuler ou supprimer la facture remet les articles en stock.
--   Les factures déjà enregistrées avant cette mise à jour ne sont pas recomptées.
-- À coller une fois dans Supabase › SQL Editor, puis « Run ». Peut être relancé sans risque.
-- ═════════════════════════════════════════════════════════════════════════════

-- 1. Nouveau statut « annulée » pour les factures
alter table public.invoices drop constraint if exists invoices_status_check;
alter table public.invoices add constraint invoices_status_check
  check (status in ('brouillon','envoyée','payée','en retard','annulée'));

-- 2. Articles d'une facture qui sortent du stock : produit → quantité
create or replace function public.invoice_stock_lines(p_type text, p_status text, p_items jsonb)
returns table (product_id uuid, qty integer)
language sql immutable set search_path = public as $$
  select (i->>'productId')::uuid,
         round(sum(case when (i->>'quantity') ~ '^[0-9]+([.,][0-9]+)?$'
                        then replace(i->>'quantity', ',', '.')::numeric else 0 end))::integer
  from jsonb_array_elements(
         case when coalesce(p_type, 'Facture') = 'Facture'
               and coalesce(p_status, '') <> 'annulée'
               and jsonb_typeof(p_items) = 'array'
              then p_items else '[]'::jsonb end) as i
  where coalesce(i->>'productId', '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  group by 1
$$;

-- 3. À chaque création, modification, annulation ou suppression : on applique la différence
create or replace function public.invoices_stock_sync()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  n_type text; n_status text; n_items jsonb := '[]'::jsonb;
  o_type text; o_status text; o_items jsonb := '[]'::jsonb;
  r record;
  v_prod products%rowtype;
begin
  if tg_op <> 'DELETE' then
    v_org := new.organization_id; n_type := new.document_type; n_status := new.status; n_items := new.items;
  end if;
  if tg_op <> 'INSERT' then
    v_org := coalesce(v_org, old.organization_id); o_type := old.document_type; o_status := old.status; o_items := old.items;
  end if;

  for r in
    select coalesce(n.product_id, o.product_id) as pid, coalesce(n.qty, 0) - coalesce(o.qty, 0) as delta
    from public.invoice_stock_lines(n_type, n_status, n_items) n
    full join public.invoice_stock_lines(o_type, o_status, o_items) o on o.product_id = n.product_id
  loop
    continue when r.delta = 0;
    select * into v_prod from products where id = r.pid and organization_id = v_org for update;
    continue when not found or not v_prod.track_stock;
    if r.delta > 0 and v_prod.stock < r.delta then
      raise exception 'Stock insuffisant pour « % » (reste %).', v_prod.name, v_prod.stock;
    end if;
    update products set stock = stock - r.delta where id = r.pid;
  end loop;

  return coalesce(new, old);
end $$;

revoke execute on function public.invoices_stock_sync() from public, anon, authenticated;

drop trigger if exists invoices_stock_sync on public.invoices;
create trigger invoices_stock_sync
  after insert or update of items, status, document_type or delete on public.invoices
  for each row execute function public.invoices_stock_sync();

notify pgrst, 'reload schema';

-- ═════════════════════════════════════════════════════════════════════════════
-- WURE : plusieurs boutiques bien séparées
--   • Factures, devis, bons de commande et achats appartiennent à une boutique
--     (les documents déjà créés vont dans la première boutique de l'entreprise).
--   • Un membre rattaché à une boutique ne voit et ne modifie QUE sa boutique
--     (stock, caisse, ventes, documents). Propriétaire et administrateurs
--     (non rattachés) voient toutes les boutiques.
--   • Transfert de stock entre boutiques (dépôt → boutique), avec historique.
-- À coller une fois dans Supabase › SQL Editor, puis « Run ». Peut être relancé sans risque.
-- ═════════════════════════════════════════════════════════════════════════════

-- 1. Boutique de chaque document
alter table public.invoices  add column if not exists store_id uuid references public.stores(id) on delete set null;
alter table public.quotes    add column if not exists store_id uuid references public.stores(id) on delete set null;
alter table public.orders    add column if not exists store_id uuid references public.stores(id) on delete set null;
alter table public.purchases add column if not exists store_id uuid references public.stores(id) on delete set null;
-- (Prix de gros : utile au transfert, déjà présent si la mise à jour « prix de gros » est passée.)
alter table public.products  add column if not exists wholesale_price numeric;

create index if not exists invoices_store_idx  on public.invoices(store_id);
create index if not exists quotes_store_idx    on public.quotes(store_id);
create index if not exists orders_store_idx    on public.orders(store_id);
create index if not exists purchases_store_idx on public.purchases(store_id);

-- Boutique principale d'une entreprise : la plus ancienne.
create or replace function public.first_store_id(p_org uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select id from stores where organization_id = p_org order by created_at, id limit 1
$$;

-- Documents existants : dans la boutique principale.
update public.invoices  t set store_id = public.first_store_id(t.organization_id) where t.store_id is null;
update public.quotes    t set store_id = public.first_store_id(t.organization_id) where t.store_id is null;
update public.orders    t set store_id = public.first_store_id(t.organization_id) where t.store_id is null;
update public.purchases t set store_id = public.first_store_id(t.organization_id) where t.store_id is null;

-- 2. Qui voit quelle boutique
--    Boutique du membre connecté dans l'entreprise active (null = toutes les boutiques).
create or replace function public.member_store_id()
returns uuid language sql stable security definer set search_path = public as $$
  select store_id from organization_members
  where organization_id = public.current_org_id() and user_id = auth.uid()
$$;

create or replace function public.store_visible(p_store uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select p_store is null
      or exists (
           select 1 from organization_members m
           where m.organization_id = public.current_org_id() and m.user_id = auth.uid()
             and (m.store_id is null or m.store_id = p_store)
         )
$$;

-- Règle ajoutée aux règles de l'entreprise (« restrictive » : les deux doivent être vraies).
do $$
declare t text;
begin
  foreach t in array array['products','sales','cash_sessions','invoices','quotes','orders','purchases'] loop
    execute format('drop policy if exists store_scope on public.%I', t);
    execute format('create policy store_scope on public.%I as restrictive for all to authenticated
                      using ((select public.store_visible(store_id)))
                      with check ((select public.store_visible(store_id)))', t);
  end loop;
end $$;
drop policy if exists store_scope on public.sale_items;
create policy store_scope on public.sale_items as restrictive for all to authenticated
  using (exists (select 1 from public.sales s where s.id = sale_items.sale_id));

-- 3. À la création : boutique par défaut et contrôle (aussi pour la caisse, qui passe par des fonctions)
create or replace function public.store_scope_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.store_id is null and tg_table_name in ('invoices','quotes','orders','purchases') then
    new.store_id := coalesce(public.member_store_id(), public.first_store_id(new.organization_id));
  end if;
  if new.store_id is not null then
    if not exists (select 1 from stores where id = new.store_id and organization_id = new.organization_id) then
      raise exception 'Boutique invalide pour cette entreprise.';
    end if;
    if auth.uid() is not null and not public.store_visible(new.store_id) then
      raise exception 'Vous êtes rattaché à une autre boutique : action impossible ici.';
    end if;
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['invoices','quotes','orders','purchases','sales','cash_sessions'] loop
    execute format('drop trigger if exists store_scope_guard on public.%I', t);
    execute format('create trigger store_scope_guard before insert or update of store_id on public.%I
                      for each row execute function public.store_scope_guard()', t);
  end loop;
end $$;

-- 4. Transferts de stock entre boutiques
create table if not exists public.stock_transfers (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  from_store_id   uuid references public.stores(id) on delete set null,
  to_store_id     uuid references public.stores(id) on delete set null,
  product_name    text not null,
  quantity        integer not null check (quantity > 0),
  created_by      uuid default auth.uid() references auth.users(id) on delete set null,
  created_at      timestamptz not null default now()
);
create index if not exists stock_transfers_org_idx on public.stock_transfers(organization_id, created_at desc);
alter table public.stock_transfers enable row level security;
drop policy if exists stock_transfers_select on public.stock_transfers;
create policy stock_transfers_select on public.stock_transfers for select to authenticated
  using (organization_id = (select public.current_org_id())
         and ((select public.store_visible(from_store_id)) or (select public.store_visible(to_store_id))));

-- Retire p_qty du produit dans sa boutique et l'ajoute au même produit (même code, sinon même nom)
-- dans la boutique d'arrivée, créé au besoin avec les mêmes prix et photos.
create or replace function public.transfer_stock(p_product uuid, p_to_store uuid, p_qty integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_org uuid := public.current_org_id();
  v_src products%rowtype;
  v_dst products%rowtype;
begin
  if p_qty is null or p_qty < 1 then raise exception 'Indiquez une quantité d''au moins 1.'; end if;
  if not public.can_write(v_org) then raise exception 'Action non autorisée.'; end if;

  select * into v_src from products where id = p_product and organization_id = v_org for update;
  if not found then raise exception 'Produit introuvable.'; end if;
  if not public.store_visible(v_src.store_id) then
    raise exception 'Vous êtes rattaché à une autre boutique : transfert impossible.';
  end if;
  if not exists (select 1 from stores where id = p_to_store and organization_id = v_org) then
    raise exception 'Boutique d''arrivée introuvable.';
  end if;
  if p_to_store = v_src.store_id then raise exception 'Choisissez une autre boutique que celle de départ.'; end if;
  if not v_src.track_stock then raise exception '« % » n''a pas de suivi de stock : rien à transférer.', v_src.name; end if;
  if v_src.stock < p_qty then
    raise exception 'Stock insuffisant pour « % » (reste %).', v_src.name, v_src.stock;
  end if;

  select * into v_dst from products
   where organization_id = v_org and store_id = p_to_store
     and ((coalesce(v_src.sku, '') <> '' and sku = v_src.sku)
          or (coalesce(v_src.sku, '') = '' and lower(trim(name)) = lower(trim(v_src.name))))
   order by is_active desc, created_at
   limit 1
   for update;

  update products set stock = stock - p_qty where id = v_src.id;
  if v_dst.id is not null then
    update products set stock = stock + p_qty, is_active = true, track_stock = true where id = v_dst.id;
  else
    insert into products (organization_id, store_id, name, sku, category, price, wholesale_price, cost_price,
                          stock, min_stock, track_stock, is_active, images)
    values (v_org, p_to_store, v_src.name, v_src.sku, v_src.category, v_src.price, v_src.wholesale_price,
            v_src.cost_price, p_qty, v_src.min_stock, true, true, v_src.images)
    returning * into v_dst;
  end if;

  insert into stock_transfers (organization_id, from_store_id, to_store_id, product_name, quantity)
  values (v_org, v_src.store_id, p_to_store, v_src.name, p_qty);

  return jsonb_build_object('from_stock', v_src.stock - p_qty, 'to_product', v_dst.id);
end $$;

revoke execute on function public.transfer_stock(uuid, uuid, integer) from public, anon;
grant execute on function public.transfer_stock(uuid, uuid, integer) to authenticated;

-- 5. Équipe : modifier le rôle ou la boutique d'une invitation en attente
drop policy if exists invites_update on public.organization_invites;
create policy invites_update on public.organization_invites for update to authenticated
  using (public.can_admin(organization_id))
  with check (public.can_admin(organization_id) and organization_id = (select public.current_org_id()));

notify pgrst, 'reload schema';
