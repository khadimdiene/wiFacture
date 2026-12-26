-- ─────────────────────────────────────────────────────────────────────────────
-- WURE · Notifications instantanées (décembre 2026)
-- À exécuter une fois dans Supabase (SQL Editor). Peut être relancé sans risque.
--
-- Chaque action importante (vente, facture, clôture de caisse, stock bas,
-- transfert) est notée dans activity_alerts par la base elle-même. Le propriétaire
-- et les administrateurs la voient dans la cloche, et la reçoivent sur leur
-- téléphone (notification push) même quand l'application est fermée.
-- Une alerte qui échoue ne bloque jamais la vente ou la facture.
-- ─────────────────────────────────────────────────────────────────────────────

-- Envoi des notifications : la base prévient le serveur WURE dès qu'une alerte arrive.
create extension if not exists pg_net;

-- 1. Alertes
create table if not exists public.activity_alerts (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  store_id        uuid references public.stores(id) on delete set null,
  kind            text not null,
  data            jsonb not null default '{}'::jsonb,
  actor_id        uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  pushed_at       timestamptz
);
create index if not exists activity_alerts_org_idx on public.activity_alerts(organization_id, created_at desc);
create index if not exists activity_alerts_pending_idx on public.activity_alerts(created_at) where pushed_at is null;

alter table public.activity_alerts enable row level security;
drop policy if exists activity_alerts_select on public.activity_alerts;
-- Lues par le propriétaire et les administrateurs (ceux rattachés à une boutique : la leur seulement).
create policy activity_alerts_select on public.activity_alerts for select to authenticated
  using (
    exists (
      select 1 from public.organization_members m
      where m.organization_id = activity_alerts.organization_id
        and m.user_id = (select auth.uid())
        and m.role in ('owner','admin')
        and (m.store_id is null or activity_alerts.store_id is null or m.store_id = activity_alerts.store_id)
    )
  );

-- 2. Téléphones abonnés aux notifications (un par appareil)
create table if not exists public.push_subscriptions (
  endpoint     text primary key,
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  p256dh       text not null,
  auth         text not null,
  kinds        text[] not null default array['sale','sale_cancel','invoice_new','invoice_paid','invoice_cancel','invoice_delete','cash_close','stock_low','stock_out','transfer'],
  lang         text not null default 'fr',
  user_agent   text,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);
-- Ventes : prévenir seulement à partir de ce montant (0 = toutes).
alter table public.push_subscriptions add column if not exists min_amount numeric not null default 0;
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists push_subscriptions_own on public.push_subscriptions;
create policy push_subscriptions_own on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Enregistre ce téléphone pour l'utilisateur connecté (reprend l'appareil s'il servait à un autre compte).
create or replace function public.save_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_kinds text[] default null, p_lang text default 'fr', p_ua text default null,
  p_min numeric default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Session expirée : reconnectez-vous.'; end if;
  if coalesce(p_endpoint, '') !~ '^https://' then raise exception 'Abonnement invalide.'; end if;
  delete from push_subscriptions where endpoint = p_endpoint and user_id <> auth.uid();
  insert into push_subscriptions (endpoint, user_id, p256dh, auth, kinds, lang, user_agent, min_amount)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth,
          coalesce(p_kinds, array['sale','sale_cancel','invoice_new','invoice_paid','invoice_cancel','invoice_delete','cash_close','stock_low','stock_out','transfer']),
          left(coalesce(p_lang, 'fr'), 5), left(p_ua, 300), greatest(coalesce(p_min, 0), 0))
  on conflict (endpoint) do update
    set p256dh = excluded.p256dh, auth = excluded.auth,
        kinds = coalesce(p_kinds, push_subscriptions.kinds),
        min_amount = coalesce(greatest(p_min, 0), push_subscriptions.min_amount),
        lang = excluded.lang, user_agent = excluded.user_agent;
end $$;
revoke execute on function public.save_push_subscription(text, text, text, text[], text, text, numeric) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text[], text, text, numeric) to authenticated;

-- 3. Note une alerte (jamais bloquant)
create or replace function public.log_alert(p_org uuid, p_store uuid, p_kind text, p_data jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_name  text;
  v_store text;
begin
  if p_org is null then return; end if;
  select nullif(trim(full_name), '') into v_name from profiles where id = auth.uid();
  select name into v_store from stores where id = p_store;
  insert into activity_alerts (organization_id, store_id, kind, data, actor_id)
  values (p_org, p_store, p_kind,
          coalesce(p_data, '{}'::jsonb) || jsonb_build_object('actor', coalesce(v_name, ''), 'store', coalesce(v_store, '')),
          auth.uid());
exception when others then
  raise warning 'Alerte non enregistrée : %', sqlerrm;
end $$;
revoke execute on function public.log_alert(uuid, uuid, text, jsonb) from public, anon, authenticated;

-- 4. Déclencheurs
-- Vente : lue à la fin de l'enregistrement (le total est calculé après l'ajout des articles).
create or replace function public.alert_sale_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare v sales%rowtype;
begin
  select * into v from sales where id = new.id;
  if not found or v.status <> 'validée' then return null; end if;
  perform log_alert(v.organization_id, v.store_id, 'sale', jsonb_build_object(
    'ref', v.reference, 'amount', v.total, 'method', v.payment_method,
    'items', (select coalesce(sum(quantity), 0) from sale_items where sale_id = v.id)));
  return null;
end $$;
drop trigger if exists alert_sale_insert on public.sales;
create constraint trigger alert_sale_insert after insert on public.sales
  deferrable initially deferred for each row execute function public.alert_sale_insert();

create or replace function public.alert_sale_cancel()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'validée' and new.status = 'annulée' then
    perform log_alert(new.organization_id, new.store_id, 'sale_cancel',
      jsonb_build_object('ref', new.reference, 'amount', new.total, 'method', new.payment_method));
  end if;
  return null;
end $$;
drop trigger if exists alert_sale_cancel on public.sales;
create trigger alert_sale_cancel after update of status on public.sales
  for each row execute function public.alert_sale_cancel();

-- Factures (pas les devis ni les bons de commande)
create or replace function public.alert_invoice()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r      jsonb := to_jsonb(coalesce(new, old));
  v_kind text;
begin
  if coalesce(r->>'document_type', 'Facture') <> 'Facture' then return null; end if;
  if tg_op = 'INSERT' then
    if r->>'status' <> 'brouillon' then v_kind := 'invoice_new'; end if;
  elsif tg_op = 'UPDATE' then
    if new.status is distinct from old.status then
      v_kind := case
        when new.status = 'payée' then 'invoice_paid'
        when new.status = 'annulée' then 'invoice_cancel'
        when old.status = 'brouillon' and new.status in ('envoyée', 'en retard') then 'invoice_new'
      end;
    end if;
  elsif tg_op = 'DELETE' then
    if old.status <> 'brouillon' then v_kind := 'invoice_delete'; end if;
  end if;
  if v_kind is null then return null; end if;
  perform log_alert((r->>'organization_id')::uuid, nullif(r->>'store_id', '')::uuid, v_kind,
    jsonb_build_object('ref', r->>'reference', 'amount', (r->>'amount')::numeric, 'customer', r->>'customer'));
  return null;
end $$;
drop trigger if exists alert_invoice on public.invoices;
create trigger alert_invoice after insert or update of status or delete on public.invoices
  for each row execute function public.alert_invoice();

-- Clôture de caisse (avec l'écart entre l'argent compté et l'attendu)
create or replace function public.alert_cash_close()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'ouverte' and new.status = 'fermée' then
    perform log_alert(new.organization_id, new.store_id, 'cash_close', jsonb_build_object(
      'expected', new.expected_cash, 'counted', new.counted_cash,
      'diff', coalesce(new.counted_cash, 0) - coalesce(new.expected_cash, 0),
      'sales', (select coalesce(sum(total), 0) from sales where session_id = new.id and status = 'validée'),
      'count', (select count(*) from sales where session_id = new.id and status = 'validée')));
  end if;
  return null;
end $$;
drop trigger if exists alert_cash_close on public.cash_sessions;
create trigger alert_cash_close after update of status on public.cash_sessions
  for each row execute function public.alert_cash_close();

-- Stock bas / rupture (au moment où le seuil est franchi, pas à chaque vente)
create or replace function public.alert_stock()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not new.track_stock or new.stock >= old.stock then return null; end if;
  if new.stock <= 0 and old.stock > 0 then
    perform log_alert(new.organization_id, new.store_id, 'stock_out', jsonb_build_object('product', new.name, 'stock', new.stock));
  elsif new.stock <= new.min_stock and old.stock > new.min_stock then
    perform log_alert(new.organization_id, new.store_id, 'stock_low', jsonb_build_object('product', new.name, 'stock', new.stock, 'min', new.min_stock));
  end if;
  return null;
end $$;
drop trigger if exists alert_stock on public.products;
create trigger alert_stock after update of stock on public.products
  for each row execute function public.alert_stock();

-- Transferts entre boutiques (si la mise à jour multi-boutique est installée)
create or replace function public.alert_transfer()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform log_alert(new.organization_id, new.to_store_id, 'transfer', jsonb_build_object(
    'product', new.product_name, 'qty', new.quantity,
    'from', (select name from stores where id = new.from_store_id),
    'to', (select name from stores where id = new.to_store_id)));
  return null;
end $$;
do $$
begin
  if to_regclass('public.stock_transfers') is not null then
    execute 'drop trigger if exists alert_transfer on public.stock_transfers';
    execute 'create trigger alert_transfer after insert on public.stock_transfers for each row execute function public.alert_transfer()';
  end if;
end $$;

-- 5. Prévenir le serveur d'envoi (une fois par lot d'alertes)
create or replace function public.alert_kick()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  begin
    perform net.http_post(
      url := 'https://www.wure.app/api/alerts/dispatch',
      body := '{}'::jsonb,
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 5000);
  exception when others then
    raise warning 'Envoi des notifications non déclenché : %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists alert_kick on public.activity_alerts;
create trigger alert_kick after insert on public.activity_alerts
  for each statement execute function public.alert_kick();

-- 6. Côté serveur d'envoi uniquement (clé de service)
create or replace function public.claim_pending_alerts(p_limit integer default 100)
returns setof public.activity_alerts language sql security definer set search_path = public as $$
  update activity_alerts a set pushed_at = now()
  where a.id in (
    select id from activity_alerts
    where pushed_at is null and created_at > now() - interval '1 day'
    order by created_at limit p_limit
    for update skip locked)
  returning a.*;
$$;
revoke execute on function public.claim_pending_alerts(integer) from public, anon, authenticated;
grant execute on function public.claim_pending_alerts(integer) to service_role;

drop function if exists public.alert_recipients(uuid[]);
create or replace function public.alert_recipients(p_orgs uuid[])
returns table (organization_id uuid, user_id uuid, member_store uuid, endpoint text, p256dh text, auth text, kinds text[], lang text, min_amount numeric)
language sql stable security definer set search_path = public as $$
  select m.organization_id, m.user_id, m.store_id, s.endpoint, s.p256dh, s.auth, s.kinds, s.lang, s.min_amount
  from organization_members m
  join push_subscriptions s on s.user_id = m.user_id
  where m.organization_id = any(p_orgs) and m.role in ('owner','admin');
$$;
revoke execute on function public.alert_recipients(uuid[]) from public, anon, authenticated;
grant execute on function public.alert_recipients(uuid[]) to service_role;
