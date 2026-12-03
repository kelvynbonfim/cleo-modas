// Adaptador Supabase: implementa as mesmas rotas de apiRequest() do demo-api.js,
// com as mesmas formas de resposta. Só é carregado quando config.js está preenchido.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const STORE_NAME = 'Cléo Modas';
const WHATSAPP_PHONE = '5511969300591';

let supabasePromise = null;

/** Singleton do cliente supabase-js (carregado do CDN sob demanda). T4 reutiliza para auth e admin. */
export function getSupabase() {
  if (!supabasePromise) {
    supabasePromise = import('https://esm.sh/@supabase/supabase-js@2').then(({ createClient }) =>
      createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    );
  }
  return supabasePromise;
}

export function jsonResp(status, data) {
  return { ok: status >= 200 && status < 300, status, json: async () => data };
}

function functionsUrl(name, query = '') {
  return `${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/${name}${query}`;
}

async function callFunction(name, { method = 'POST', body, query = '' } = {}) {
  try {
    const res = await fetch(functionsUrl(name, query), {
      method,
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    let data = {};
    try {
      data = await res.json();
    } catch {
      data = {};
    }
    return jsonResp(res.status, data);
  } catch {
    return jsonResp(502, { error: 'Sem conexão com o servidor. Tente de novo em instantes.' });
  }
}

function hydrateProduct(row) {
  const variants = (row.product_variants || [])
    .filter((v) => v.active !== false)
    .map((v) => ({ ...v, stock_qty: Number(v.stock_qty || 0), min_stock_qty: Number(v.min_stock_qty || 0) }));
  const { product_variants, ...fields } = row;
  return {
    ...fields,
    price_cents: Number(row.price_cents),
    installments: Number(row.installments || 4),
    total_stock: variants.reduce((s, v) => s + v.stock_qty, 0),
    variants
  };
}

async function listProducts() {
  const sb = await getSupabase();
  const { data, error } = await sb
    .from('products')
    .select('*, product_variants(*)')
    .eq('active', true)
    .order('created_at', { ascending: true });
  if (error) throw new Error(error.message);
  return (data || []).map(hydrateProduct);
}

export async function handleSupabaseRequest(apiPath, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const url = new URL(apiPath, 'https://cleo.local');
  const p = url.pathname;
  let body = {};
  try {
    body = options.body ? JSON.parse(options.body) : {};
  } catch {
    body = {};
  }

  try {
    // ---- ROTAS PÚBLICAS DA LOJA ----
    if (p === '/api/config/status' && method === 'GET') {
      return jsonResp(200, {
        storage_mode: 'supabase',
        mercadopago_configured: true,
        store_name: STORE_NAME,
        whatsapp_phone: WHATSAPP_PHONE,
        shipping_flat_cents: 0
      });
    }

    if (p === '/api/products' && method === 'GET') {
      return jsonResp(200, { products: await listProducts() });
    }

    const prodMatch = p.match(/^\/api\/products\/([^/]+)$/);
    if (prodMatch && method === 'GET') {
      const key = decodeURIComponent(prodMatch[1]);
      const found = (await listProducts()).find((pr) => pr.id === key || pr.slug === key);
      if (!found) return jsonResp(404, { error: 'Peça não encontrada.' });
      return jsonResp(200, { product: found });
    }

    if (p === '/api/shipping-quote' && method === 'POST') {
      return callFunction('shipping-quote', { body });
    }

    if (p === '/api/checkout' && method === 'POST') {
      return callFunction('checkout', { body });
    }

    if (p === '/api/order-status' && method === 'GET') {
      const token = url.searchParams.get('token') || '';
      return callFunction('order-status', { method: 'GET', query: `?token=${encodeURIComponent(token)}` });
    }

    // Simulação de pagamento (só funciona se a function tiver SIMULATION_ENABLED=true)
    if (p === '/api/simulate-payment' && method === 'GET') {
      const token = url.searchParams.get('token') || '';
      const result = url.searchParams.get('result') === 'reject' ? 'reject' : 'approve';
      return callFunction('mp-webhook', {
        method: 'GET',
        query: `?simulate=1&token=${encodeURIComponent(token)}&result=${result}`
      });
    }

    // ==================================================================
    // ADMIN ROUTES (T4)
    // Rotas /api/admin/* e /api/orders* ficam aqui. T4 implementa com
    // getSupabase() (Auth por e-mail/senha + RLS is_admin()).
    // ==================================================================
    if (p.startsWith('/api/admin/')) {
      return await handleAdminRoute(p, method, body, url);
    }
    // ==================================================================
    // END ADMIN ROUTES (T4)
    // ==================================================================

    return jsonResp(404, { error: 'Rota não disponível.' });
  } catch (err) {
    return jsonResp(500, { error: err.message || 'Erro inesperado.' });
  }
}

// ======================================================================
// ADMIN HELPERS (T4): tudo roda com a sessão do admin logado; o RLS (is_admin()) autoriza.
// ======================================================================
const PAID_STATUSES = ['pago', 'separacao', 'pronto_retirada', 'enviado', 'entregue'];
const OPEN_STATUSES = ['pago', 'separacao', 'pronto_retirada', 'enviado', 'pago_sem_estoque'];
const STOCK_BACK_STATUSES = ['aguardando_pagamento', 'pago', 'separacao', 'pronto_retirada'];
const PRODUCT_FIELDS = ['name', 'brand', 'category', 'description', 'price_cents', 'weight_g', 'image_url', 'images', 'active', 'featured'];
const VARIANT_FIELDS = ['color_name', 'color_hex', 'size', 'min_stock_qty', 'active'];

function ok(res) {
  if (res.error) throw new Error(res.error.message || 'Erro na operação.');
  return res.data;
}

function slugify(text) {
  return String(text || 'peca')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'peca';
}

function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (obj[k] !== undefined) out[k] = obj[k];
  return out;
}

function adminProduct(row) {
  const variants = (row.product_variants || [])
    .map((v) => ({ ...v, stock_qty: Number(v.stock_qty || 0), min_stock_qty: Number(v.min_stock_qty || 0) }))
    .sort((a, b) => String(a.color_name).localeCompare(String(b.color_name)) || String(a.size).localeCompare(String(b.size), 'pt-BR', { numeric: true }));
  const { product_variants, ...fields } = row;
  return {
    ...fields,
    images: fields.images || [],
    price_cents: Number(row.price_cents),
    weight_g: Number(row.weight_g || 300),
    total_stock: variants.filter((v) => v.active !== false).reduce((s, v) => s + v.stock_qty, 0),
    variants
  };
}

async function handleAdminRoute(p, method, body, url) {
  const sb = await getSupabase();

  // ---- login / sessão ----
  if (p === '/api/admin/login' && method === 'POST') {
    const { data, error } = await sb.auth.signInWithPassword({
      email: String(body.email || '').trim(),
      password: String(body.password || '')
    });
    if (error) return jsonResp(401, { error: 'E-mail ou senha incorretos.' });
    const adm = await sb.rpc('is_admin');
    if (adm.error || adm.data !== true) {
      await sb.auth.signOut();
      return jsonResp(403, { error: 'Sem permissão: este usuário não é administrador da loja.' });
    }
    return jsonResp(200, { token: data.session.access_token, email: data.user.email, user_id: data.user.id });
  }

  if (p === '/api/admin/session' && method === 'GET') {
    const { data } = await sb.auth.getSession();
    if (!data.session) return jsonResp(401, { error: 'Sessão expirada. Entre novamente.' });
    const adm = await sb.rpc('is_admin');
    if (adm.error || adm.data !== true) {
      await sb.auth.signOut();
      return jsonResp(403, { error: 'Sem permissão: este usuário não é administrador da loja.' });
    }
    return jsonResp(200, { email: data.session.user.email, user_id: data.session.user.id });
  }

  if (p === '/api/admin/logout' && method === 'POST') {
    await sb.auth.signOut();
    return jsonResp(200, { ok: true });
  }

  const { data: sessionData } = await sb.auth.getSession();
  const session = sessionData.session;
  if (!session) return jsonResp(401, { error: 'Sessão expirada. Entre novamente.' });

  // ---- painel ----
  if (p === '/api/admin/dashboard' && method === 'GET') {
    const [prodRes, ordRes, movRes] = await Promise.all([
      sb.from('products').select('id, name, active, product_variants(id, sku, color_name, size, stock_qty, min_stock_qty, active)'),
      sb.from('orders').select('channel, status, total_cents, created_at').gte('created_at', new Date(Date.now() - 62 * 864e5).toISOString()),
      sb.from('stock_movements').select('*').order('created_at', { ascending: false }).limit(25)
    ]);
    const products = ok(prodRes);
    const orders = ok(ordRes);
    const lowAlerts = [];
    let totalUnits = 0;
    for (const pr of products) {
      if (pr.active === false) continue;
      for (const v of pr.product_variants || []) {
        if (v.active === false) continue;
        totalUnits += Number(v.stock_qty);
        if (v.stock_qty <= v.min_stock_qty) {
          lowAlerts.push({
            variant_id: v.id, product_id: pr.id, product_name: pr.name, sku: v.sku,
            color_name: v.color_name, size: v.size, stock_qty: v.stock_qty, min_stock_qty: v.min_stock_qty
          });
        }
      }
    }
    const nowD = new Date();
    const today = new Date(nowD.getTime() - nowD.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    const month = today.slice(0, 7);
    const localDay = (iso) => {
      const d = new Date(iso);
      return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    };
    const paid = orders.filter((o) => PAID_STATUSES.includes(o.status));
    return jsonResp(200, {
      storage_mode: 'supabase',
      mercadopago_configured: true,
      sales_today_cents: paid.filter((o) => localDay(o.created_at) === today).reduce((s, o) => s + o.total_cents, 0),
      sales_month_cents: paid.filter((o) => localDay(o.created_at).slice(0, 7) === month).reduce((s, o) => s + o.total_cents, 0),
      pending_online_count: orders.filter((o) => o.channel === 'online' && OPEN_STATUSES.includes(o.status)).length,
      total_physical_units: totalUnits,
      low_stock_alerts: lowAlerts,
      recent_movements: ok(movRes)
    });
  }

  // ---- produtos ----
  if (p === '/api/admin/products' && method === 'GET') {
    const rows = ok(await sb.from('products').select('*, product_variants(*)').order('created_at', { ascending: false }));
    return jsonResp(200, { products: rows.map(adminProduct) });
  }

  if (p === '/api/admin/products' && method === 'POST') {
    const slug = body.slug ? slugify(body.slug) : `${slugify(body.name)}-${Math.random().toString(36).slice(2, 6)}`;
    const prodRow = {
      slug,
      name: String(body.name || '').trim(),
      brand: body.brand || 'Cléo Modas',
      category: body.category || 'Feminino',
      description: body.description || '',
      price_cents: Number(body.price_cents || 0),
      weight_g: Number(body.weight_g || 300),
      image_url: body.image_url,
      images: Array.isArray(body.images) ? body.images : [],
      featured: body.featured !== false,
      active: true
    };
    if (!prodRow.name || !prodRow.image_url) return jsonResp(400, { error: 'Informe nome e foto da peça.' });
    const product = ok(await sb.from('products').insert(prodRow).select().single());
    const variants = (body.variants || []).map((v) => ({
      product_id: product.id,
      sku: String(v.sku).toUpperCase(),
      color_name: v.color_name,
      color_hex: v.color_hex || '#8C5A3C',
      size: v.size,
      stock_qty: Number(v.stock_qty || 0),
      min_stock_qty: Number(v.min_stock_qty ?? 2),
      active: true
    }));
    let created = [];
    if (variants.length) {
      const vr = await sb.from('product_variants').insert(variants).select();
      if (vr.error) {
        await sb.from('products').delete().eq('id', product.id);
        throw new Error(vr.error.message);
      }
      created = vr.data;
      const moves = created
        .filter((v) => v.stock_qty > 0)
        .map((v) => ({ variant_id: v.id, product_name: product.name, sku: v.sku, delta: v.stock_qty, reason: 'reposicao', reference_id: '', notes: 'Estoque inicial do cadastro' }));
      if (moves.length) await sb.from('stock_movements').insert(moves);
    }
    return jsonResp(201, { product: adminProduct({ ...product, product_variants: created }) });
  }

  const prodPatch = p.match(/^\/api\/admin\/products\/([^/]+)$/);
  if (prodPatch && method === 'PATCH') {
    const patch = pick(body, PRODUCT_FIELDS);
    const row = ok(await sb.from('products').update(patch).eq('id', prodPatch[1]).select('*, product_variants(*)').single());
    return jsonResp(200, { product: adminProduct(row) });
  }

  const addVar = p.match(/^\/api\/admin\/products\/([^/]+)\/variants$/);
  if (addVar && method === 'POST') {
    const row = {
      product_id: addVar[1],
      sku: String(body.sku || '').toUpperCase(),
      color_name: body.color_name || 'Única',
      color_hex: body.color_hex || '#8C5A3C',
      size: body.size || 'U',
      stock_qty: Number(body.stock_qty || 0),
      min_stock_qty: Number(body.min_stock_qty ?? 2),
      active: true
    };
    const v = ok(await sb.from('product_variants').insert(row).select().single());
    if (v.stock_qty > 0) {
      const pr = ok(await sb.from('products').select('name').eq('id', v.product_id).single());
      await sb.from('stock_movements').insert({ variant_id: v.id, product_name: pr.name, sku: v.sku, delta: v.stock_qty, reason: 'reposicao', reference_id: '', notes: 'Estoque inicial da variação' });
    }
    return jsonResp(201, { variant: v });
  }

  const varPatch = p.match(/^\/api\/admin\/variants\/([^/]+)$/);
  if (varPatch && method === 'PATCH') {
    const v = ok(await sb.from('product_variants').update(pick(body, VARIANT_FIELDS)).eq('id', varPatch[1]).select().single());
    return jsonResp(200, { variant: v });
  }

  const stockMatch = p.match(/^\/api\/admin\/variants\/([^/]+)\/stock$/);
  if (stockMatch && method === 'POST') {
    const v = ok(await sb.rpc('adjust_stock', {
      p_variant_id: stockMatch[1],
      p_delta: Number(body.delta),
      p_reason: body.reason || 'ajuste_manual',
      p_notes: body.notes || ''
    }));
    return jsonResp(200, { variant: v });
  }

  const saleMatch = p.match(/^\/api\/admin\/variants\/([^/]+)\/counter-sale$/);
  if (saleMatch && method === 'POST') {
    const v = ok(await sb.rpc('register_counter_sale', { p_variant_id: saleMatch[1], p_qty: Number(body.qty || 1) }));
    return jsonResp(200, { variant: v });
  }

  // ---- fotos: o navegador já redimensionou (webp); aqui só sobe para o bucket 'produtos' ----
  if (p === '/api/admin/upload-image' && method === 'POST') {
    const dataUrl = String(body.dataUrl || '');
    if (!dataUrl.startsWith('data:image/')) return jsonResp(400, { error: 'Imagem inválida.' });
    const blob = await (await fetch(dataUrl)).blob();
    const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg';
    const path = `${slugify(body.slug || 'peca')}/${Date.now()}.${ext}`;
    const up = await sb.storage.from('produtos').upload(path, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false });
    if (up.error) throw new Error(up.error.message);
    const { data } = sb.storage.from('produtos').getPublicUrl(path);
    return jsonResp(201, { image_url: data.publicUrl });
  }

  // ---- PDV: uma chamada register_counter_sale por linha (não cria pedido nem guarda pagamento/desconto) ----
  if (p === '/api/admin/pos-sale' && method === 'POST') {
    let units = 0;
    for (const it of body.items || []) {
      ok(await sb.rpc('register_counter_sale', { p_variant_id: it.variant_id, p_qty: Number(it.qty) }));
      units += Number(it.qty);
    }
    return jsonResp(201, { order: { order_number: 'Balcão', units } });
  }

  // ---- pedidos ----
  if (p === '/api/admin/orders' && method === 'GET') {
    const rows = ok(await sb.from('orders').select('*, order_items(*)').order('created_at', { ascending: false }).limit(300));
    return jsonResp(200, { orders: rows.map(({ order_items, ...o }) => ({ ...o, items: order_items || [] })) });
  }

  const statusMatch = p.match(/^\/api\/admin\/orders\/([^/]+)\/status$/);
  if (statusMatch && method === 'PATCH') {
    const id = statusMatch[1];
    if (body.status === 'cancelado') {
      const before = ok(await sb.from('orders').select('status, order_items(qty)').eq('id', id).single());
      const order = ok(await sb.rpc('cancel_order', { p_order_id: id, p_notes: body.notes || '' }));
      const restored = STOCK_BACK_STATUSES.includes(before.status) ? (before.order_items || []).reduce((s, i) => s + i.qty, 0) : 0;
      return jsonResp(200, { order, restoredItems: restored });
    }
    const patch = { status: body.status };
    if (body.tracking_code !== undefined) patch.tracking_code = String(body.tracking_code).trim();
    const order = ok(await sb.from('orders').update(patch).eq('id', id).select().single());
    return jsonResp(200, { order, restoredItems: 0 });
  }

  // ---- push ----
  if (p === '/api/admin/push-subscription' && method === 'POST') {
    ok(await sb.from('push_subscriptions').upsert(
      { user_id: session.user.id, endpoint: body.endpoint, p256dh: body.p256dh, auth: body.auth },
      { onConflict: 'endpoint' }
    ));
    return jsonResp(201, { ok: true });
  }

  return jsonResp(404, { error: 'Rota não disponível.' });
}
