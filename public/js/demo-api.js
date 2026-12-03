import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const CLOUD_DB_KEY = 'cleo_modas_cloud_db_v1';
const DEMO_SESSION_KEY = 'cleo_admin_demo_session';

const INITIAL_PRODUCTS = [
  {
    id: 'prod-blusinha-colete',
    slug: 'blusinha-colete-importado',
    name: 'Blusinha Colete Tecido Importado',
    brand: 'Cléo Seleção',
    category: 'Feminino',
    description:
      'Colete feminino em tecido importado com decote V e quatro botões frontais. Caimento estruturado disponível em 6 cores.',
    price_cents: 6750,
    installments: 4,
    image_url: './assets/real/look-colete-marrom.jpg',
    featured: true,
    active: true,
    created_at: '2026-10-01T10:00:00.000Z',
    variants: [
      { id: 'var-col-mar-p', sku: 'CM-COL-MAR-P', color_name: 'Marrom', color_hex: '#5A3825', size: 'P', stock_qty: 5, min_stock_qty: 2, active: true },
      { id: 'var-col-mar-m', sku: 'CM-COL-MAR-M', color_name: 'Marrom', color_hex: '#5A3825', size: 'M', stock_qty: 7, min_stock_qty: 2, active: true },
      { id: 'var-col-mar-g', sku: 'CM-COL-MAR-G', color_name: 'Marrom', color_hex: '#5A3825', size: 'G', stock_qty: 4, min_stock_qty: 2, active: true },
      { id: 'var-col-prt-m', sku: 'CM-COL-PRT-M', color_name: 'Preta', color_hex: '#24201E', size: 'M', stock_qty: 6, min_stock_qty: 2, active: true },
      { id: 'var-col-prt-g', sku: 'CM-COL-PRT-G', color_name: 'Preta', color_hex: '#24201E', size: 'G', stock_qty: 4, min_stock_qty: 2, active: true },
      { id: 'var-col-azl-m', sku: 'CM-COL-AZL-M', color_name: 'Azul Clara', color_hex: '#9BBAD1', size: 'M', stock_qty: 3, min_stock_qty: 2, active: true },
      { id: 'var-col-ama-p', sku: 'CM-COL-AMA-P', color_name: 'Amarela Clara', color_hex: '#EFE0A8', size: 'P', stock_qty: 3, min_stock_qty: 2, active: true },
      { id: 'var-col-beg-m', sku: 'CM-COL-BEG-M', color_name: 'Bege', color_hex: '#D8C3A5', size: 'M', stock_qty: 5, min_stock_qty: 2, active: true },
      { id: 'var-col-cre-gg', sku: 'CM-COL-CRE-GG', color_name: 'Creme', color_hex: '#F4EDE1', size: 'GG', stock_qty: 2, min_stock_qty: 2, active: true }
    ]
  },
  {
    id: 'prod-conjunto-plush',
    slug: 'conjunto-feminino-plush',
    name: 'Conjunto Feminino Plush',
    brand: 'Cléo Conforto',
    category: 'Feminino',
    description:
      'Conjunto feminino em plush macio composto por casaco com capuz, zíper frontal e calça confortável.',
    price_cents: 22790,
    installments: 4,
    image_url: './assets/real/look-plush-preto.jpg',
    featured: true,
    active: true,
    created_at: '2026-10-02T10:00:00.000Z',
    variants: [
      { id: 'var-plu-prt-p', sku: 'CM-PLU-PRT-P', color_name: 'Preto', color_hex: '#23201F', size: 'P', stock_qty: 4, min_stock_qty: 2, active: true },
      { id: 'var-plu-prt-m', sku: 'CM-PLU-PRT-M', color_name: 'Preto', color_hex: '#23201F', size: 'M', stock_qty: 6, min_stock_qty: 2, active: true },
      { id: 'var-plu-prt-g', sku: 'CM-PLU-PRT-G', color_name: 'Preto', color_hex: '#23201F', size: 'G', stock_qty: 4, min_stock_qty: 2, active: true },
      { id: 'var-plu-ros-m', sku: 'CM-PLU-ROS-M', color_name: 'Rosa', color_hex: '#D48FA0', size: 'M', stock_qty: 3, min_stock_qty: 2, active: true },
      { id: 'var-plu-ros-gg', sku: 'CM-PLU-ROS-GG', color_name: 'Rosa', color_hex: '#D48FA0', size: 'GG', stock_qty: 2, min_stock_qty: 2, active: true }
    ]
  },
  {
    id: 'prod-calca-moletom',
    slug: 'calca-moletom-wide-leg',
    name: 'Calça Moletom Wide Leg Flanelada',
    brand: 'Cléo Casual',
    category: 'Feminino',
    description:
      'Calça de moletom wide leg flanelada com cós anatômico, bolsos laterais e caimento amplo do P ao GG.',
    price_cents: 10690,
    installments: 4,
    image_url: './assets/real/look-wideleg-preta.jpg',
    featured: true,
    active: true,
    created_at: '2026-10-03T10:00:00.000Z',
    variants: [
      { id: 'var-mol-prt-p', sku: 'CM-MOL-PRT-P', color_name: 'Preta', color_hex: '#23201F', size: 'P', stock_qty: 4, min_stock_qty: 2, active: true },
      { id: 'var-mol-prt-m', sku: 'CM-MOL-PRT-M', color_name: 'Preta', color_hex: '#23201F', size: 'M', stock_qty: 6, min_stock_qty: 2, active: true },
      { id: 'var-mol-prt-g', sku: 'CM-MOL-PRT-G', color_name: 'Preta', color_hex: '#23201F', size: 'G', stock_qty: 5, min_stock_qty: 2, active: true },
      { id: 'var-mol-ter-m', sku: 'CM-MOL-TER-M', color_name: 'Terracota', color_hex: '#A4573D', size: 'M', stock_qty: 4, min_stock_qty: 2, active: true },
      { id: 'var-mol-ter-gg', sku: 'CM-MOL-TER-GG', color_name: 'Terracota', color_hex: '#A4573D', size: 'GG', stock_qty: 3, min_stock_qty: 2, active: true }
    ]
  },
  {
    id: 'prod-polo-algodao',
    slug: 'camiseta-polo-algodao',
    name: 'Camiseta Masculina Pólo Algodão',
    brand: 'Cléo Masculino',
    category: 'Masculino',
    description:
      'Camiseta pólo masculina manga longa em algodão macio. Grade do P ao GG nas cores marrom, preta e azul-marinho.',
    price_cents: 9750,
    installments: 4,
    image_url: './assets/real/look-polo-algodao.jpg',
    featured: true,
    active: true,
    created_at: '2026-10-04T10:00:00.000Z',
    variants: [
      { id: 'var-pal-mar-p', sku: 'CM-PAL-MAR-P', color_name: 'Marrom', color_hex: '#6B3D2E', size: 'P', stock_qty: 4, min_stock_qty: 2, active: true },
      { id: 'var-pal-mar-m', sku: 'CM-PAL-MAR-M', color_name: 'Marrom', color_hex: '#6B3D2E', size: 'M', stock_qty: 6, min_stock_qty: 2, active: true },
      { id: 'var-pal-mar-g', sku: 'CM-PAL-MAR-G', color_name: 'Marrom', color_hex: '#6B3D2E', size: 'G', stock_qty: 5, min_stock_qty: 2, active: true },
      { id: 'var-pal-prt-m', sku: 'CM-PAL-PRT-M', color_name: 'Preta', color_hex: '#22201F', size: 'M', stock_qty: 5, min_stock_qty: 2, active: true },
      { id: 'var-pal-mrn-gg', sku: 'CM-PAL-MRN-GG', color_name: 'Azul Marinho', color_hex: '#24344D', size: 'GG', stock_qty: 3, min_stock_qty: 2, active: true }
    ]
  },
  {
    id: 'prod-calca-sarja',
    slug: 'calca-sarja-bolso-faca',
    name: 'Calça Sarja Bolso Faca',
    brand: 'Cléo Masculino',
    category: 'Masculino',
    description:
      'Calça masculina em sarja com bolso faca e numeração ampla do 38 ao 54 em cinco cores clássicas.',
    price_cents: 16800,
    installments: 4,
    image_url: './assets/real/look-polo-sarja.jpg',
    featured: true,
    active: true,
    created_at: '2026-10-05T10:00:00.000Z',
    variants: [
      { id: 'var-srj-prt-40', sku: 'CM-SRJ-PRT-40', color_name: 'Preta', color_hex: '#242120', size: '40', stock_qty: 4, min_stock_qty: 2, active: true },
      { id: 'var-srj-prt-42', sku: 'CM-SRJ-PRT-42', color_name: 'Preta', color_hex: '#242120', size: '42', stock_qty: 6, min_stock_qty: 2, active: true },
      { id: 'var-srj-beg-44', sku: 'CM-SRJ-BEG-44', color_name: 'Bege', color_hex: '#CBB799', size: '44', stock_qty: 5, min_stock_qty: 2, active: true },
      { id: 'var-srj-cnz-46', sku: 'CM-SRJ-CNZ-46', color_name: 'Cinza Chumbo', color_hex: '#4A4E52', size: '46', stock_qty: 4, min_stock_qty: 2, active: true },
      { id: 'var-srj-mus-48', sku: 'CM-SRJ-MUS-48', color_name: 'Verde Musgo', color_hex: '#4A5643', size: '48', stock_qty: 3, min_stock_qty: 2, active: true },
      { id: 'var-srj-mrn-52', sku: 'CM-SRJ-MRN-52', color_name: 'Azul Marinho', color_hex: '#24344D', size: '52', stock_qty: 3, min_stock_qty: 2, active: true }
    ]
  },
  {
    id: 'prod-jaqueta-diametro',
    slug: 'jaqueta-masculina-diametro',
    name: 'Jaqueta Masculina Diâmetro',
    brand: 'Diâmetro',
    category: 'Masculino',
    description:
      'Jaqueta masculina puffer Diâmetro com gola alta, zíper frontal e acabamento térmico para dias frios.',
    price_cents: 27990,
    installments: 4,
    image_url: './assets/real/look-jaqueta-diametro.jpg',
    featured: true,
    active: true,
    created_at: '2026-10-06T10:00:00.000Z',
    variants: [
      { id: 'var-jaq-prt-p', sku: 'CM-JAQ-PRT-P', color_name: 'Preta', color_hex: '#22201F', size: 'P', stock_qty: 3, min_stock_qty: 2, active: true },
      { id: 'var-jaq-prt-m', sku: 'CM-JAQ-PRT-M', color_name: 'Preta', color_hex: '#22201F', size: 'M', stock_qty: 5, min_stock_qty: 2, active: true },
      { id: 'var-jaq-prt-g', sku: 'CM-JAQ-PRT-G', color_name: 'Preta', color_hex: '#22201F', size: 'G', stock_qty: 4, min_stock_qty: 2, active: true },
      { id: 'var-jaq-prt-gg', sku: 'CM-JAQ-PRT-GG', color_name: 'Preta', color_hex: '#22201F', size: 'GG', stock_qty: 2, min_stock_qty: 2, active: true }
    ]
  },
  {
    id: 'prod-polo-village',
    slug: 'camisa-polo-village',
    name: 'Camisa Polo Piquê Village',
    brand: 'Village',
    category: 'Plus Size',
    description:
      'Camisa polo em malha piquê com gola estruturada e opções tradicionais e plus size.',
    price_cents: 9750,
    installments: 4,
    image_url: './assets/prod-polo-village.jpg',
    featured: false,
    active: true,
    created_at: '2026-10-07T10:00:00.000Z',
    variants: [
      { id: 'var-pol-mrn-g1', sku: 'CM-POL-MRN-G1', color_name: 'Marinho', color_hex: '#24344D', size: 'G1', stock_qty: 4, min_stock_qty: 2, active: true },
      { id: 'var-pol-mrn-g2', sku: 'CM-POL-MRN-G2', color_name: 'Marinho', color_hex: '#24344D', size: 'G2', stock_qty: 6, min_stock_qty: 2, active: true },
      { id: 'var-pol-off-g3', sku: 'CM-POL-OFF-G3', color_name: 'Off-White', color_hex: '#EFE9DF', size: 'G3', stock_qty: 3, min_stock_qty: 2, active: true },
      { id: 'var-pol-caf-g4', sku: 'CM-POL-CAF-G4', color_name: 'Café', color_hex: '#4A3020', size: 'G4', stock_qty: 2, min_stock_qty: 2, active: true }
    ]
  },
  {
    id: 'prod-bota-camin',
    slug: 'bota-infantil-camin',
    name: 'Bota Infantil Feminina Camin',
    brand: 'Camin',
    category: 'Infantil & Bebê',
    description:
      'Bota infantil feminina marca Camin com zíper lateral, palmilha macia e solado antiderrapante do 21 ao 27.',
    price_cents: 11490,
    installments: 4,
    image_url: './assets/prod-bota-camin.svg',
    featured: true,
    active: true,
    created_at: '2026-10-08T10:00:00.000Z',
    variants: [
      { id: 'var-bot-car-21', sku: 'CM-BOT-CAR-21', color_name: 'Caramelo', color_hex: '#B67B52', size: '21', stock_qty: 3, min_stock_qty: 2, active: true },
      { id: 'var-bot-car-23', sku: 'CM-BOT-CAR-23', color_name: 'Caramelo', color_hex: '#B67B52', size: '23', stock_qty: 4, min_stock_qty: 2, active: true },
      { id: 'var-bot-car-25', sku: 'CM-BOT-CAR-25', color_name: 'Caramelo', color_hex: '#B67B52', size: '25', stock_qty: 3, min_stock_qty: 2, active: true },
      { id: 'var-bot-off-24', sku: 'CM-BOT-OFF-24', color_name: 'Off-White', color_hex: '#EFE8DC', size: '24', stock_qty: 2, min_stock_qty: 2, active: true },
      { id: 'var-bot-off-27', sku: 'CM-BOT-OFF-27', color_name: 'Off-White', color_hex: '#EFE8DC', size: '27', stock_qty: 3, min_stock_qty: 2, active: true }
    ]
  }
];

const INITIAL_MOVEMENTS = [
  {
    id: 'mov-init-1',
    variant_id: 'var-col-mar-m',
    product_name: 'Blusinha Colete Tecido Importado',
    sku: 'CM-COL-MAR-M',
    delta: 7,
    reason: 'reposicao',
    reference_id: 'VITRINE-INICIAL',
    notes: 'Estoque inicial para demonstração online',
    created_at: '2026-12-01T09:00:00.000Z'
  },
  {
    id: 'mov-init-2',
    variant_id: 'var-plu-prt-m',
    product_name: 'Conjunto Feminino Plush',
    sku: 'CM-PLU-PRT-M',
    delta: 6,
    reason: 'reposicao',
    reference_id: 'VITRINE-INICIAL',
    notes: 'Estoque inicial para demonstração online',
    created_at: '2026-12-01T09:15:00.000Z'
  },
  {
    id: 'mov-init-3',
    variant_id: 'var-jaq-prt-gg',
    product_name: 'Jaqueta Masculina Diâmetro',
    sku: 'CM-JAQ-PRT-GG',
    delta: 2,
    reason: 'reposicao',
    reference_id: 'VITRINE-INICIAL',
    notes: 'Estoque inicial para demonstração online',
    created_at: '2026-12-01T09:30:00.000Z'
  }
];

export function normalizeAssetUrl(url) {
  const s = String(url || '').trim();
  if (!s) return './assets/real/look-colete-marrom.jpg';
  if (s.startsWith('/assets/')) return `.${s}`;
  return s;
}

function makeUuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function loadCloudDb() {
  try {
    const raw = localStorage.getItem(CLOUD_DB_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // fallback abaixo
  }
  const products = [];
  const variants = [];
  for (const prod of INITIAL_PRODUCTS) {
    const { variants: vs, ...fields } = prod;
    products.push(fields);
    for (const v of vs) variants.push({ ...v, product_id: prod.id });
  }
  const db = {
    products,
    product_variants: variants,
    orders: [],
    order_items: [],
    stock_movements: [...INITIAL_MOVEMENTS]
  };
  saveCloudDb(db);
  return db;
}

function saveCloudDb(db) {
  localStorage.setItem(CLOUD_DB_KEY, JSON.stringify(db));
}

function hydrateCloudProducts(db, { includeInactive = false } = {}) {
  return db.products
    .filter((p) => (includeInactive ? true : p.active !== false))
    .map((p) => {
      const variants = db.product_variants
        .filter((v) => v.product_id === p.id && (includeInactive ? true : v.active !== false))
        .map((v) => ({ ...v, stock_qty: Number(v.stock_qty || 0), min_stock_qty: Number(v.min_stock_qty || 0) }));
      return {
        ...p,
        image_url: normalizeAssetUrl(p.image_url),
        price_cents: Number(p.price_cents),
        installments: Number(p.installments || 4),
        total_stock: variants.reduce((s, v) => s + v.stock_qty, 0),
        variants
      };
    });
}

let backendDetectedPromise = null;

async function hasLiveBackend() {
  if (!backendDetectedPromise) {
    backendDetectedPromise = (async () => {
      try {
        const res = await fetch('./api/config/status', { cache: 'no-store' });
        if (!res.ok) return false;
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return false;
        const data = await res.json();
        return Boolean(data && data.store_name);
      } catch {
        return false;
      }
    })();
  }
  return backendDetectedPromise;
}

function jsonResp(status, data) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data
  };
}

function restoreOrderStock(db, order) {
  for (const item of db.order_items.filter((i) => i.order_id === order.id)) {
    const v = db.product_variants.find((vr) => vr.id === item.variant_id);
    if (!v) continue;
    v.stock_qty += item.qty;
    db.stock_movements.unshift({
      id: makeUuid(),
      variant_id: v.id,
      product_name: item.product_name,
      sku: item.sku,
      delta: item.qty,
      reason: 'estorno_cancelamento',
      reference_id: order.order_number,
      created_at: new Date().toISOString()
    });
  }
}

function handleCloudFallback(apiPath, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const body = options.body ? JSON.parse(options.body) : {};
  const url = new URL(apiPath, 'https://cleo.local');
  const p = url.pathname;
  const db = loadCloudDb();

  if (p === '/api/config/status' && method === 'GET') {
    return jsonResp(200, {
      storage_mode: 'nuvem_demo',
      mercadopago_configured: false,
      store_name: 'Cléo Modas',
      whatsapp_phone: '5511969300591',
      shipping_flat_cents: 1500
    });
  }

  if (p === '/api/products' && method === 'GET') {
    return jsonResp(200, { products: hydrateCloudProducts(db) });
  }

  const prodMatch = p.match(/^\/api\/products\/([^/]+)$/);
  if (prodMatch && method === 'GET') {
    const key = decodeURIComponent(prodMatch[1]);
    const found = hydrateCloudProducts(db).find((pr) => pr.id === key || pr.slug === key);
    if (!found) return jsonResp(404, { error: 'Peça não encontrada.' });
    return jsonResp(200, { product: found });
  }

  if (p === '/api/shipping-quote' && method === 'POST') {
    const cep = String(body.cep || '').replace(/\D/g, '');
    if (cep.length !== 8) return jsonResp(400, { error: 'CEP inválido.' });
    if (!Array.isArray(body.items) || !body.items.length) return jsonResp(400, { error: 'Sacola vazia.' });
    return jsonResp(200, {
      simulated: true,
      options: [
        { service_id: 1, name: 'PAC', price_cents: 2500, days: 8 },
        { service_id: 2, name: 'SEDEX', price_cents: 4000, days: 3 }
      ]
    });
  }

  if (p === '/api/checkout' && method === 'POST') {
    const items = Array.isArray(body.items) ? body.items : [];
    const customer = body.customer || {};
    if (!items.length) return jsonResp(400, { error: 'Adicione ao menos um item.' });
    if (!customer.name || !customer.email || !customer.phone || !customer.cpf) {
      return jsonResp(400, { error: 'Preencha todos os dados pessoais.' });
    }
    const deliveryType = body.delivery_type === 'entrega' ? 'entrega' : 'retirada';
    const addr = body.address || null;
    let shippingCents = 0;
    let shippingName = '';
    if (deliveryType === 'entrega') {
      if (!addr || !addr.cep || !addr.rua || !addr.numero || !addr.cidade) {
        return jsonResp(400, { error: 'Preencha o endereço de entrega.' });
      }
      const svc = { 1: ['PAC', 2500], 2: ['SEDEX', 4000] }[Number(body.shipping_service_id)];
      if (!svc) return jsonResp(400, { error: 'Escolha uma opção de frete.' });
      [shippingName, shippingCents] = svc;
    }
    const grouped = new Map();
    for (const it of items) grouped.set(it.variant_id, (grouped.get(it.variant_id) || 0) + Number(it.qty || 0));
    const resolved = [];
    for (const [vid, qty] of grouped.entries()) {
      const variant = db.product_variants.find((v) => v.id === vid);
      const product = variant ? db.products.find((pr) => pr.id === variant.product_id) : null;
      if (!variant || !product) return jsonResp(400, { error: 'Peça não encontrada.' });
      if (variant.stock_qty < qty) {
        return jsonResp(400, { error: `Estoque insuficiente: ${product.name} (${variant.color_name}, tam ${variant.size}).` });
      }
      resolved.push({ variant, product, qty });
    }
    const paymentChoice = body.payment_choice === 'cartao' ? 'cartao' : 'pix';
    const subtotalCents = resolved.reduce((s, r) => s + r.product.price_cents * r.qty, 0);
    const discountCents = paymentChoice === 'pix' ? Math.round(subtotalCents * 0.05) : 0;
    const order = {
      id: makeUuid(),
      public_token: makeUuid(),
      order_number: `CM-${Math.floor(1000 + Math.random() * 9000)}`,
      channel: 'online',
      status: 'aguardando_pagamento',
      customer_name: customer.name,
      customer_phone: customer.phone,
      customer_email: customer.email,
      delivery_type: deliveryType,
      shipping_address: addr ? `${addr.rua}, ${addr.numero} ${addr.complemento || ''} - ${addr.bairro}, ${addr.cidade}/${addr.uf} - CEP ${addr.cep}` : 'Retirada na loja Planalto SBC',
      shipping_address_json: addr,
      shipping_service: shippingName,
      shipping_service_id: deliveryType === 'entrega' ? Number(body.shipping_service_id) : null,
      tracking_code: '',
      payment_choice: paymentChoice,
      shipping_cents: shippingCents,
      subtotal_cents: subtotalCents,
      discount_cents: discountCents,
      total_cents: subtotalCents + shippingCents - discountCents,
      payment_method: 'mercadopago_demo',
      reserved_until: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      created_at: new Date().toISOString()
    };
    const orderItems = resolved.map((r) => ({
      id: makeUuid(),
      order_id: order.id,
      product_id: r.product.id,
      variant_id: r.variant.id,
      product_name: r.product.name,
      sku: r.variant.sku,
      color_name: r.variant.color_name,
      size: r.variant.size,
      qty: r.qty,
      unit_price_cents: r.product.price_cents
    }));
    for (const r of resolved) {
      r.variant.stock_qty -= r.qty;
      db.stock_movements.unshift({
        id: makeUuid(),
        variant_id: r.variant.id,
        product_name: r.product.name,
        sku: r.variant.sku,
        delta: -r.qty,
        reason: 'venda_online',
        reference_id: order.order_number,
        created_at: new Date().toISOString()
      });
    }
    db.orders.unshift(order);
    db.order_items.push(...orderItems);
    saveCloudDb(db);
    return jsonResp(201, {
      order_number: order.order_number,
      public_token: order.public_token,
      checkout_url: `./pedido.html?token=${order.public_token}&simular=1`
    });
  }

  if (p === '/api/order-status' && method === 'GET') {
    const token = url.searchParams.get('token') || '';
    const order = db.orders.find((o) => o.public_token && o.public_token === token);
    if (!order) return jsonResp(404, { error: 'Pedido não encontrado.' });
    if (order.status === 'aguardando_pagamento' && order.reserved_until && new Date(order.reserved_until) < new Date()) {
      restoreOrderStock(db, order);
      order.status = 'expirado';
      saveCloudDb(db);
    }
    return jsonResp(200, {
      order_number: order.order_number,
      status: order.status,
      created_at: order.created_at,
      reserved_until: order.reserved_until,
      payment_choice: order.payment_choice,
      delivery_type: order.delivery_type,
      shipping_service: order.shipping_service || '',
      tracking_code: order.tracking_code || '',
      subtotal_cents: order.subtotal_cents,
      shipping_cents: order.shipping_cents,
      discount_cents: order.discount_cents,
      total_cents: order.total_cents,
      items: db.order_items
        .filter((i) => i.order_id === order.id)
        .map((i) => ({
          product_name: i.product_name,
          color_name: i.color_name,
          size: i.size,
          qty: i.qty,
          unit_price_cents: i.unit_price_cents
        }))
    });
  }

  if (p === '/api/simulate-payment' && method === 'GET') {
    const token = url.searchParams.get('token') || '';
    const result = url.searchParams.get('result') === 'reject' ? 'reject' : 'approve';
    const order = db.orders.find((o) => o.public_token && o.public_token === token);
    if (!order) return jsonResp(404, { error: 'Pedido não encontrado.' });
    if (result === 'approve' && order.status === 'aguardando_pagamento') {
      order.status = 'pago';
      saveCloudDb(db);
    }
    return jsonResp(200, { ok: true, result });
  }

  if (p === '/api/orders' && method === 'POST') {
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) return jsonResp(400, { error: 'Adicione ao menos um item.' });
    const grouped = new Map();
    for (const it of items) {
      grouped.set(it.variant_id, (grouped.get(it.variant_id) || 0) + Number(it.qty || 0));
    }
    const resolved = [];
    for (const [vid, qty] of grouped.entries()) {
      const variant = db.product_variants.find((v) => v.id === vid);
      const product = variant ? db.products.find((pr) => pr.id === variant.product_id) : null;
      if (!variant || !product) return jsonResp(400, { error: 'Peça não encontrada.' });
      if (variant.stock_qty < qty) return jsonResp(400, { error: `Estoque insuficiente para ${product.name}.` });
      resolved.push({ variant, product, qty });
    }
    const deliveryType = body.delivery_type === 'entrega' ? 'entrega' : 'retirada';
    const shippingCents = deliveryType === 'entrega' ? 1500 : 0;
    const subtotalCents = resolved.reduce((s, r) => s + r.product.price_cents * r.qty, 0);
    const order = {
      id: makeUuid(),
      order_number: `CM-${Math.floor(1000 + Math.random() * 9000)}`,
      channel: 'online',
      status: 'aguardando_pagamento',
      customer_name: body.customer_name || 'Cliente',
      customer_phone: body.customer_phone || '',
      customer_email: body.customer_email || '',
      delivery_type: deliveryType,
      shipping_address: body.shipping_address || 'Retirada na loja',
      shipping_cents: shippingCents,
      subtotal_cents: subtotalCents,
      discount_cents: 0,
      total_cents: subtotalCents + shippingCents,
      payment_method: 'mercadopago_demo',
      created_at: new Date().toISOString()
    };
    const orderItems = resolved.map((r) => ({
      id: makeUuid(),
      order_id: order.id,
      product_id: r.product.id,
      variant_id: r.variant.id,
      product_name: r.product.name,
      sku: r.variant.sku,
      color_name: r.variant.color_name,
      size: r.variant.size,
      qty: r.qty,
      unit_price_cents: r.product.price_cents
    }));
    for (const r of resolved) {
      r.variant.stock_qty -= r.qty;
      db.stock_movements.unshift({
        id: makeUuid(),
        variant_id: r.variant.id,
        product_name: r.product.name,
        sku: r.variant.sku,
        delta: -r.qty,
        reason: 'venda_online',
        reference_id: order.order_number,
        created_at: new Date().toISOString()
      });
    }
    db.orders.unshift(order);
    db.order_items.push(...orderItems);
    saveCloudDb(db);
    return jsonResp(201, { order: { ...order, items: orderItems }, simulated_payment: true });
  }

  const simMatch = p.match(/^\/api\/orders\/([^/]+)\/simulate-payment$/);
  if (simMatch && method === 'POST') {
    const order = db.orders.find((o) => o.id === simMatch[1]);
    if (!order) return jsonResp(404, { error: 'Pedido não encontrado.' });
    const nextStatus = body.outcome === 'cancel' ? 'cancelado' : 'pago';
    let restoredItems = 0;
    if (order.status !== 'cancelado' && nextStatus === 'cancelado') {
      for (const item of db.order_items.filter((i) => i.order_id === order.id)) {
        const v = db.product_variants.find((vr) => vr.id === item.variant_id);
        if (v) {
          v.stock_qty += item.qty;
          restoredItems += item.qty;
          db.stock_movements.unshift({
            id: makeUuid(),
            variant_id: v.id,
            product_name: item.product_name,
            sku: item.sku,
            delta: item.qty,
            reason: 'estorno_cancelamento',
            reference_id: order.order_number,
            created_at: new Date().toISOString()
          });
        }
      }
    }
    order.status = nextStatus;
    saveCloudDb(db);
    return jsonResp(200, { order, restoredItems });
  }

  const ordMatch = p.match(/^\/api\/orders\/([^/]+)$/);
  if (ordMatch && method === 'GET') {
    const order = db.orders.find((o) => o.id === ordMatch[1]);
    if (!order) return jsonResp(404, { error: 'Pedido não encontrado.' });
    return jsonResp(200, { order: { ...order, items: db.order_items.filter((i) => i.order_id === order.id) } });
  }

  // Modo demonstração: sem senha de verdade (qualquer senha entra). Nada sensível mora aqui.
  if (p === '/api/admin/login' && method === 'POST') {
    sessionStorage.setItem(DEMO_SESSION_KEY, '1');
    return jsonResp(200, { token: 'demo-cloud-token', email: 'demo@local' });
  }

  if (p === '/api/admin/session' && method === 'GET') {
    if (!sessionStorage.getItem(DEMO_SESSION_KEY)) return jsonResp(401, { error: 'Sessão expirada. Entre novamente.' });
    return jsonResp(200, { email: 'demo@local' });
  }

  if (p === '/api/admin/logout' && method === 'POST') {
    sessionStorage.removeItem(DEMO_SESSION_KEY);
    return jsonResp(200, { ok: true });
  }

  if (p === '/api/admin/push-subscription' && method === 'POST') {
    return jsonResp(201, { ok: true });
  }

  const prodPatchMatch = p.match(/^\/api\/admin\/products\/([^/]+)$/);
  if (prodPatchMatch && method === 'PATCH') {
    const prod = db.products.find((pr) => pr.id === prodPatchMatch[1]);
    if (!prod) return jsonResp(404, { error: 'Peça não encontrada.' });
    for (const k of ['name', 'brand', 'category', 'description', 'price_cents', 'weight_g', 'image_url', 'images', 'active', 'featured']) {
      if (body[k] !== undefined) prod[k] = body[k];
    }
    saveCloudDb(db);
    return jsonResp(200, { product: hydrateCloudProducts(db, { includeInactive: true }).find((pr) => pr.id === prod.id) });
  }

  const varPatchMatch = p.match(/^\/api\/admin\/variants\/([^/]+)$/);
  if (varPatchMatch && method === 'PATCH') {
    const v = db.product_variants.find((vr) => vr.id === varPatchMatch[1]);
    if (!v) return jsonResp(404, { error: 'Variante não encontrada.' });
    for (const k of ['color_name', 'color_hex', 'size', 'min_stock_qty', 'active']) {
      if (body[k] !== undefined) v[k] = body[k];
    }
    saveCloudDb(db);
    return jsonResp(200, { variant: v });
  }

  const counterMatch = p.match(/^\/api\/admin\/variants\/([^/]+)\/counter-sale$/);
  if (counterMatch && method === 'POST') {
    const v = db.product_variants.find((vr) => vr.id === counterMatch[1]);
    if (!v) return jsonResp(404, { error: 'Variante não encontrada.' });
    const qty = Number(body.qty || 1);
    if (qty <= 0 || v.stock_qty < qty) return jsonResp(400, { error: 'Estoque insuficiente.' });
    v.stock_qty -= qty;
    const prod = db.products.find((pr) => pr.id === v.product_id);
    db.stock_movements.unshift({
      id: makeUuid(),
      variant_id: v.id,
      product_name: prod?.name || 'Peça',
      sku: v.sku,
      delta: -qty,
      reason: 'venda_balcao',
      notes: 'Venda na loja física',
      created_at: new Date().toISOString()
    });
    saveCloudDb(db);
    return jsonResp(200, { variant: v });
  }

  if (p === '/api/admin/dashboard' && method === 'GET') {
    const products = hydrateCloudProducts(db, { includeInactive: true });
    const today = new Date().toISOString().slice(0, 10);
    const month = new Date().toISOString().slice(0, 7);
    const paid = db.orders.filter((o) => o.status !== 'cancelado' && o.status !== 'aguardando_pagamento');
    const lowAlerts = [];
    let totalUnits = 0;
    for (const pr of products) {
      for (const v of pr.variants) {
        totalUnits += v.stock_qty;
        if (v.stock_qty <= v.min_stock_qty) {
          lowAlerts.push({
            variant_id: v.id,
            product_id: pr.id,
            product_name: pr.name,
            sku: v.sku,
            color_name: v.color_name,
            size: v.size,
            stock_qty: v.stock_qty,
            min_stock_qty: v.min_stock_qty
          });
        }
      }
    }
    return jsonResp(200, {
      storage_mode: 'nuvem_demo',
      mercadopago_configured: false,
      sales_today_cents: paid.filter((o) => o.created_at.slice(0, 10) === today).reduce((s, o) => s + o.total_cents, 0),
      sales_month_cents: paid.filter((o) => o.created_at.slice(0, 7) === month).reduce((s, o) => s + o.total_cents, 0),
      pending_online_count: db.orders.filter((o) => o.channel === 'online' && o.status !== 'entregue' && o.status !== 'cancelado').length,
      total_physical_units: totalUnits,
      low_stock_alerts: lowAlerts,
      recent_movements: db.stock_movements.slice(0, 25)
    });
  }

  if (p === '/api/admin/products' && method === 'GET') {
    return jsonResp(200, { products: hydrateCloudProducts(db, { includeInactive: true }) });
  }

  if (p === '/api/admin/products' && method === 'POST') {
    const pid = makeUuid();
    const prod = {
      id: pid,
      slug: body.slug || `${String(body.name || 'peca').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${pid.slice(0, 4)}`,
      name: body.name,
      brand: body.brand || 'Cléo Modas',
      category: body.category || 'Feminino',
      description: body.description || '',
      price_cents: Number(body.price_cents || 0),
      weight_g: Number(body.weight_g || 300),
      installments: 4,
      image_url: normalizeAssetUrl(body.image_url),
      images: Array.isArray(body.images) ? body.images : [],
      featured: true,
      active: true,
      created_at: new Date().toISOString()
    };
    db.products.push(prod);
    for (const v of (body.variants || [])) {
      db.product_variants.push({
        id: makeUuid(),
        product_id: pid,
        sku: v.sku,
        color_name: v.color_name,
        color_hex: v.color_hex || '#8C5A3C',
        size: v.size,
        stock_qty: Number(v.stock_qty || 0),
        min_stock_qty: Number(v.min_stock_qty ?? 2),
        active: true
      });
    }
    saveCloudDb(db);
    return jsonResp(201, { product: hydrateCloudProducts(db, { includeInactive: true }).find((pr) => pr.id === pid) });
  }

  const addVarMatch = p.match(/^\/api\/admin\/products\/([^/]+)\/variants$/);
  if (addVarMatch && method === 'POST') {
    const v = {
      id: makeUuid(),
      product_id: addVarMatch[1],
      sku: String(body.sku || '').toUpperCase(),
      color_name: body.color_name || 'Padrão',
      color_hex: body.color_hex || '#8C5A3C',
      size: body.size || 'U',
      stock_qty: Number(body.stock_qty || 0),
      min_stock_qty: Number(body.min_stock_qty ?? 2),
      active: true
    };
    db.product_variants.push(v);
    saveCloudDb(db);
    return jsonResp(201, { variant: v });
  }

  const stockMatch = p.match(/^\/api\/admin\/variants\/([^/]+)\/stock$/);
  if (stockMatch && method === 'POST') {
    const v = db.product_variants.find((vr) => vr.id === stockMatch[1]);
    if (!v) return jsonResp(404, { error: 'Variante não encontrada.' });
    const next = v.stock_qty + Number(body.delta || 0);
    if (!Number(body.delta)) return jsonResp(400, { error: 'Variação de estoque deve ser diferente de zero.' });
    if (next < 0) return jsonResp(400, { error: 'Estoque insuficiente.' });
    v.stock_qty = next;
    const prod = db.products.find((pr) => pr.id === v.product_id);
    db.stock_movements.unshift({
      id: makeUuid(),
      variant_id: v.id,
      product_name: prod?.name || 'Peça',
      sku: v.sku,
      delta: Number(body.delta),
      reason: body.reason || 'ajuste_manual',
      notes: body.notes || '',
      created_at: new Date().toISOString()
    });
    saveCloudDb(db);
    return jsonResp(200, { variant: v });
  }

  if (p === '/api/admin/upload-image' && method === 'POST') {
    return jsonResp(201, { image_url: body.dataUrl });
  }

  if (p === '/api/admin/pos-sale' && method === 'POST') {
    const resolved = [];
    for (const it of (body.items || [])) {
      const v = db.product_variants.find((vr) => vr.id === it.variant_id);
      const pr = v ? db.products.find((p2) => p2.id === v.product_id) : null;
      if (!v || !pr || v.stock_qty < it.qty) return jsonResp(400, { error: 'Estoque insuficiente.' });
      resolved.push({ v, pr, qty: it.qty });
    }
    const sub = resolved.reduce((s, r) => s + r.pr.price_cents * r.qty, 0);
    const order = {
      id: makeUuid(),
      order_number: `CM-${Math.floor(1000 + Math.random() * 9000)}`,
      channel: 'balcao',
      status: 'entregue',
      customer_name: body.customer_name || 'Cliente Balcão',
      delivery_type: 'retirada',
      subtotal_cents: sub,
      discount_cents: Number(body.discount_cents || 0),
      total_cents: Math.max(0, sub - Number(body.discount_cents || 0)),
      payment_method: body.payment_method || 'pix_balcao',
      created_at: new Date().toISOString()
    };
    const oItems = resolved.map((r) => ({
      id: makeUuid(),
      order_id: order.id,
      variant_id: r.v.id,
      product_name: r.pr.name,
      sku: r.v.sku,
      color_name: r.v.color_name,
      size: r.v.size,
      qty: r.qty,
      unit_price_cents: r.pr.price_cents
    }));
    for (const r of resolved) {
      r.v.stock_qty -= r.qty;
      db.stock_movements.unshift({
        id: makeUuid(),
        variant_id: r.v.id,
        product_name: r.pr.name,
        sku: r.v.sku,
        delta: -r.qty,
        reason: 'venda_balcao',
        reference_id: order.order_number,
        created_at: new Date().toISOString()
      });
    }
    db.orders.unshift(order);
    db.order_items.push(...oItems);
    saveCloudDb(db);
    return jsonResp(201, { order: { ...order, items: oItems } });
  }

  if (p === '/api/admin/orders' && method === 'GET') {
    return jsonResp(200, {
      orders: db.orders.map((o) => ({ ...o, items: db.order_items.filter((i) => i.order_id === o.id) }))
    });
  }

  const ordStatMatch = p.match(/^\/api\/admin\/orders\/([^/]+)\/status$/);
  if (ordStatMatch && method === 'PATCH') {
    const order = db.orders.find((o) => o.id === ordStatMatch[1]);
    if (!order) return jsonResp(404, { error: 'Pedido não encontrado.' });
    let restoredItems = 0;
    if (order.status !== 'cancelado' && body.status === 'cancelado') {
      for (const item of db.order_items.filter((i) => i.order_id === order.id)) {
        const v = db.product_variants.find((vr) => vr.id === item.variant_id);
        if (v) {
          v.stock_qty += item.qty;
          restoredItems += item.qty;
          db.stock_movements.unshift({
            id: makeUuid(),
            variant_id: v.id,
            product_name: item.product_name,
            sku: item.sku,
            delta: item.qty,
            reason: 'estorno_cancelamento',
            reference_id: order.order_number,
            created_at: new Date().toISOString()
          });
        }
      }
    }
    order.status = body.status;
    if (body.tracking_code !== undefined) order.tracking_code = String(body.tracking_code).trim();
    saveCloudDb(db);
    return jsonResp(200, { order, restoredItems });
  }

  return jsonResp(404, { error: 'Rota não disponível.' });
}

const SUPABASE_CONFIGURED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
let supabaseApiPromise = null;

export async function apiRequest(apiPath, options = {}) {
  // 1) config.js preenchido -> Supabase
  if (SUPABASE_CONFIGURED) {
    supabaseApiPromise = supabaseApiPromise || import('./supabase-api.js');
    const mod = await supabaseApiPromise;
    return mod.handleSupabaseRequest(apiPath, options);
  }
  // 2) servidor Express ao vivo (legado)
  const live = await hasLiveBackend();
  if (live) {
    const relPath = apiPath.startsWith('/') ? `.${apiPath}` : apiPath;
    return fetch(relPath, options);
  }
  // 3) demo em localStorage
  return handleCloudFallback(apiPath, options);
}
