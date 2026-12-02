import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { SEED_MOVEMENTS, SEED_PRODUCTS } from '../data/seed-data.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_DB_PATH = path.resolve(__dirname, '../data/local-db.json');

function createSlug(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || `item-${Date.now()}`;
}

function generateOrderNumber() {
  const now = new Date();
  const ymd = [
    now.getFullYear().toString().slice(-2),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0')
  ].join('');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `CM-${ymd}-${rand}`;
}

function getSupabaseClient() {
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false } });
}

export function getStorageMode() {
  return getSupabaseClient() ? 'supabase' : 'local';
}

function buildInitialLocalDb() {
  const products = [];
  const variants = [];
  for (const prod of SEED_PRODUCTS) {
    const { variants: prodVariants, ...productFields } = prod;
    products.push(productFields);
    for (const variant of prodVariants) {
      variants.push({ ...variant, product_id: prod.id });
    }
  }
  return {
    products,
    product_variants: variants,
    orders: [],
    order_items: [],
    stock_movements: [...SEED_MOVEMENTS]
  };
}

function readLocalDb() {
  if (!fs.existsSync(LOCAL_DB_PATH)) {
    const initial = buildInitialLocalDb();
    writeLocalDb(initial);
    return initial;
  }
  const raw = fs.readFileSync(LOCAL_DB_PATH, 'utf8');
  return JSON.parse(raw);
}

function writeLocalDb(data) {
  fs.mkdirSync(path.dirname(LOCAL_DB_PATH), { recursive: true });
  const tmpPath = `${LOCAL_DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, LOCAL_DB_PATH);
}

function hydrateProducts(products, variants, { includeInactive = false, category = '', search = '', featured = false } = {}) {
  const normalizedSearch = String(search || '').trim().toLowerCase();
  const normalizedCat = String(category || '').trim();

  return products
    .filter((p) => (includeInactive ? true : p.active !== false))
    .filter((p) => (!normalizedCat || normalizedCat === 'Todos' ? true : p.category === normalizedCat))
    .filter((p) => (featured ? Boolean(p.featured) : true))
    .map((p) => {
      const pVariants = variants
        .filter((v) => v.product_id === p.id && (includeInactive ? true : v.active !== false))
        .map((v) => ({ ...v, stock_qty: Number(v.stock_qty || 0), min_stock_qty: Number(v.min_stock_qty || 0) }));
      const totalStock = pVariants.reduce((sum, v) => sum + v.stock_qty, 0);
      return {
        ...p,
        price_cents: Number(p.price_cents),
        installments: Number(p.installments || 4),
        total_stock: totalStock,
        variants: pVariants
      };
    })
    .filter((p) => {
      if (!normalizedSearch) return true;
      const hay = [
        p.name,
        p.brand,
        p.category,
        p.description,
        ...p.variants.map((v) => `${v.sku} ${v.color_name} ${v.size}`)
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(normalizedSearch);
    })
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
}

export async function listProducts(filters = {}) {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    return hydrateProducts(db.products, db.product_variants, filters);
  }

  const [{ data: products, error: pErr }, { data: variants, error: vErr }] = await Promise.all([
    sb.from('products').select('*').order('created_at', { ascending: true }),
    sb.from('product_variants').select('*').order('sku', { ascending: true })
  ]);
  if (pErr) throw pErr;
  if (vErr) throw vErr;
  return hydrateProducts(products || [], variants || [], filters);
}

export async function getProductById(id, { includeInactive = false } = {}) {
  const all = await listProducts({ includeInactive });
  return all.find((p) => p.id === id || p.slug === id) || null;
}

export async function createProduct(payload) {
  const name = String(payload.name || '').trim();
  if (!name) throw new Error('Nome do produto é obrigatório.');

  const priceCents = Math.round(Number(payload.price_cents));
  if (!Number.isFinite(priceCents) || priceCents < 0) {
    throw new Error('Preço inválido.');
  }

  const newProduct = {
    id: crypto.randomUUID(),
    slug: `${createSlug(name)}-${crypto.randomUUID().slice(0, 4)}`,
    name,
    brand: String(payload.brand || 'Cléo Modas').trim(),
    category: payload.category || 'Feminino',
    description: String(payload.description || '').trim(),
    price_cents: priceCents,
    installments: Number(payload.installments || 4),
    image_url: String(payload.image_url || '/assets/prod-blusinha-colete.jpg').trim(),
    featured: Boolean(payload.featured),
    active: payload.active !== false,
    created_at: new Date().toISOString()
  };

  const rawVariants = Array.isArray(payload.variants) ? payload.variants : [];
  const preparedVariants = rawVariants.map((v, idx) => ({
    id: crypto.randomUUID(),
    product_id: newProduct.id,
    sku: String(v.sku || `${createSlug(name).slice(0, 6).toUpperCase()}-${idx + 1}-${Date.now().toString().slice(-3)}`).toUpperCase(),
    color_name: String(v.color_name || 'Padrão').trim(),
    color_hex: String(v.color_hex || '#8C5A3C').trim(),
    size: String(v.size || 'U').trim(),
    stock_qty: Math.max(0, Math.round(Number(v.stock_qty || 0))),
    min_stock_qty: Math.max(0, Math.round(Number(v.min_stock_qty ?? 2))),
    active: true
  }));

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    for (const v of preparedVariants) {
      if (db.product_variants.some((ev) => ev.sku === v.sku)) {
        throw new Error(`SKU já cadastrado: ${v.sku}`);
      }
    }
    db.products.push(newProduct);
    db.product_variants.push(...preparedVariants);
    for (const v of preparedVariants) {
      if (v.stock_qty > 0) {
        db.stock_movements.unshift({
          id: crypto.randomUUID(),
          variant_id: v.id,
          product_name: newProduct.name,
          sku: v.sku,
          delta: v.stock_qty,
          reason: 'reposicao',
          reference_id: 'CADASTRO',
          notes: `Estoque inicial (${v.color_name} / ${v.size})`,
          created_at: new Date().toISOString()
        });
      }
    }
    writeLocalDb(db);
    return { ...newProduct, variants: preparedVariants, total_stock: preparedVariants.reduce((s, v) => s + v.stock_qty, 0) };
  }

  const { data: insertedProd, error: pErr } = await sb.from('products').insert(newProduct).select().single();
  if (pErr) throw pErr;

  let insertedVars = [];
  if (preparedVariants.length > 0) {
    const { data: vData, error: vErr } = await sb.from('product_variants').insert(preparedVariants).select();
    if (vErr) throw vErr;
    insertedVars = vData || [];

    const initialMovements = insertedVars
      .filter((v) => v.stock_qty > 0)
      .map((v) => ({
        variant_id: v.id,
        product_name: insertedProd.name,
        sku: v.sku,
        delta: v.stock_qty,
        reason: 'reposicao',
        reference_id: 'CADASTRO',
        notes: `Estoque inicial (${v.color_name} / ${v.size})`
      }));
    if (initialMovements.length > 0) {
      await sb.from('stock_movements').insert(initialMovements);
    }
  }

  return {
    ...insertedProd,
    variants: insertedVars,
    total_stock: insertedVars.reduce((s, v) => s + Number(v.stock_qty || 0), 0)
  };
}

export async function updateProduct(id, updates) {
  const allowed = {};
  if (updates.name !== undefined) allowed.name = String(updates.name).trim();
  if (updates.brand !== undefined) allowed.brand = String(updates.brand).trim();
  if (updates.category !== undefined) allowed.category = updates.category;
  if (updates.description !== undefined) allowed.description = String(updates.description).trim();
  if (updates.price_cents !== undefined) allowed.price_cents = Math.max(0, Math.round(Number(updates.price_cents)));
  if (updates.installments !== undefined) allowed.installments = Math.max(1, Math.round(Number(updates.installments)));
  if (updates.image_url !== undefined) allowed.image_url = String(updates.image_url).trim();
  if (updates.featured !== undefined) allowed.featured = Boolean(updates.featured);
  if (updates.active !== undefined) allowed.active = Boolean(updates.active);

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const idx = db.products.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error('Produto não encontrado.');
    db.products[idx] = { ...db.products[idx], ...allowed };
    writeLocalDb(db);
    return getProductById(id, { includeInactive: true });
  }

  const { error } = await sb.from('products').update(allowed).eq('id', id);
  if (error) throw error;
  return getProductById(id, { includeInactive: true });
}

export async function addVariant(productId, payload) {
  const sku = String(payload.sku || '').trim().toUpperCase();
  if (!sku) throw new Error('SKU é obrigatório.');
  const stockQty = Math.max(0, Math.round(Number(payload.stock_qty || 0)));

  const newVariant = {
    id: crypto.randomUUID(),
    product_id: productId,
    sku,
    color_name: String(payload.color_name || 'Padrão').trim(),
    color_hex: String(payload.color_hex || '#8C5A3C').trim(),
    size: String(payload.size || 'U').trim(),
    stock_qty: stockQty,
    min_stock_qty: Math.max(0, Math.round(Number(payload.min_stock_qty ?? 2))),
    active: true
  };

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const prod = db.products.find((p) => p.id === productId);
    if (!prod) throw new Error('Produto não encontrado.');
    if (db.product_variants.some((v) => v.sku === sku)) {
      throw new Error(`SKU já existe: ${sku}`);
    }
    db.product_variants.push(newVariant);
    if (stockQty > 0) {
      db.stock_movements.unshift({
        id: crypto.randomUUID(),
        variant_id: newVariant.id,
        product_name: prod.name,
        sku: newVariant.sku,
        delta: stockQty,
        reason: 'reposicao',
        reference_id: 'NOVA-GRADE',
        notes: `Nova variante (${newVariant.color_name} / ${newVariant.size})`,
        created_at: new Date().toISOString()
      });
    }
    writeLocalDb(db);
    return newVariant;
  }

  const { data: prod, error: pErr } = await sb.from('products').select('name').eq('id', productId).single();
  if (pErr || !prod) throw new Error('Produto não encontrado.');

  const { data, error } = await sb.from('product_variants').insert(newVariant).select().single();
  if (error) throw error;

  if (stockQty > 0) {
    await sb.from('stock_movements').insert({
      variant_id: data.id,
      product_name: prod.name,
      sku: data.sku,
      delta: stockQty,
      reason: 'reposicao',
      reference_id: 'NOVA-GRADE',
      notes: `Nova variante (${data.color_name} / ${data.size})`
    });
  }
  return data;
}

export async function updateVariant(variantId, updates) {
  const allowed = {};
  if (updates.sku !== undefined) allowed.sku = String(updates.sku).trim().toUpperCase();
  if (updates.color_name !== undefined) allowed.color_name = String(updates.color_name).trim();
  if (updates.color_hex !== undefined) allowed.color_hex = String(updates.color_hex).trim();
  if (updates.size !== undefined) allowed.size = String(updates.size).trim();
  if (updates.min_stock_qty !== undefined) allowed.min_stock_qty = Math.max(0, Math.round(Number(updates.min_stock_qty)));
  if (updates.active !== undefined) allowed.active = Boolean(updates.active);

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const idx = db.product_variants.findIndex((v) => v.id === variantId);
    if (idx === -1) throw new Error('Variante não encontrada.');
    db.product_variants[idx] = { ...db.product_variants[idx], ...allowed };
    writeLocalDb(db);
    return db.product_variants[idx];
  }

  const { data, error } = await sb.from('product_variants').update(allowed).eq('id', variantId).select().single();
  if (error) throw error;
  return data;
}

export async function adjustVariantStock(variantId, { delta, reason = 'ajuste_manual', notes = '', referenceId = 'ADMIN' }) {
  const parsedDelta = Math.round(Number(delta));
  if (!Number.isFinite(parsedDelta) || parsedDelta === 0) {
    throw new Error('Quantidade de ajuste deve ser diferente de zero.');
  }

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const variant = db.product_variants.find((v) => v.id === variantId);
    if (!variant) throw new Error('Variante não encontrada.');
    const nextQty = Number(variant.stock_qty) + parsedDelta;
    if (nextQty < 0) {
      throw new Error(`Estoque insuficiente para ${variant.sku}. Disponível: ${variant.stock_qty}.`);
    }
    variant.stock_qty = nextQty;
    const prod = db.products.find((p) => p.id === variant.product_id);
    const movement = {
      id: crypto.randomUUID(),
      variant_id: variant.id,
      product_name: prod?.name || 'Produto',
      sku: variant.sku,
      delta: parsedDelta,
      reason,
      reference_id: referenceId,
      notes: String(notes || '').trim(),
      created_at: new Date().toISOString()
    };
    db.stock_movements.unshift(movement);
    writeLocalDb(db);
    return { variant, movement };
  }

  const rpcName = parsedDelta > 0 ? 'increment_variant_stock' : 'decrement_variant_stock';
  const { data: updatedVariant, error: rpcErr } = await sb.rpc(rpcName, {
    p_variant_id: variantId,
    p_qty: Math.abs(parsedDelta)
  });
  if (rpcErr) throw rpcErr;

  const { data: prod } = await sb.from('products').select('name').eq('id', updatedVariant.product_id).single();
  const { data: movement, error: mErr } = await sb
    .from('stock_movements')
    .insert({
      variant_id: updatedVariant.id,
      product_name: prod?.name || 'Produto',
      sku: updatedVariant.sku,
      delta: parsedDelta,
      reason,
      reference_id: referenceId,
      notes: String(notes || '').trim()
    })
    .select()
    .single();
  if (mErr) throw mErr;

  return { variant: updatedVariant, movement };
}

/**
 * Cria pedido online ou venda presencial de balcao, validando e debitando o estoque fisico.
 */
export async function createOrder(payload) {
  const rawItems = Array.isArray(payload.items) ? payload.items : [];
  if (rawItems.length === 0) throw new Error('Adicione ao menos um item ao pedido.');

  // Agrupa quantidades repetidas da mesma variante
  const grouped = new Map();
  for (const item of rawItems) {
    const variantId = String(item.variant_id || '').trim();
    const qty = Math.round(Number(item.qty || 0));
    if (!variantId || !Number.isFinite(qty) || qty <= 0) {
      throw new Error('Item do pedido inválido.');
    }
    grouped.set(variantId, (grouped.get(variantId) || 0) + qty);
  }

  const channel = payload.channel === 'balcao' ? 'balcao' : 'online';
  const deliveryType = channel === 'balcao' ? 'retirada' : (payload.delivery_type === 'entrega' ? 'entrega' : 'retirada');
  const shippingCents = channel === 'online' && deliveryType === 'entrega' ? 1500 : 0;
  const discountCents = Math.max(0, Math.round(Number(payload.discount_cents || 0)));

  const customerName = String(payload.customer_name || (channel === 'balcao' ? 'Cliente Balcão' : '')).trim();
  if (!customerName) throw new Error('Informe o nome do cliente.');

  const orderId = crypto.randomUUID();
  const orderNumber = generateOrderNumber();

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const resolvedItems = [];

    // Validacao integral antes de qualquer baixa
    for (const [variantId, qty] of grouped.entries()) {
      const variant = db.product_variants.find((v) => v.id === variantId && v.active !== false);
      if (!variant) throw new Error('Peça selecionada não está mais disponível.');
      const product = db.products.find((p) => p.id === variant.product_id && p.active !== false);
      if (!product) throw new Error('Produto não está mais ativo.');
      if (Number(variant.stock_qty) < qty) {
        throw new Error(`Estoque insuficiente para ${product.name} (${variant.color_name} ${variant.size}). Disponível: ${variant.stock_qty}.`);
      }
      resolvedItems.push({ variant, product, qty });
    }

    const subtotalCents = resolvedItems.reduce((sum, r) => sum + Number(r.product.price_cents) * r.qty, 0);
    const totalCents = Math.max(0, subtotalCents + shippingCents - discountCents);

    const order = {
      id: orderId,
      order_number: orderNumber,
      channel,
      status: channel === 'balcao' ? 'entregue' : 'aguardando_pagamento',
      customer_name: customerName,
      customer_phone: String(payload.customer_phone || '').trim(),
      customer_email: String(payload.customer_email || '').trim(),
      customer_cpf: String(payload.customer_cpf || '').trim(),
      delivery_type: deliveryType,
      shipping_address: String(payload.shipping_address || '').trim(),
      shipping_cents: shippingCents,
      subtotal_cents: subtotalCents,
      discount_cents: discountCents,
      total_cents: totalCents,
      payment_method: String(payload.payment_method || (channel === 'balcao' ? 'pix_balcao' : 'mercadopago')).trim(),
      mp_preference_id: '',
      mp_payment_id: '',
      notes: String(payload.notes || '').trim(),
      created_at: new Date().toISOString()
    };

    const orderItems = resolvedItems.map((r) => ({
      id: crypto.randomUUID(),
      order_id: orderId,
      product_id: r.product.id,
      variant_id: r.variant.id,
      product_name: r.product.name,
      sku: r.variant.sku,
      color_name: r.variant.color_name,
      size: r.variant.size,
      qty: r.qty,
      unit_price_cents: Number(r.product.price_cents)
    }));

    // Efetiva baixa no estoque e registra movimentacoes
    for (const r of resolvedItems) {
      r.variant.stock_qty -= r.qty;
      db.stock_movements.unshift({
        id: crypto.randomUUID(),
        variant_id: r.variant.id,
        product_name: r.product.name,
        sku: r.variant.sku,
        delta: -r.qty,
        reason: channel === 'balcao' ? 'venda_balcao' : 'venda_online',
        reference_id: orderNumber,
        notes: `${channel === 'balcao' ? 'Venda presencial' : 'Pedido online'} (${r.variant.color_name} / ${r.variant.size})`,
        created_at: new Date().toISOString()
      });
    }

    db.orders.unshift(order);
    db.order_items.push(...orderItems);
    writeLocalDb(db);
    return { ...order, items: orderItems };
  }

  // Modo Supabase
  const variantIds = Array.from(grouped.keys());
  const { data: variants, error: vErr } = await sb
    .from('product_variants')
    .select('*, products(*)')
    .in('id', variantIds);
  if (vErr) throw vErr;

  const resolvedItems = [];
  for (const [variantId, qty] of grouped.entries()) {
    const row = (variants || []).find((v) => v.id === variantId && v.active && v.products?.active);
    if (!row) throw new Error('Peça selecionada não está disponível.');
    if (Number(row.stock_qty) < qty) {
      throw new Error(`Estoque insuficiente para ${row.products.name} (${row.color_name} ${row.size}). Disponível: ${row.stock_qty}.`);
    }
    resolvedItems.push({ variant: row, product: row.products, qty });
  }

  // Baixa atomica via RPC com rollback se algum falhar por concorrencia
  const decremented = [];
  try {
    for (const r of resolvedItems) {
      const { error: decErr } = await sb.rpc('decrement_variant_stock', {
        p_variant_id: r.variant.id,
        p_qty: r.qty
      });
      if (decErr) throw decErr;
      decremented.push(r);
    }
  } catch (err) {
    for (const done of decremented) {
      await sb.rpc('increment_variant_stock', { p_variant_id: done.variant.id, p_qty: done.qty });
    }
    throw new Error(err.message || 'Estoque insuficiente no momento da confirmação.');
  }

  const subtotalCents = resolvedItems.reduce((sum, r) => sum + Number(r.product.price_cents) * r.qty, 0);
  const totalCents = Math.max(0, subtotalCents + shippingCents - discountCents);

  const orderRow = {
    id: orderId,
    order_number: orderNumber,
    channel,
    status: channel === 'balcao' ? 'entregue' : 'aguardando_pagamento',
    customer_name: customerName,
    customer_phone: String(payload.customer_phone || '').trim(),
    customer_email: String(payload.customer_email || '').trim(),
    customer_cpf: String(payload.customer_cpf || '').trim(),
    delivery_type: deliveryType,
    shipping_address: String(payload.shipping_address || '').trim(),
    shipping_cents: shippingCents,
    subtotal_cents: subtotalCents,
    discount_cents: discountCents,
    total_cents: totalCents,
    payment_method: String(payload.payment_method || (channel === 'balcao' ? 'pix_balcao' : 'mercadopago')).trim(),
    notes: String(payload.notes || '').trim()
  };

  const { data: insertedOrder, error: oErr } = await sb.from('orders').insert(orderRow).select().single();
  if (oErr) {
    for (const done of decremented) {
      await sb.rpc('increment_variant_stock', { p_variant_id: done.variant.id, p_qty: done.qty });
    }
    throw oErr;
  }

  const orderItemsPayload = resolvedItems.map((r) => ({
    order_id: insertedOrder.id,
    product_id: r.product.id,
    variant_id: r.variant.id,
    product_name: r.product.name,
    sku: r.variant.sku,
    color_name: r.variant.color_name,
    size: r.variant.size,
    qty: r.qty,
    unit_price_cents: Number(r.product.price_cents)
  }));

  const { data: insertedItems, error: iErr } = await sb.from('order_items').insert(orderItemsPayload).select();
  if (iErr) throw iErr;

  const movementsPayload = resolvedItems.map((r) => ({
    variant_id: r.variant.id,
    product_name: r.product.name,
    sku: r.variant.sku,
    delta: -r.qty,
    reason: channel === 'balcao' ? 'venda_balcao' : 'venda_online',
    reference_id: insertedOrder.order_number,
    notes: `${channel === 'balcao' ? 'Venda presencial' : 'Pedido online'} (${r.variant.color_name} / ${r.variant.size})`
  }));
  await sb.from('stock_movements').insert(movementsPayload);

  return { ...insertedOrder, items: insertedItems || [] };
}

export async function attachOrderPaymentMeta(orderId, { mp_preference_id, mp_payment_id, payment_method }) {
  const updates = {};
  if (mp_preference_id !== undefined) updates.mp_preference_id = mp_preference_id;
  if (mp_payment_id !== undefined) updates.mp_payment_id = mp_payment_id;
  if (payment_method !== undefined) updates.payment_method = payment_method;

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Pedido não encontrado.');
    Object.assign(order, updates);
    writeLocalDb(db);
    return getOrderById(orderId);
  }

  const { error } = await sb.from('orders').update(updates).eq('id', orderId);
  if (error) throw error;
  return getOrderById(orderId);
}

export async function listOrders({ status = '', channel = '' } = {}) {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    return db.orders
      .filter((o) => (!status || status === 'todos' ? true : o.status === status))
      .filter((o) => (!channel || channel === 'todos' ? true : o.channel === channel))
      .map((o) => ({
        ...o,
        items: db.order_items.filter((i) => i.order_id === o.id)
      }))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }

  let query = sb.from('orders').select('*, order_items(*)').order('created_at', { ascending: false });
  if (status && status !== 'todos') query = query.eq('status', status);
  if (channel && channel !== 'todos') query = query.eq('channel', channel);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []).map((o) => ({
    ...o,
    items: o.order_items || []
  }));
}

export async function getOrderById(id) {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const order = db.orders.find((o) => o.id === id || o.order_number === id);
    if (!order) return null;
    return {
      ...order,
      items: db.order_items.filter((i) => i.order_id === order.id)
    };
  }

  const { data, error } = await sb.from('orders').select('*, order_items(*)').eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { ...data, items: data.order_items || [] };
}

/**
 * Atualiza status do pedido. Ao cancelar um pedido que nao estava cancelado, estorna o estoque automaticamente.
 */
export async function updateOrderStatus(orderId, nextStatus, { mp_payment_id, payment_method } = {}) {
  const validStatuses = ['aguardando_pagamento', 'pago', 'separacao', 'pronto_retirada', 'enviado', 'entregue', 'cancelado'];
  if (!validStatuses.includes(nextStatus)) {
    throw new Error('Status de pedido inválido.');
  }

  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) throw new Error('Pedido não encontrado.');
    const prevStatus = order.status;
    order.status = nextStatus;
    if (mp_payment_id !== undefined) order.mp_payment_id = mp_payment_id;
    if (payment_method !== undefined) order.payment_method = payment_method;

    let restoredItems = 0;
    if (prevStatus !== 'cancelado' && nextStatus === 'cancelado') {
      const items = db.order_items.filter((i) => i.order_id === order.id);
      for (const item of items) {
        const variant = db.product_variants.find((v) => v.id === item.variant_id);
        if (variant) {
          variant.stock_qty = Number(variant.stock_qty) + Number(item.qty);
          restoredItems += Number(item.qty);
          db.stock_movements.unshift({
            id: crypto.randomUUID(),
            variant_id: variant.id,
            product_name: item.product_name,
            sku: item.sku,
            delta: Number(item.qty),
            reason: 'estorno_cancelamento',
            reference_id: order.order_number,
            notes: `Estorno automático por cancelamento do pedido ${order.order_number}`,
            created_at: new Date().toISOString()
          });
        }
      }
    }

    writeLocalDb(db);
    return { order: { ...order, items: db.order_items.filter((i) => i.order_id === order.id) }, restoredItems };
  }

  const current = await getOrderById(orderId);
  if (!current) throw new Error('Pedido não encontrado.');

  const updates = { status: nextStatus };
  if (mp_payment_id !== undefined) updates.mp_payment_id = mp_payment_id;
  if (payment_method !== undefined) updates.payment_method = payment_method;

  const { error: uErr } = await sb.from('orders').update(updates).eq('id', orderId);
  if (uErr) throw uErr;

  let restoredItems = 0;
  if (current.status !== 'cancelado' && nextStatus === 'cancelado') {
    for (const item of current.items) {
      await sb.rpc('increment_variant_stock', { p_variant_id: item.variant_id, p_qty: item.qty });
      restoredItems += Number(item.qty);
      await sb.from('stock_movements').insert({
        variant_id: item.variant_id,
        product_name: item.product_name,
        sku: item.sku,
        delta: Number(item.qty),
        reason: 'estorno_cancelamento',
        reference_id: current.order_number,
        notes: `Estorno automático por cancelamento do pedido ${current.order_number}`
      });
    }
  }

  const updated = await getOrderById(orderId);
  return { order: updated, restoredItems };
}

export async function listStockMovements(limit = 40) {
  const sb = getSupabaseClient();
  if (!sb) {
    const db = readLocalDb();
    return db.stock_movements
      .slice()
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, limit);
  }

  const { data, error } = await sb
    .from('stock_movements')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export async function getDashboardSummary() {
  const [products, orders, movements] = await Promise.all([
    listProducts({ includeInactive: true }),
    listOrders(),
    listStockMovements(25)
  ]);

  const now = new Date();
  const todayKey = now.toISOString().slice(0, 10);
  const monthKey = now.toISOString().slice(0, 7);

  const activeOrders = orders.filter((o) => o.status !== 'cancelado');
  const paidOrders = activeOrders.filter((o) => o.status !== 'aguardando_pagamento');

  const salesTodayCents = paidOrders
    .filter((o) => String(o.created_at).slice(0, 10) === todayKey)
    .reduce((sum, o) => sum + Number(o.total_cents || 0), 0);

  const salesMonthCents = paidOrders
    .filter((o) => String(o.created_at).slice(0, 7) === monthKey)
    .reduce((sum, o) => sum + Number(o.total_cents || 0), 0);

  const pendingOnlineCount = orders.filter(
    (o) => o.channel === 'online' && ['aguardando_pagamento', 'pago', 'separacao', 'pronto_retirada'].includes(o.status)
  ).length;

  const lowStockAlerts = [];
  let totalPhysicalUnits = 0;
  for (const prod of products) {
    for (const variant of prod.variants) {
      totalPhysicalUnits += Number(variant.stock_qty || 0);
      if (variant.active !== false && Number(variant.stock_qty) <= Number(variant.min_stock_qty || 3)) {
        lowStockAlerts.push({
          variant_id: variant.id,
          product_id: prod.id,
          product_name: prod.name,
          sku: variant.sku,
          color_name: variant.color_name,
          size: variant.size,
          stock_qty: Number(variant.stock_qty),
          min_stock_qty: Number(variant.min_stock_qty || 3)
        });
      }
    }
  }

  return {
    sales_today_cents: salesTodayCents,
    sales_month_cents: salesMonthCents,
    pending_online_count: pendingOnlineCount,
    total_orders_count: orders.length,
    total_physical_units: totalPhysicalUnits,
    low_stock_alerts: lowStockAlerts.sort((a, b) => a.stock_qty - b.stock_qty),
    recent_movements: movements
  };
}
