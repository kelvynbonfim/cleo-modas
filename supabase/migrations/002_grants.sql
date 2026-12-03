-- Projetos novos do Supabase não concedem acesso automático às tabelas de public.
-- O acesso de fato continua controlado pelas policies de RLS da 001.

grant usage on schema public to anon, authenticated, service_role;

grant select on public.products, public.product_variants to anon;

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public
  grant usage, select on sequences to authenticated, service_role;
