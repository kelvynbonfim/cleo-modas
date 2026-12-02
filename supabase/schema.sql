-- Esquema Completo Loja Online + Estoque Fisico - Cleo Modas
-- Execute este arquivo no SQL Editor do seu projeto Supabase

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
