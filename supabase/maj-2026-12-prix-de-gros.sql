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
