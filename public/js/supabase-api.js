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
    if (p.startsWith('/api/admin/') || p.startsWith('/api/orders')) {
      throw new Error('not implemented: admin routes (T4)');
    }
    // ==================================================================
    // END ADMIN ROUTES (T4)
    // ==================================================================

    return jsonResp(404, { error: 'Rota não disponível.' });
  } catch (err) {
    return jsonResp(500, { error: err.message || 'Erro inesperado.' });
  }
}
