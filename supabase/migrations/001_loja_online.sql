-- Migracao 001: loja online Cleo Modas
-- Idempotente: pode ser executada mais de uma vez. Contem o schema base + contrato da loja online.
-- Execute no SQL Editor do Supabase (ou via supabase db push).

-- ============================================================
-- 1. Schema base (igual a supabase/schema.sql)
-- ============================================================
create extension if not exists "pgcrypto";

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  brand text not null default 'Cléo Modas',
  category text not null check (category in ('Feminino', 'Masculino', 'Plus Size', 'Infantil & Bebê', 'Acessórios')),
  description text not null default '',
  price_cents integer not null check (price_cents >= 0),
  installments integer not null default 4 check (installments >= 1),
  image_url text not null,
  featured boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  sku text unique not null,
  color_name text not null,
  color_hex text not null default '#8C5A3C',
  size text not null,
  stock_qty integer not null default 0 check (stock_qty >= 0),
  min_stock_qty integer not null default 3 check (min_stock_qty >= 0),
  active boolean not null default true
);

create index if not exists idx_variants_product_id on public.product_variants(product_id);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text unique not null,
  channel text not null check (channel in ('online', 'balcao')),
  status text not null check (status in (
    'aguardando_pagamento',
    'pago',
    'separacao',
    'pronto_retirada',
    'enviado',
    'entregue',
    'cancelado'
  )),
  customer_name text not null,
  customer_phone text not null default '',
  customer_email text not null default '',
  customer_cpf text not null default '',
  delivery_type text not null check (delivery_type in ('retirada', 'entrega')),
  shipping_address text not null default '',
  shipping_cents integer not null default 0 check (shipping_cents >= 0),
  subtotal_cents integer not null default 0 check (subtotal_cents >= 0),
  discount_cents integer not null default 0 check (discount_cents >= 0),
  total_cents integer not null default 0 check (total_cents >= 0),
  payment_method text not null default 'mercadopago',
  mp_preference_id text default '',
  mp_payment_id text default '',
  notes text default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_orders_created_at on public.orders(created_at desc);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id),
  variant_id uuid not null references public.product_variants(id),
  product_name text not null,
  sku text not null,
  color_name text not null,
  size text not null,
  qty integer not null check (qty > 0),
  unit_price_cents integer not null check (unit_price_cents >= 0)
);

create index if not exists idx_order_items_order_id on public.order_items(order_id);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants(id) on delete cascade,
  product_name text not null,
  sku text not null,
  delta integer not null,
  reason text not null check (reason in (
    'venda_online',
    'venda_balcao',
    'reposicao',
    'ajuste_manual',
    'estorno_cancelamento'
  )),
  reference_id text default '',
  notes text default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_stock_movements_created_at on public.stock_movements(created_at desc);

-- RPC atomica para baixar estoque sem permitir saldo negativo
create or replace function public.decrement_variant_stock(p_variant_id uuid, p_qty integer)
returns public.product_variants
language plpgsql
as $$
declare
  updated_row public.product_variants;
begin
  if p_qty <= 0 then
    raise exception 'Quantidade deve ser positiva';
  end if;

  update public.product_variants
  set stock_qty = stock_qty - p_qty
  where id = p_variant_id
    and active = true
    and stock_qty >= p_qty
  returning * into updated_row;

  if not found then
    raise exception 'Estoque insuficiente ou variante indisponivel (%).', p_variant_id;
  end if;

  return updated_row;
end;
$$;

-- RPC atomica para repor ou estornar estoque
create or replace function public.increment_variant_stock(p_variant_id uuid, p_qty integer)
returns public.product_variants
language plpgsql
as $$
declare
  updated_row public.product_variants;
begin
  if p_qty <= 0 then
    raise exception 'Quantidade deve ser positiva';
  end if;

  update public.product_variants
  set stock_qty = stock_qty + p_qty
  where id = p_variant_id
  returning * into updated_row;

  if not found then
    raise exception 'Variante nao encontrada (%).', p_variant_id;
  end if;

  return updated_row;
end;
$$;

-- As RPCs de estoque base nao sao para o publico: so as RPCs security definer e a service role as usam.
revoke execute on function public.decrement_variant_stock(uuid, integer) from public, anon, authenticated;
revoke execute on function public.increment_variant_stock(uuid, integer) from public, anon, authenticated;
grant execute on function public.decrement_variant_stock(uuid, integer) to service_role;
grant execute on function public.increment_variant_stock(uuid, integer) to service_role;

-- ============================================================
-- 2. Colunas novas
-- ============================================================
alter table public.products add column if not exists weight_g integer not null default 300 check (weight_g > 0);
alter table public.products add column if not exists images text[] not null default '{}';

alter table public.orders add column if not exists reserved_until timestamptz;
alter table public.orders add column if not exists payment_choice text check (payment_choice in ('pix', 'cartao'));
alter table public.orders add column if not exists public_token uuid not null default gen_random_uuid();
alter table public.orders add column if not exists shipping_service text;
alter table public.orders add column if not exists shipping_service_id integer;
alter table public.orders add column if not exists tracking_code text default '';
alter table public.orders add column if not exists shipping_cep text;
alter table public.orders add column if not exists shipping_address_json jsonb;
alter table public.orders add column if not exists mp_checkout_url text default '';

-- Limite simples por IP no checkout. So a service role escreve (RLS ligada, sem policies).
create table if not exists public.checkout_attempts (
  id bigint generated always as identity primary key,
  ip text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_checkout_attempts_ip_created on public.checkout_attempts(ip, created_at);
alter table public.checkout_attempts enable row level security;

create unique index if not exists idx_orders_public_token on public.orders(public_token);
create index if not exists idx_orders_status_reserved on public.orders(status, reserved_until);

-- Status novos
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check check (status in (
  'aguardando_pagamento',
  'pago',
  'separacao',
  'pronto_retirada',
  'enviado',
  'entregue',
  'cancelado',
  'expirado',
  'pago_sem_estoque'
));

-- ============================================================
-- 3. Admins, push e funcao is_admin()
-- ============================================================
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  endpoint text unique not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

revoke execute on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- ============================================================
-- 4. Numero do pedido gerado no banco
-- ============================================================
create sequence if not exists public.order_number_seq start 1000;

-- ============================================================
-- 5. RLS
-- ============================================================
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.stock_movements enable row level security;
alter table public.admins enable row level security;
alter table public.push_subscriptions enable row level security;

-- anon / publico: so le produtos e variantes ativos
drop policy if exists products_public_read on public.products;
create policy products_public_read on public.products
  for select to anon, authenticated using (active = true);

drop policy if exists variants_public_read on public.product_variants;
create policy variants_public_read on public.product_variants
  for select to anon, authenticated
  using (active = true and exists (select 1 from public.products p where p.id = product_id and p.active = true));

-- admin: tudo
drop policy if exists products_admin_all on public.products;
create policy products_admin_all on public.products
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists variants_admin_all on public.product_variants;
create policy variants_admin_all on public.product_variants
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists orders_admin_all on public.orders;
create policy orders_admin_all on public.orders
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists order_items_admin_all on public.order_items;
create policy order_items_admin_all on public.order_items
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists stock_movements_admin_all on public.stock_movements;
create policy stock_movements_admin_all on public.stock_movements
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists admins_admin_all on public.admins;
create policy admins_admin_all on public.admins
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists push_admin_all on public.push_subscriptions;
create policy push_admin_all on public.push_subscriptions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Pedidos sao criados so pela Edge Function (service role, que ignora RLS).

-- ============================================================
-- 6. Storage: bucket 'produtos'
-- ============================================================
insert into storage.buckets (id, name, public)
values ('produtos', 'produtos', true)
on conflict (id) do nothing;

drop policy if exists produtos_public_read on storage.objects;
create policy produtos_public_read on storage.objects
  for select using (bucket_id = 'produtos');

drop policy if exists produtos_admin_insert on storage.objects;
create policy produtos_admin_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'produtos' and public.is_admin());

drop policy if exists produtos_admin_update on storage.objects;
create policy produtos_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'produtos' and public.is_admin())
  with check (bucket_id = 'produtos' and public.is_admin());

drop policy if exists produtos_admin_delete on storage.objects;
create policy produtos_admin_delete on storage.objects
  for delete to authenticated using (bucket_id = 'produtos' and public.is_admin());

-- ============================================================
-- 7. RPCs
-- ============================================================

-- Cria o pedido reservando estoque. Precos e desconto calculados aqui, nunca vindos do cliente.
create or replace function public.create_order_reserving(p_order jsonb, p_items jsonb)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  v record;
  ord public.orders;
  v_subtotal integer := 0;
  v_discount integer := 0;
  v_shipping integer;
  v_delivery text := p_order->>'delivery_type';
  v_payment text := p_order->>'payment_choice';
  v_email text := lower(trim(coalesce(p_order->>'customer_email', '')));
  v_cpf text := regexp_replace(coalesce(p_order->>'customer_cpf', ''), '[^0-9]', '', 'g');
  v_open integer;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Carrinho vazio';
  end if;
  if coalesce(trim(p_order->>'customer_name'), '') = '' then
    raise exception 'Nome do cliente obrigatorio';
  end if;
  if v_delivery is null or v_delivery not in ('retirada', 'entrega') then
    raise exception 'Tipo de entrega invalido';
  end if;
  if v_payment is null or v_payment not in ('pix', 'cartao') then
    raise exception 'Forma de pagamento invalida';
  end if;

  -- Anti-abuso: no maximo 2 pedidos aguardando pagamento (reserva valida) por CPF ou e-mail
  if v_email <> '' or v_cpf <> '' then
    select count(*) into v_open
      from public.orders
     where status = 'aguardando_pagamento' and reserved_until > now()
       and ((v_email <> '' and lower(customer_email) = v_email)
         or (v_cpf <> '' and regexp_replace(customer_cpf, '[^0-9]', '', 'g') = v_cpf));
    if v_open >= 2 then
      raise exception 'Você já tem um pedido aguardando pagamento. Conclua ou aguarde 30 minutos.';
    end if;
  end if;

  v_shipping := case when v_delivery = 'retirada' then 0
                     else greatest(coalesce(nullif(p_order->>'shipping_cents', '')::integer, 0), 0) end;

  -- Passo 1: valida e trava as variantes (ordem por id evita deadlock), soma o subtotal
  for r in
    select (e->>'variant_id')::uuid as variant_id, sum((e->>'qty')::integer)::integer as qty
    from jsonb_array_elements(p_items) e
    group by 1
    order by 1
  loop
    if r.qty is null or r.qty <= 0 then
      raise exception 'Quantidade invalida';
    end if;

    select pv.id, pv.size, pv.color_name, pv.stock_qty, pv.active as v_active,
           p.name, p.price_cents, p.active as p_active
      into v
      from public.product_variants pv
      join public.products p on p.id = pv.product_id
     where pv.id = r.variant_id
       for update of pv;

    if not found or not v.v_active or not v.p_active then
      raise exception 'Peca indisponivel (%).', r.variant_id;
    end if;
    if v.stock_qty < r.qty then
      raise exception 'Estoque insuficiente: % (tam. %, %). Disponivel: %, pedido: %.',
        v.name, v.size, v.color_name, v.stock_qty, r.qty;
    end if;

    v_subtotal := v_subtotal + v.price_cents * r.qty;
  end loop;

  if v_payment = 'pix' then
    v_discount := round(v_subtotal * 0.05)::integer;
  end if;

  insert into public.orders (
    order_number, channel, status, customer_name, customer_phone, customer_email, customer_cpf,
    delivery_type, shipping_address, shipping_address_json, shipping_cep, shipping_service,
    shipping_service_id, shipping_cents, subtotal_cents, discount_cents, total_cents,
    payment_choice, reserved_until
  ) values (
    'CM' || lpad(nextval('public.order_number_seq')::text, 6, '0'),
    'online', 'aguardando_pagamento',
    trim(p_order->>'customer_name'),
    coalesce(p_order->>'customer_phone', ''),
    coalesce(p_order->>'customer_email', ''),
    coalesce(p_order->>'customer_cpf', ''),
    v_delivery,
    coalesce(p_order->>'shipping_address', ''),
    case when jsonb_typeof(p_order->'shipping_address_json') = 'object' then p_order->'shipping_address_json' end,
    nullif(p_order->>'shipping_cep', ''),
    nullif(p_order->>'shipping_service', ''),
    nullif(p_order->>'shipping_service_id', '')::integer,
    v_shipping, v_subtotal, v_discount, v_subtotal - v_discount + v_shipping,
    v_payment, now() + interval '30 minutes'
  ) returning * into ord;

  -- Passo 2: baixa o estoque, grava itens e movimentos
  for r in
    select (e->>'variant_id')::uuid as variant_id, sum((e->>'qty')::integer)::integer as qty
    from jsonb_array_elements(p_items) e
    group by 1
    order by 1
  loop
    perform public.decrement_variant_stock(r.variant_id, r.qty);

    insert into public.order_items (order_id, product_id, variant_id, product_name, sku, color_name, size, qty, unit_price_cents)
    select ord.id, p.id, pv.id, p.name, pv.sku, pv.color_name, pv.size, r.qty, p.price_cents
      from public.product_variants pv
      join public.products p on p.id = pv.product_id
     where pv.id = r.variant_id;

    insert into public.stock_movements (variant_id, product_name, sku, delta, reason, reference_id, notes)
    select pv.id, p.name, pv.sku, -r.qty, 'venda_online', ord.id::text, 'Reserva do pedido ' || ord.order_number
      from public.product_variants pv
      join public.products p on p.id = pv.product_id
     where pv.id = r.variant_id;
  end loop;

  return ord;
end;
$$;

-- Expira reservas vencidas e devolve o estoque. Retorna quantos pedidos expiraram.
create or replace function public.release_expired_orders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  o record;
  it record;
  n integer := 0;
begin
  for o in
    select id, order_number from public.orders
     where status = 'aguardando_pagamento' and reserved_until is not null and reserved_until < now()
     order by created_at
       for update skip locked
  loop
    for it in select * from public.order_items where order_id = o.id loop
      perform public.increment_variant_stock(it.variant_id, it.qty);
      insert into public.stock_movements (variant_id, product_name, sku, delta, reason, reference_id, notes)
      values (it.variant_id, it.product_name, it.sku, it.qty, 'estorno_cancelamento', o.id::text,
              'Reserva expirada do pedido ' || o.order_number);
    end loop;
    update public.orders set status = 'expirado' where id = o.id;
    n := n + 1;
  end loop;
  delete from public.checkout_attempts where created_at < now() - interval '1 day';
  return n;
end;
$$;

-- Confirma pagamento. Idempotente. Pedido expirado tenta baixar o estoque de novo; cancelado vira pago_sem_estoque.
create or replace function public.mark_order_paid(p_order_id uuid, p_payment_id text)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  ord public.orders;
  it record;
begin
  select * into ord from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Pedido nao encontrado (%).', p_order_id;
  end if;

  if ord.status = 'aguardando_pagamento' then
    update public.orders
       set status = 'pago', mp_payment_id = coalesce(p_payment_id, mp_payment_id)
     where id = ord.id
     returning * into ord;

  elsif ord.status = 'expirado' then
    begin
      for it in select * from public.order_items where order_id = ord.id order by variant_id loop
        perform public.decrement_variant_stock(it.variant_id, it.qty);
        insert into public.stock_movements (variant_id, product_name, sku, delta, reason, reference_id, notes)
        values (it.variant_id, it.product_name, it.sku, -it.qty, 'venda_online', ord.id::text,
                'Pagamento apos expirar, pedido ' || ord.order_number);
      end loop;
      update public.orders
         set status = 'pago', mp_payment_id = coalesce(p_payment_id, mp_payment_id)
       where id = ord.id
       returning * into ord;
    exception when others then
      -- o subbloco desfaz baixas parciais; sem estoque, fica para estorno manual
      update public.orders
         set status = 'pago_sem_estoque', mp_payment_id = coalesce(p_payment_id, mp_payment_id)
       where id = ord.id
       returning * into ord;
    end;

  elsif ord.status = 'cancelado' then
    -- Pagamento tardio em pedido cancelado: nao baixa estoque; o admin decide (estornar ou reativar)
    update public.orders
       set status = 'pago_sem_estoque', mp_payment_id = coalesce(p_payment_id, mp_payment_id)
     where id = ord.id
     returning * into ord;

  elsif coalesce(ord.mp_payment_id, '') = '' and p_payment_id is not null then
    update public.orders set mp_payment_id = p_payment_id where id = ord.id returning * into ord;
  end if;

  return ord;
end;
$$;

-- "vendi 1 na loja" (so admin)
create or replace function public.register_counter_sale(p_variant_id uuid, p_qty integer)
returns public.product_variants
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_row public.product_variants;
  v_name text;
begin
  if not public.is_admin() then
    raise exception 'Acesso negado: apenas administradores';
  end if;
  if p_qty is null or p_qty <= 0 then
    raise exception 'Quantidade deve ser positiva';
  end if;

  updated_row := public.decrement_variant_stock(p_variant_id, p_qty);
  select name into v_name from public.products where id = updated_row.product_id;

  insert into public.stock_movements (variant_id, product_name, sku, delta, reason, reference_id, notes)
  values (updated_row.id, v_name, updated_row.sku, -p_qty, 'venda_balcao', '', 'Venda na loja fisica');

  return updated_row;
end;
$$;

-- Ajuste manual de estoque (so admin). p_delta pode ser negativo.
create or replace function public.adjust_stock(p_variant_id uuid, p_delta integer, p_reason text, p_notes text default '')
returns public.product_variants
language plpgsql
security definer
set search_path = public
as $$
declare
  updated_row public.product_variants;
  v_name text;
begin
  if not public.is_admin() then
    raise exception 'Acesso negado: apenas administradores';
  end if;
  if p_delta is null or p_delta = 0 then
    raise exception 'Variacao de estoque deve ser diferente de zero';
  end if;
  if p_reason is null or p_reason not in ('venda_online', 'venda_balcao', 'reposicao', 'ajuste_manual', 'estorno_cancelamento') then
    raise exception 'Motivo invalido: %', p_reason;
  end if;

  update public.product_variants
     set stock_qty = stock_qty + p_delta
   where id = p_variant_id and stock_qty + p_delta >= 0
   returning * into updated_row;

  if not found then
    raise exception 'Variante nao encontrada ou estoque ficaria negativo (%).', p_variant_id;
  end if;

  select name into v_name from public.products where id = updated_row.product_id;
  insert into public.stock_movements (variant_id, product_name, sku, delta, reason, reference_id, notes)
  values (updated_row.id, v_name, updated_row.sku, p_delta, p_reason, '', coalesce(p_notes, ''));

  return updated_row;
end;
$$;

-- Permissoes das RPCs
revoke execute on function public.create_order_reserving(jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.release_expired_orders() from public, anon, authenticated;
revoke execute on function public.mark_order_paid(uuid, text) from public, anon, authenticated;
revoke execute on function public.register_counter_sale(uuid, integer) from public, anon;
revoke execute on function public.adjust_stock(uuid, integer, text, text) from public, anon;

grant execute on function public.create_order_reserving(jsonb, jsonb) to service_role;
grant execute on function public.release_expired_orders() to service_role;
grant execute on function public.mark_order_paid(uuid, text) to service_role;
grant execute on function public.register_counter_sale(uuid, integer) to authenticated, service_role;
grant execute on function public.adjust_stock(uuid, integer, text, text) to authenticated, service_role;

-- Cancelamento pelo admin: devolve o estoque uma unica vez. Idempotente.
create or replace function public.cancel_order(p_order_id uuid, p_notes text default '')
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  ord public.orders;
  it record;
begin
  if not public.is_admin() then
    raise exception 'Acesso negado: apenas administradores';
  end if;

  select * into ord from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Pedido nao encontrado (%).', p_order_id;
  end if;

  if ord.status in ('expirado', 'cancelado') then
    return ord;
  end if;
  if ord.status in ('enviado', 'entregue') then
    raise exception 'Pedido % ja esta % e nao pode ser cancelado.', ord.order_number, ord.status;
  end if;

  perform set_config('app.cancel_order_rpc', 'on', true);

  -- pago_sem_estoque: o estoque nunca foi baixado, entao nao ha o que devolver
  if ord.status in ('aguardando_pagamento', 'pago', 'separacao', 'pronto_retirada') then
    for it in select * from public.order_items where order_id = ord.id order by variant_id loop
      perform public.increment_variant_stock(it.variant_id, it.qty);
      insert into public.stock_movements (variant_id, product_name, sku, delta, reason, reference_id, notes)
      values (it.variant_id, it.product_name, it.sku, it.qty, 'estorno_cancelamento', ord.id::text,
              'Cancelamento do pedido ' || ord.order_number || coalesce(nullif(' - ' || p_notes, ' - '), ''));
    end loop;
  end if;

  update public.orders
     set status = 'cancelado',
         notes = case when coalesce(p_notes, '') = '' then notes
                      else concat_ws(E'\n', nullif(notes, ''), p_notes) end
   where id = ord.id
   returning * into ord;

  perform set_config('app.cancel_order_rpc', '', true);
  return ord;
end;
$$;

-- Trava: status 'cancelado' so pode ser gravado pela RPC cancel_order (que devolve o estoque).
create or replace function public.guard_cancel_status()
returns trigger
language plpgsql
as $$
begin
  if new.status = 'cancelado' and old.status is distinct from 'cancelado'
     and coalesce(current_setting('app.cancel_order_rpc', true), '') <> 'on' then
    raise exception 'Use cancel_order() para cancelar pedidos (devolve o estoque).';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_cancel_status on public.orders;
create trigger trg_guard_cancel_status
  before update of status on public.orders
  for each row execute function public.guard_cancel_status();

revoke execute on function public.cancel_order(uuid, text) from public, anon;
grant execute on function public.cancel_order(uuid, text) to authenticated, service_role;

-- ============================================================
-- 8. pg_cron: expira reservas a cada 5 minutos (sem duplicar o job)
-- ============================================================
do $cron$
begin
  begin
    create extension if not exists pg_cron;
  exception when others then
    raise warning 'pg_cron indisponivel (%). Agende release_expired_orders manualmente.', sqlerrm;
  end;

  if exists (select 1 from pg_namespace where nspname = 'cron') then
    if exists (select 1 from cron.job where jobname = 'release_expired_orders') then
      perform cron.unschedule('release_expired_orders');
    end if;
    perform cron.schedule('release_expired_orders', '*/5 * * * *', 'select public.release_expired_orders()');
  end if;
end
$cron$;

-- Realtime: o painel admin escuta inserts/updates em orders
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'orders'
     ) then
    execute 'alter publication supabase_realtime add table public.orders';
  end if;
end $$;
