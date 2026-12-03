// Testes SQL da migracao 001 usando PGlite (Postgres em WASM, sem Docker).
// Uso: npm run test:sql
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const migration = ['001_loja_online.sql', '002_grants.sql'].map((f) => readFileSync(join(here, '..', 'migrations', f), 'utf8')).join('\n');
const seed = readFileSync(join(here, '..', 'seed.sql'), 'utf8');

// Objetos que so existem no Supabase
const STUBS = `
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
  end $$;
  create schema if not exists auth;
  create table if not exists auth.users (id uuid primary key default gen_random_uuid(), email text);
  create or replace function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create schema if not exists storage;
  create table if not exists storage.buckets (id text primary key, name text not null, public boolean default false);
  create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  create schema if not exists cron;
  create table if not exists cron.job (jobid serial primary key, jobname text, schedule text, command text);
  create or replace function cron.schedule(p_name text, p_schedule text, p_command text) returns bigint language sql as
    $$ insert into cron.job (jobname, schedule, command) values (p_name, p_schedule, p_command) returning jobid::bigint $$;
  create or replace function cron.unschedule(p_name text) returns boolean language sql as
    $$ delete from cron.job where jobname = p_name returning true $$;
  grant usage on schema public, auth, storage to anon, authenticated, service_role;
`;
// Equivalente aos default privileges do Supabase (RLS e que protege de fato)
const GRANTS = `
  grant all on all tables in schema public to anon, authenticated, service_role;
  grant all on all sequences in schema public to anon, authenticated, service_role;
  grant all on all tables in schema storage to anon, authenticated, service_role;
`;

const db = new PGlite({ extensions: { pgcrypto } });
let passed = 0;
let failed = 0;

async function as(role, uid, fn) {
  await db.exec(`set role ${role}; select set_config('test.uid', '${uid ?? ''}', false);`);
  try { return await fn(); }
  finally { await db.exec(`reset role; select set_config('test.uid', '', false);`); }
}
async function test(name, fn) {
  try { await fn(); passed++; console.log(`  ok   ${name}`); }
  catch (e) { failed++; console.log(`  FAIL ${name}\n       ${e.message}`); }
}
async function rejects(promiseFn, re) {
  let err;
  try { await promiseFn(); } catch (e) { err = e; }
  assert.ok(err, 'esperava um erro, mas nao houve');
  if (re) assert.match(err.message, re);
}
const q = async (sql, params) => (await db.query(sql, params)).rows;
const stockOf = async (sku) => (await q('select stock_qty from product_variants where sku=$1', [sku]))[0].stock_qty;
const variantId = async (sku) => (await q('select id from product_variants where sku=$1', [sku]))[0].id;

let seq = 0;
const orderInput = (over = {}) => ({
  // e-mail e CPF unicos por padrao: o limite de pedidos abertos por cliente nao atrapalha os outros testes
  customer_name: 'Maria Teste', customer_email: `maria${++seq}@example.com`, customer_phone: '11999999999',
  customer_cpf: String(10000000000 + seq), delivery_type: 'entrega', shipping_address: 'Rua A, 10',
  shipping_address_json: { cep: '09000000', rua: 'Rua A', numero: '10', cidade: 'Sao Bernardo', uf: 'SP' },
  shipping_cep: '09000000', shipping_service: 'PAC', shipping_service_id: 1, shipping_cents: 2500,
  payment_choice: 'pix', ...over,
});
const createOrder = (order, items) =>
  as('service_role', null, async () =>
    (await q('select * from create_order_reserving($1::jsonb, $2::jsonb)', [JSON.stringify(order), JSON.stringify(items)]))[0]);

// ---------------------------------------------------------------
await db.exec(STUBS);
await db.exec(migration);
await db.exec(seed);
await db.exec(GRANTS);

const SKU = 'CM-COL-MAR-P';     // colete marrom P: estoque 5, R$ 67,50
const SKU2 = 'CM-JAQ-PRT-GG';   // jaqueta GG: estoque 2, R$ 279,90
const ADMIN = '00000000-0000-0000-0000-0000000000aa';
const USER = '00000000-0000-0000-0000-0000000000bb';
await db.exec(`insert into auth.users (id, email) values ('${ADMIN}','admin@x.com'),('${USER}','user@x.com');
               insert into admins (user_id) values ('${ADMIN}');`);

console.log('Testes SQL da migracao 001');

await test('migracao roda duas vezes sem erro e nao duplica job do cron', async () => {
  await db.exec(migration);
  await db.exec(seed);
  const jobs = await q("select * from cron.job where jobname='release_expired_orders'");
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].schedule, '*/5 * * * *');
  assert.equal((await q("select count(*)::int n from storage.buckets where id='produtos'"))[0].n, 1);
});

await test('seed carrega produtos com weight_g', async () => {
  const r = await q("select weight_g from products where slug='jaqueta-masculina-diametro'");
  assert.equal(r[0].weight_g, 900);
  assert.equal(await stockOf(SKU), 5);
});

await test('reserva baixa estoque, calcula totais com desconto pix e grava movimento', async () => {
  const vid = await variantId(SKU);
  // preco enviado pelo cliente deve ser ignorado
  const o = await createOrder(orderInput(), [{ variant_id: vid, qty: 2, price_cents: 1 }]);
  assert.equal(o.status, 'aguardando_pagamento');
  assert.match(o.order_number, /^CM\d{6}$/);
  assert.equal(o.subtotal_cents, 13500);
  assert.equal(o.discount_cents, 675);          // 5% de 13500
  assert.equal(o.shipping_cents, 2500);
  assert.equal(o.total_cents, 13500 - 675 + 2500);
  assert.equal(o.payment_choice, 'pix');
  assert.ok(o.public_token);
  assert.ok(new Date(o.reserved_until) > new Date(Date.now() + 25 * 60 * 1000));
  assert.equal(await stockOf(SKU), 3);
  const items = await q('select * from order_items where order_id=$1', [o.id]);
  assert.equal(items.length, 1);
  assert.equal(items[0].unit_price_cents, 6750);
  const mv = await q("select * from stock_movements where reference_id=$1 and reason='venda_online'", [o.id]);
  assert.equal(mv.length, 1);
  assert.equal(mv[0].delta, -2);
});

await test('cartao sem desconto e retirada zera o frete', async () => {
  const vid = await variantId('CM-COL-MAR-M');
  const o = await createOrder(orderInput({ payment_choice: 'cartao', delivery_type: 'retirada' }), [{ variant_id: vid, qty: 1 }]);
  assert.equal(o.discount_cents, 0);
  assert.equal(o.shipping_cents, 0);
  assert.equal(o.total_cents, 6750);
});

await test('desconto pix arredonda para centavos', async () => {
  const vid = await variantId('CM-COL-PRT-M'); // 6750 * 3 = 20250 -> 5% = 1012.5 -> 1013
  const o = await createOrder(orderInput({ shipping_cents: 0 }), [{ variant_id: vid, qty: 3 }]);
  assert.equal(o.discount_cents, 1013);
});

await test('estoque insuficiente falha com o nome da peca e nao baixa nada', async () => {
  const v1 = await variantId(SKU);
  const v2 = await variantId(SKU2);
  const before1 = await stockOf(SKU);
  const before2 = await stockOf(SKU2);
  await rejects(
    () => createOrder(orderInput(), [{ variant_id: v1, qty: 1 }, { variant_id: v2, qty: 99 }]),
    /Estoque insuficiente.*Jaqueta Masculina Di/s,
  );
  assert.equal(await stockOf(SKU), before1);
  assert.equal(await stockOf(SKU2), before2);
});

await test('itens duplicados somam e sao validados juntos', async () => {
  const v2 = await variantId(SKU2); // estoque 2
  await rejects(() => createOrder(orderInput(), [{ variant_id: v2, qty: 2 }, { variant_id: v2, qty: 1 }]), /Estoque insuficiente/);
});

await test('create_order_reserving: anon e authenticated nao executam', async () => {
  const vid = await variantId(SKU);
  for (const role of ['anon', 'authenticated']) {
    await rejects(() => as(role, USER, () => q('select * from create_order_reserving($1::jsonb,$2::jsonb)',
      [JSON.stringify(orderInput()), JSON.stringify([{ variant_id: vid, qty: 1 }])])), /permission denied/);
  }
});

await test('release_expired_orders devolve estoque, marca expirado e grava estorno', async () => {
  const vid = await variantId('CM-PLU-PRT-P'); // estoque 4
  const o = await createOrder(orderInput(), [{ variant_id: vid, qty: 3 }]);
  assert.equal(await stockOf('CM-PLU-PRT-P'), 1);
  // ainda no prazo: nao expira
  assert.equal((await as('service_role', null, () => q('select release_expired_orders() n')))[0].n, 0);
  await db.exec(`update orders set reserved_until = now() - interval '1 minute' where id='${o.id}'`);
  const n = (await as('service_role', null, () => q('select release_expired_orders() n')))[0].n;
  assert.equal(n, 1);
  assert.equal(await stockOf('CM-PLU-PRT-P'), 4);
  assert.equal((await q('select status from orders where id=$1', [o.id]))[0].status, 'expirado');
  const mv = await q("select delta from stock_movements where reference_id=$1 and reason='estorno_cancelamento'", [o.id]);
  assert.deepEqual(mv.map((m) => m.delta), [3]);
  // segunda rodada nao devolve de novo
  assert.equal((await as('service_role', null, () => q('select release_expired_orders() n')))[0].n, 0);
  assert.equal(await stockOf('CM-PLU-PRT-P'), 4);
});

await test('mark_order_paid e idempotente', async () => {
  const vid = await variantId('CM-MOL-PRT-P'); // estoque 4
  const o = await createOrder(orderInput(), [{ variant_id: vid, qty: 1 }]);
  const pay = () => as('service_role', null, async () => (await q('select * from mark_order_paid($1,$2)', [o.id, 'MP-1']))[0]);
  const a = await pay();
  const b = await pay();
  assert.equal(a.status, 'pago');
  assert.equal(b.status, 'pago');
  assert.equal(b.mp_payment_id, 'MP-1');
  assert.equal(await stockOf('CM-MOL-PRT-P'), 3);
  assert.equal((await q("select count(*)::int n from stock_movements where reference_id=$1", [o.id]))[0].n, 1);
});

await test('pago apos expirar com estoque disponivel volta a baixar e fica pago', async () => {
  const vid = await variantId('CM-MOL-PRT-M'); // estoque 6
  const o = await createOrder(orderInput(), [{ variant_id: vid, qty: 2 }]);
  await db.exec(`update orders set reserved_until = now() - interval '1 minute' where id='${o.id}'`);
  await as('service_role', null, () => q('select release_expired_orders()'));
  assert.equal(await stockOf('CM-MOL-PRT-M'), 6);
  const r = (await as('service_role', null, () => q('select * from mark_order_paid($1,$2)', [o.id, 'MP-2'])))[0];
  assert.equal(r.status, 'pago');
  assert.equal(await stockOf('CM-MOL-PRT-M'), 4);
});

await test('pago apos expirar sem estoque vira pago_sem_estoque e nao deixa estoque negativo', async () => {
  const v1 = await variantId('CM-BOT-OFF-24'); // estoque 2
  const v2 = await variantId('CM-JAQ-PRT-P');  // estoque 3
  const o = await createOrder(orderInput(), [{ variant_id: v1, qty: 2 }, { variant_id: v2, qty: 1 }]);
  await db.exec(`update orders set reserved_until = now() - interval '1 minute' where id='${o.id}'`);
  await as('service_role', null, () => q('select release_expired_orders()'));
  // outra cliente leva todo o estoque da bota enquanto isso
  await createOrder(orderInput(), [{ variant_id: v1, qty: 2 }]);
  assert.equal(await stockOf('CM-BOT-OFF-24'), 0);
  const jaqBefore = await stockOf('CM-JAQ-PRT-P');
  const r = (await as('service_role', null, () => q('select * from mark_order_paid($1,$2)', [o.id, 'MP-3'])))[0];
  assert.equal(r.status, 'pago_sem_estoque');
  assert.equal(r.mp_payment_id, 'MP-3');
  assert.equal(await stockOf('CM-BOT-OFF-24'), 0);
  assert.equal(await stockOf('CM-JAQ-PRT-P'), jaqBefore); // baixa parcial desfeita
  // idempotente tambem nesse estado
  const r2 = (await as('service_role', null, () => q('select * from mark_order_paid($1,$2)', [o.id, 'MP-3'])))[0];
  assert.equal(r2.status, 'pago_sem_estoque');
});

await test('register_counter_sale recusa nao-admin e anon', async () => {
  const vid = await variantId(SKU2);
  const before = await stockOf(SKU2);
  await rejects(() => as('authenticated', USER, () => q('select * from register_counter_sale($1,1)', [vid])), /Acesso negado/);
  await rejects(() => as('anon', null, () => q('select * from register_counter_sale($1,1)', [vid])), /permission denied/);
  assert.equal(await stockOf(SKU2), before);
});

await test('register_counter_sale funciona para admin e grava venda_balcao', async () => {
  const vid = await variantId(SKU2);
  const before = await stockOf(SKU2);
  const r = (await as('authenticated', ADMIN, () => q('select * from register_counter_sale($1,1)', [vid])))[0];
  assert.equal(r.stock_qty, before - 1);
  const mv = await q("select delta from stock_movements where variant_id=$1 and reason='venda_balcao'", [vid]);
  assert.deepEqual(mv.map((m) => m.delta), [-1]);
});

await test('adjust_stock: admin ajusta, nao-admin recusa, negativo recusa', async () => {
  const vid = await variantId(SKU2);
  const before = await stockOf(SKU2);
  const r = (await as('authenticated', ADMIN, () => q("select * from adjust_stock($1, 5, 'reposicao', 'chegou caixa')", [vid])))[0];
  assert.equal(r.stock_qty, before + 5);
  await rejects(() => as('authenticated', USER, () => q("select * from adjust_stock($1, 1, 'reposicao', '')", [vid])), /Acesso negado/);
  await rejects(() => as('authenticated', ADMIN, () => q("select * from adjust_stock($1, -999, 'ajuste_manual', '')", [vid])), /negativo/);
  assert.equal(await stockOf(SKU2), before + 5);
});

await test('cancel_order: pedido pago devolve estoque, segundo cancel e no-op', async () => {
  const vid = await variantId('CM-PAL-MAR-P'); // estoque 4
  const o = await createOrder(orderInput(), [{ variant_id: vid, qty: 2 }]);
  await as('service_role', null, () => q('select * from mark_order_paid($1,$2)', [o.id, 'MP-9']));
  assert.equal(await stockOf('CM-PAL-MAR-P'), 2);
  const c = (await as('authenticated', ADMIN, () => q("select * from cancel_order($1,'cliente desistiu')", [o.id])))[0];
  assert.equal(c.status, 'cancelado');
  assert.equal(await stockOf('CM-PAL-MAR-P'), 4);
  const c2 = (await as('authenticated', ADMIN, () => q('select * from cancel_order($1)', [o.id])))[0];
  assert.equal(c2.status, 'cancelado');
  assert.equal(await stockOf('CM-PAL-MAR-P'), 4);
  const mv = await q("select delta from stock_movements where reference_id=$1 and reason='estorno_cancelamento'", [o.id]);
  assert.deepEqual(mv.map((m) => m.delta), [2]);
});

await test('cancel_order: enviado raises, nao-admin recusado, pago_sem_estoque cancela sem devolver', async () => {
  const vid = await variantId('CM-PAL-PRT-M'); // estoque 5
  const o = await createOrder(orderInput(), [{ variant_id: vid, qty: 1 }]);
  await as('service_role', null, () => q('select * from mark_order_paid($1,$2)', [o.id, 'MP-10']));
  await rejects(() => as('authenticated', USER, () => q('select * from cancel_order($1)', [o.id])), /Acesso negado/);
  await rejects(() => as('anon', null, () => q('select * from cancel_order($1)', [o.id])), /permission denied/);
  await db.exec(`update orders set status='enviado' where id='${o.id}'`);
  await rejects(() => as('authenticated', ADMIN, () => q('select * from cancel_order($1)', [o.id])), /nao pode ser cancelado/);
  assert.equal(await stockOf('CM-PAL-PRT-M'), 4);
  await db.exec(`update orders set status='pago_sem_estoque' where id='${o.id}'`);
  const c = (await as('authenticated', ADMIN, () => q('select * from cancel_order($1)', [o.id])))[0];
  assert.equal(c.status, 'cancelado');
  assert.equal(await stockOf('CM-PAL-PRT-M'), 4);
});

await test('update direto de status para cancelado e bloqueado, inclusive para admin', async () => {
  const vid = await variantId('CM-PAL-PRT-M');
  const o = await createOrder(orderInput(), [{ variant_id: vid, qty: 1 }]);
  await rejects(() => as('authenticated', ADMIN, () => q("update orders set status='cancelado' where id=$1", [o.id])), /cancel_order/);
  await as('authenticated', ADMIN, () => q("update orders set status='separacao' where id=$1", [o.id])); // outros status seguem livres
});

await test('pagamento tardio em pedido cancelado vira pago_sem_estoque, sem mexer no estoque', async () => {
  const vid = await variantId('CM-PAL-PRT-M');
  const o = await createOrder(orderInput(), [{ variant_id: vid, qty: 1 }]);
  await as('authenticated', ADMIN, () => q('select * from cancel_order($1)', [o.id]));
  const before = await stockOf('CM-PAL-PRT-M');
  const pay = () => as('service_role', null, async () => (await q('select * from mark_order_paid($1,$2)', [o.id, 'MP-LATE']))[0]);
  const r = await pay();
  assert.equal(r.status, 'pago_sem_estoque');
  assert.equal(r.mp_payment_id, 'MP-LATE');
  assert.equal(await stockOf('CM-PAL-PRT-M'), before);
  assert.equal((await pay()).status, 'pago_sem_estoque'); // idempotente
  assert.equal(await stockOf('CM-PAL-PRT-M'), before);
});

await test('limite: 2 pedidos abertos por e-mail ou CPF; expirado ou outro cliente nao conta', async () => {
  const vid = await variantId('CM-MOL-PRT-M');
  const msg = /Você já tem um pedido aguardando pagamento. Conclua ou aguarde 30 minutos./;
  const who = { customer_email: 'Limite@Example.com', customer_cpf: '98765432100' };
  const a = await createOrder(orderInput(who), [{ variant_id: vid, qty: 1 }]);
  await createOrder(orderInput(who), [{ variant_id: vid, qty: 1 }]);
  const stock = await stockOf('CM-MOL-PRT-M');
  await rejects(() => createOrder(orderInput(who), [{ variant_id: vid, qty: 1 }]), msg);
  assert.equal(await stockOf('CM-MOL-PRT-M'), stock); // nada reservado
  // mesmo e-mail (caixa diferente) com outro CPF, e mesmo CPF (com mascara) com outro e-mail
  await rejects(() => createOrder(orderInput({ customer_email: 'limite@example.com' }), [{ variant_id: vid, qty: 1 }]), msg);
  await rejects(() => createOrder(orderInput({ customer_cpf: '987.654.321-00' }), [{ variant_id: vid, qty: 1 }]), msg);
  // outro cliente passa
  await createOrder(orderInput(), [{ variant_id: vid, qty: 1 }]);
  // reserva vencida nao conta
  await db.exec(`update orders set reserved_until = now() - interval '1 minute' where id='${a.id}'`);
  await createOrder(orderInput(who), [{ variant_id: vid, qty: 1 }]);
});

await test('checkout_attempts: RLS ligada sem policies; limpeza em release_expired_orders', async () => {
  await db.exec("insert into checkout_attempts (ip, created_at) values ('1.1.1.1', now() - interval '2 days'), ('1.1.1.1', now())");
  assert.equal((await as('anon', null, () => q('select * from checkout_attempts'))).length, 0);
  assert.equal((await as('authenticated', ADMIN, () => q('select * from checkout_attempts'))).length, 0);
  await rejects(() => as('anon', null, () => q("insert into checkout_attempts (ip) values ('9.9.9.9')")), /row-level security/);
  assert.equal((await as('service_role', null, () => q('select * from checkout_attempts'))).length, 2);
  await as('service_role', null, () => q('select release_expired_orders()'));
  const left = await q('select * from checkout_attempts');
  assert.equal(left.length, 1);
  assert.equal(await db.query("select relrowsecurity r from pg_class where relname='checkout_attempts'").then((r) => r.rows[0].r), true);
  assert.equal((await q("select count(*)::int n from pg_policies where tablename='checkout_attempts'"))[0].n, 0);
});

await test('orders.mp_checkout_url existe com default vazio', async () => {
  const vid = await variantId('CM-PAL-PRT-M');
  const o = await createOrder(orderInput(), [{ variant_id: vid, qty: 1 }]);
  assert.equal((await q('select mp_checkout_url u from orders where id=$1', [o.id]))[0].u, '');
});

await test('RLS: anon ve so produtos ativos e nada de pedidos; admin ve tudo', async () => {
  await db.exec("update products set active=false where slug='bota-infantil-camin'");
  const anonProducts = await as('anon', null, () => q('select slug from products'));
  assert.ok(anonProducts.length > 0);
  assert.ok(!anonProducts.some((p) => p.slug === 'bota-infantil-camin'));
  const anonVariants = await as('anon', null, () => q("select sku from product_variants where sku like 'CM-BOT-%'"));
  assert.equal(anonVariants.length, 0);
  assert.equal((await as('anon', null, () => q('select * from orders'))).length, 0);
  assert.equal((await as('anon', null, () => q('select * from stock_movements'))).length, 0);
  assert.equal((await as('authenticated', USER, () => q('select * from orders'))).length, 0);
  assert.ok((await as('authenticated', ADMIN, () => q('select * from orders'))).length > 0);
  assert.ok((await as('authenticated', ADMIN, () => q('select * from products'))).some((p) => p.slug === 'bota-infantil-camin'));
  await db.exec("update products set active=true where slug='bota-infantil-camin'");
});

await test('RLS: anon nao escreve em produtos nem em storage; admin escreve no bucket', async () => {
  const upd = await as('anon', null, () => q("update products set name='hack' returning id"));
  assert.equal(upd.length, 0);
  await rejects(() => as('anon', null, () => q("insert into storage.objects (bucket_id, name) values ('produtos','a.webp')")), /row-level security/);
  await rejects(() => as('authenticated', USER, () => q("insert into storage.objects (bucket_id, name) values ('produtos','a.webp')")), /row-level security/);
  await as('authenticated', ADMIN, () => q("insert into storage.objects (bucket_id, name) values ('produtos','a.webp')"));
  assert.equal((await as('anon', null, () => q('select * from storage.objects'))).length, 1);
});

await test('push_subscriptions: so admin', async () => {
  await rejects(() => as('authenticated', USER, () => q("insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ($1,'e1','k','a')", [USER])), /row-level security/);
  await as('authenticated', ADMIN, () => q("insert into push_subscriptions (user_id, endpoint, p256dh, auth) values ($1,'e1','k','a')", [ADMIN]));
  assert.equal((await as('anon', null, () => q('select * from push_subscriptions'))).length, 0);
});

console.log(`\n${passed} passaram, ${failed} falharam`);
await db.close();
process.exit(failed ? 1 : 0);
