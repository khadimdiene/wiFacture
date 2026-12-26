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
