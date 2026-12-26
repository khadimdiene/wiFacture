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
