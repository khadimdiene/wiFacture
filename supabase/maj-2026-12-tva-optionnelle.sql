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
