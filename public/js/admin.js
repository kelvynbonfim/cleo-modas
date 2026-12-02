import { apiRequest, normalizeAssetUrl } from './demo-api.js';

const adminState = {
  token: sessionStorage.getItem('cleo_admin_token') || '',
  activeTab: 'resumo',
  dashboard: null,
  products: [],
  orders: [],
  pdvCart: []
};

function formatMoney(cents) {
  return (Number(cents || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

function showToast(message) {
  const region = document.getElementById('adminToastRegion');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  region.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

async function apiFetch(url, options = {}) {
  const res = await apiRequest(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminState.token}`,
      ...(options.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    logout();
    throw new Error('Sessão expirada. Entre novamente.');
  }
  if (!res.ok) {
    throw new Error(data.error || 'Erro na operação.');
  }
  return data;
}

function logout() {
  adminState.token = '';
  sessionStorage.removeItem('cleo_admin_token');
  document.getElementById('adminApp').hidden = true;
  document.getElementById('loginScreen').hidden = false;
}

async function handleLogin(e) {
  e.preventDefault();
  const errEl = document.getElementById('loginError');
  errEl.hidden = true;
  const password = document.getElementById('adminPassInput').value;

  try {
    const res = await apiRequest('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Senha inválida.');

    adminState.token = data.token;
    sessionStorage.setItem('cleo_admin_token', data.token);
    document.getElementById('loginScreen').hidden = true;
    document.getElementById('adminApp').hidden = false;
    await loadAllData();
  } catch (err) {
    errEl.textContent = err.message;
    errEl.hidden = false;
  }
}

async function loadAllData() {
  const [dash, prodData, ordData] = await Promise.all([
    apiFetch('/api/admin/dashboard'),
    apiFetch('/api/admin/products'),
    apiFetch('/api/admin/orders')
  ]);
  adminState.dashboard = dash;
  adminState.products = (prodData.products || []).map((p) => ({
    ...p,
    image_url: normalizeAssetUrl(p.image_url)
  }));
  adminState.orders = ordData.orders || [];

  const dbLabel = dash.storage_mode === 'supabase' ? 'Supabase Nuvem' : dash.storage_mode === 'nuvem_demo' ? 'Nuvem Demonstração' : 'Local Persistente';
  const mpLabel = dash.mercadopago_configured ? 'Mercado Pago Real' : 'Mercado Pago Simulação';
  document.getElementById('envStatusText').textContent = `Banco: ${dbLabel} · ${mpLabel}`;

  renderDashboard();
  renderPdvCatalog();
  renderPdvCart();
  renderProductsStock();
  renderOrders();
}

function renderDashboard() {
  const d = adminState.dashboard;
  if (!d) return;

  document.getElementById('kpiGrid').innerHTML = `
    <div class="kpi-card">
      <p class="kpi-label">Vendas confirmadas hoje</p>
      <p class="kpi-value">${formatMoney(d.sales_today_cents)}</p>
    </div>
    <div class="kpi-card">
      <p class="kpi-label">Faturamento no mês</p>
      <p class="kpi-value">${formatMoney(d.sales_month_cents)}</p>
    </div>
    <div class="kpi-card">
      <p class="kpi-label">Pedidos online em andamento</p>
      <p class="kpi-value">${d.pending_online_count}</p>
    </div>
    <div class="kpi-card">
      <p class="kpi-label">Peças físicas em estoque</p>
      <p class="kpi-value">${d.total_physical_units}</p>
    </div>
  `;

  const lowWrap = document.getElementById('lowStockList');
  if (!d.low_stock_alerts.length) {
    lowWrap.innerHTML = '<p class="muted-note">Nenhuma variante abaixo do estoque mínimo.</p>';
  } else {
    lowWrap.innerHTML = `
      <table>
        <thead><tr><th>Peça</th><th>Grade</th><th>Saldo</th><th>Repor</th></tr></thead>
        <tbody>
          ${d.low_stock_alerts
            .map(
              (a) => `
              <tr>
                <td>${a.product_name}<br><span class="muted-note">${a.sku}</span></td>
                <td>${a.color_name} · ${a.size}</td>
                <td class="qty-low">${a.stock_qty} un.</td>
                <td><button type="button" class="btn-mini" data-quick-restock="${a.variant_id}">+5 un.</button></td>
              </tr>
            `
            )
            .join('')}
        </tbody>
      </table>
    `;
    lowWrap.querySelectorAll('[data-quick-restock]').forEach((btn) => {
      btn.addEventListener('click', () => adjustStock(btn.dataset.quickRestock, 5, 'reposicao', 'Reposição rápida pelo painel'));
    });
  }

  const movWrap = document.getElementById('movementsList');
  const reasonMap = {
    venda_online: 'Venda Online',
    venda_balcao: 'Venda Balcão',
    reposicao: 'Reposição',
    ajuste_manual: 'Ajuste Manual',
    estorno_cancelamento: 'Estorno'
  };

  if (!d.recent_movements.length) {
    movWrap.innerHTML = '<p class="muted-note">Sem movimentações registradas ainda.</p>';
  } else {
    movWrap.innerHTML = `
      <table>
        <thead><tr><th>SKU / Peça</th><th>Tipo</th><th>Qtd</th><th>Data</th></tr></thead>
        <tbody>
          ${d.recent_movements
            .slice(0, 12)
            .map(
              (m) => `
              <tr>
                <td><strong>${m.sku}</strong><br><span class="muted-note">${m.product_name}</span></td>
                <td>${reasonMap[m.reason] || m.reason}</td>
                <td class="${m.delta > 0 ? 'qty-ok' : 'qty-low'}">${m.delta > 0 ? `+${m.delta}` : m.delta}</td>
                <td>${formatDate(m.created_at)}</td>
              </tr>
            `
            )
            .join('')}
        </tbody>
      </table>
    `;
  }
}

function renderPdvCatalog() {
  const term = (document.getElementById('pdvSearchInput').value || '').trim().toLowerCase();
  const rows = [];
  for (const prod of adminState.products) {
    if (prod.active === false) continue;
    for (const v of prod.variants) {
      if (v.active === false) continue;
      const hay = `${prod.name} ${prod.brand} ${v.sku} ${v.color_name} ${v.size}`.toLowerCase();
      if (term && !hay.includes(term)) continue;
      rows.push({ prod, v });
    }
  }

  const container = document.getElementById('pdvCatalogTable');
  if (!rows.length) {
    container.innerHTML = '<p class="muted-note">Nenhuma variante encontrada.</p>';
    return;
  }

  container.innerHTML = `
    <table>
      <thead><tr><th>Peça</th><th>Cor / Tam</th><th>Preço</th><th>Estoque</th><th>Ação</th></tr></thead>
      <tbody>
        ${rows
          .map(
            ({ prod, v }) => `
            <tr>
              <td><strong>${prod.name}</strong><br><span class="muted-note">${v.sku}</span></td>
              <td>${v.color_name} · ${v.size}</td>
              <td>${formatMoney(prod.price_cents)}</td>
              <td class="${v.stock_qty <= v.min_stock_qty ? 'qty-low' : 'qty-ok'}">${v.stock_qty} un.</td>
              <td>
                <button type="button" class="btn-mini" data-pdv-add="${v.id}" data-prod-id="${prod.id}" ${v.stock_qty <= 0 ? 'disabled' : ''}>
                  ${v.stock_qty > 0 ? '+ Lançar' : 'Zerado'}
                </button>
              </td>
            </tr>
          `
          )
          .join('')}
      </tbody>
    </table>
  `;

  container.querySelectorAll('[data-pdv-add]').forEach((btn) => {
    btn.addEventListener('click', () => addToPdvCart(btn.dataset.prodId, btn.dataset.pdvAdd));
  });
}

function addToPdvCart(productId, variantId) {
  const prod = adminState.products.find((p) => p.id === productId);
  const v = prod?.variants.find((item) => item.id === variantId);
  if (!prod || !v) return;

  const existing = adminState.pdvCart.find((i) => i.variant_id === variantId);
  const currentQty = existing ? existing.qty : 0;
  if (currentQty + 1 > v.stock_qty) {
    showToast(`Estoque disponível: ${v.stock_qty} un.`);
    return;
  }

  if (existing) {
    existing.qty += 1;
  } else {
    adminState.pdvCart.push({
      variant_id: v.id,
      product_name: prod.name,
      sku: v.sku,
      color_name: v.color_name,
      size: v.size,
      price_cents: prod.price_cents,
      qty: 1,
      max_stock: v.stock_qty
    });
  }
  renderPdvCart();
}

function renderPdvCart() {
  const box = document.getElementById('pdvCartItems');
  const discountVal = Number(document.getElementById('pdvDiscount').value || 0);
  const discountCents = Math.max(0, Math.round(discountVal * 100));

  if (!adminState.pdvCart.length) {
    box.innerHTML = '<p class="muted-note">Selecione as peças ao lado para registrar uma venda presencial.</p>';
    document.getElementById('pdvTotalLabel').textContent = formatMoney(0);
    return;
  }

  box.innerHTML = adminState.pdvCart
    .map(
      (item) => `
      <div class="pdv-cart-row">
        <div>
          <strong>${item.product_name}</strong><br>
          <span class="muted-note">${item.color_name} · ${item.size} · ${formatMoney(item.price_cents)}</span>
        </div>
        <div class="inline-actions">
          <button type="button" class="btn-mini" data-pdv-dec="${item.variant_id}">-</button>
          <span>${item.qty}</span>
          <button type="button" class="btn-mini" data-pdv-inc="${item.variant_id}">+</button>
        </div>
      </div>
    `
    )
    .join('');

  box.querySelectorAll('[data-pdv-dec]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = adminState.pdvCart.find((i) => i.variant_id === btn.dataset.pdvDec);
      if (!item) return;
      item.qty -= 1;
      if (item.qty <= 0) adminState.pdvCart = adminState.pdvCart.filter((i) => i.variant_id !== item.variant_id);
      renderPdvCart();
    });
  });

  box.querySelectorAll('[data-pdv-inc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = adminState.pdvCart.find((i) => i.variant_id === btn.dataset.pdvInc);
      if (!item) return;
      if (item.qty + 1 > item.max_stock) {
        showToast(`Máximo disponível: ${item.max_stock} un.`);
        return;
      }
      item.qty += 1;
      renderPdvCart();
    });
  });

  const subtotal = adminState.pdvCart.reduce((s, i) => s + i.price_cents * i.qty, 0);
  const total = Math.max(0, subtotal - discountCents);
  document.getElementById('pdvTotalLabel').textContent = formatMoney(total);
}

async function handlePdvSubmit(e) {
  e.preventDefault();
  if (!adminState.pdvCart.length) {
    showToast('Adicione ao menos uma peça ao cupom.');
    return;
  }
  const btn = document.getElementById('pdvSubmitBtn');
  btn.disabled = true;

  try {
    const discountCents = Math.max(0, Math.round(Number(document.getElementById('pdvDiscount').value || 0) * 100));
    const result = await apiFetch('/api/admin/pos-sale', {
      method: 'POST',
      body: JSON.stringify({
        customer_name: document.getElementById('pdvCustomerName').value.trim() || 'Cliente Balcão',
        payment_method: document.getElementById('pdvPaymentMethod').value,
        discount_cents: discountCents,
        items: adminState.pdvCart.map((i) => ({ variant_id: i.variant_id, qty: i.qty }))
      })
    });
    adminState.pdvCart = [];
    document.getElementById('pdvCustomerName').value = '';
    document.getElementById('pdvDiscount').value = '0';
    showToast(`Venda ${result.order.order_number} concluída e estoque baixado!`);
    await loadAllData();
  } catch (err) {
    showToast(err.message);
  } finally {
    btn.disabled = false;
  }
}

function renderProductsStock() {
  const term = (document.getElementById('stockSearchInput').value || '').trim().toLowerCase();
  const list = adminState.products.filter((p) => {
    if (!term) return true;
    const hay = [p.name, p.brand, p.category, ...p.variants.map((v) => `${v.sku} ${v.color_name} ${v.size}`)]
      .join(' ')
      .toLowerCase();
    return hay.includes(term);
  });

  const container = document.getElementById('productsStockList');
  if (!list.length) {
    container.innerHTML = '<p class="muted-note">Nenhum produto encontrado.</p>';
    return;
  }

  container.innerHTML = list
    .map(
      (p) => `
      <article class="product-stock-block">
        <div class="product-stock-head">
          <div class="product-stock-id">
            <img src="${p.image_url}" alt="${p.name}" class="product-stock-thumb">
            <div>
              <h3 class="product-stock-title">${p.name}</h3>
              <p class="muted-note">${p.category} · ${p.brand} · ${formatMoney(p.price_cents)} · Total: ${p.total_stock} un.</p>
            </div>
          </div>
          <div class="inline-actions">
            <button type="button" class="btn-secondary" data-copy-link="${p.slug}">Copiar link p/ anúncio</button>
            <button type="button" class="btn-secondary" data-add-variant="${p.id}" data-prod-name="${p.name}">+ Nova cor/tamanho</button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>SKU</th><th>Cor</th><th>Tamanho</th><th>Estoque físico</th><th>Mínimo</th><th>Ajuste rápido</th></tr></thead>
            <tbody>
              ${p.variants
                .map(
                  (v) => `
                  <tr>
                    <td>${v.sku}</td>
                    <td>${v.color_name}</td>
                    <td>${v.size}</td>
                    <td class="${v.stock_qty <= v.min_stock_qty ? 'qty-low' : 'qty-ok'}">${v.stock_qty} un.</td>
                    <td>${v.min_stock_qty}</td>
                    <td>
                      <div class="inline-actions">
                        <button type="button" class="btn-mini" data-adj-var="${v.id}" data-delta="-1" ${v.stock_qty <= 0 ? 'disabled' : ''}>-1</button>
                        <button type="button" class="btn-mini" data-adj-var="${v.id}" data-delta="1">+1</button>
                        <button type="button" class="btn-mini" data-adj-var="${v.id}" data-delta="5">+5</button>
                      </div>
                    </td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </article>
    `
    )
    .join('');

  container.querySelectorAll('[data-adj-var]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const delta = Number(btn.dataset.delta);
      adjustStock(btn.dataset.adjVar, delta, delta > 0 ? 'reposicao' : 'ajuste_manual', 'Ajuste rápido na grade');
    });
  });

  container.querySelectorAll('[data-copy-link]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const baseHref = new URL('./', window.location.href).href.replace(/\/$/, '');
      const url = `${baseHref}/?peca=${encodeURIComponent(btn.dataset.copyLink)}`;
      try {
        await navigator.clipboard.writeText(url);
        showToast(`Link copiado: ${url}`);
      } catch {
        showToast(url);
      }
    });
  });

  container.querySelectorAll('[data-add-variant]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('nvProductId').value = btn.dataset.addVariant;
      document.getElementById('nvProductLabel').textContent = `Peça: ${btn.dataset.prodName}`;
      document.getElementById('newVariantDialog').showModal();
    });
  });
}

async function adjustStock(variantId, delta, reason, notes) {
  try {
    await apiFetch(`/api/admin/variants/${variantId}/stock`, {
      method: 'POST',
      body: JSON.stringify({ delta, reason, notes })
    });
    showToast(`Estoque atualizado (${delta > 0 ? `+${delta}` : delta}).`);
    await loadAllData();
  } catch (err) {
    showToast(err.message);
  }
}

function renderOrders() {
  const statusFilter = document.getElementById('ordersStatusFilter').value;
  const channelFilter = document.getElementById('ordersChannelFilter').value;

  const filtered = adminState.orders
    .filter((o) => (statusFilter === 'todos' ? true : o.status === statusFilter))
    .filter((o) => (channelFilter === 'todos' ? true : o.channel === channelFilter));

  const container = document.getElementById('ordersList');
  if (!filtered.length) {
    container.innerHTML = '<p class="muted-note">Nenhum pedido encontrado com esses filtros.</p>';
    return;
  }

  const statuses = [
    ['aguardando_pagamento', 'Aguardando pagamento'],
    ['pago', 'Pago'],
    ['separacao', 'Em separação'],
    ['pronto_retirada', 'Pronto para retirada'],
    ['enviado', 'Enviado'],
    ['entregue', 'Entregue'],
    ['cancelado', 'Cancelado']
  ];

  container.innerHTML = filtered
    .map(
      (o) => `
      <article class="order-block">
        <div class="order-head">
          <div>
            <h3>${o.order_number} · ${o.customer_name}</h3>
            <p class="muted-note">
              Canal: ${o.channel === 'balcao' ? 'Balcão físico' : 'Loja online'} ·
              ${o.delivery_type === 'retirada' ? 'Retirada na loja' : `Entrega (${o.shipping_address})`} ·
              ${formatDate(o.created_at)}
            </p>
            <p class="muted-note">
              Total: <strong>${formatMoney(o.total_cents)}</strong> · Pagamento: ${o.payment_method}
              ${o.customer_phone ? ` · WhatsApp: ${o.customer_phone}` : ''}
            </p>
          </div>
          <div class="order-controls">
            <select data-order-status="${o.id}" ${o.status === 'cancelado' ? 'disabled' : ''}>
              ${statuses
                .map(([val, label]) => `<option value="${val}" ${o.status === val ? 'selected' : ''}>${label}</option>`)
                .join('')}
            </select>
            ${
              o.status !== 'cancelado'
                ? `<button type="button" class="btn-danger-outline" data-cancel-order="${o.id}">Cancelar e estornar estoque</button>`
                : ''
            }
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Peça</th><th>SKU</th><th>Cor / Tam</th><th>Qtd</th><th>Unitário</th></tr></thead>
            <tbody>
              ${(o.items || [])
                .map(
                  (i) => `
                  <tr>
                    <td>${i.product_name}</td>
                    <td>${i.sku}</td>
                    <td>${i.color_name} · ${i.size}</td>
                    <td>${i.qty}</td>
                    <td>${formatMoney(i.unit_price_cents)}</td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </article>
    `
    )
    .join('');

  container.querySelectorAll('[data-order-status]').forEach((sel) => {
    sel.addEventListener('change', async () => {
      try {
        const res = await apiFetch(`/api/admin/orders/${sel.dataset.orderStatus}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: sel.value })
        });
        showToast(
          res.restoredItems
            ? `Pedido cancelado e ${res.restoredItems} un. devolvidas ao estoque!`
            : 'Status do pedido atualizado.'
        );
        await loadAllData();
      } catch (err) {
        showToast(err.message);
      }
    });
  });

  container.querySelectorAll('[data-cancel-order]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const res = await apiFetch(`/api/admin/orders/${btn.dataset.cancelOrder}/status`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'cancelado' })
        });
        showToast(`Pedido cancelado! ${res.restoredItems || 0} unidade(s) voltaram para o estoque.`);
        await loadAllData();
      } catch (err) {
        showToast(err.message);
      }
    });
  });
}

async function handlePhotoUpload(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const data = await apiFetch('/api/admin/upload-image', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, dataUrl: reader.result })
      });
      document.getElementById('npImageUrl').value = data.image_url;
      showToast('Foto enviada com sucesso!');
    } catch (err) {
      showToast(err.message);
    }
  };
  reader.readAsDataURL(file);
}

async function handleCreateProduct(e) {
  e.preventDefault();
  const priceCents = Math.round(Number(document.getElementById('npPrice').value) * 100);
  try {
    await apiFetch('/api/admin/products', {
      method: 'POST',
      body: JSON.stringify({
        name: document.getElementById('npName').value.trim(),
        brand: document.getElementById('npBrand').value.trim(),
        category: document.getElementById('npCategory').value,
        price_cents: priceCents,
        description: document.getElementById('npDesc').value.trim(),
        image_url: document.getElementById('npImageUrl').value.trim(),
        featured: true,
        variants: [
          {
            sku: document.getElementById('npSku').value.trim().toUpperCase(),
            color_name: document.getElementById('npColorName').value.trim(),
            color_hex: '#8C5A3C',
            size: document.getElementById('npSize').value.trim(),
            stock_qty: Number(document.getElementById('npQty').value || 0),
            min_stock_qty: 2
          }
        ]
      })
    });
    document.getElementById('newProductDialog').close();
    document.getElementById('newProductForm').reset();
    showToast('Peça cadastrada no catálogo e estoque!');
    await loadAllData();
  } catch (err) {
    showToast(err.message);
  }
}

async function handleCreateVariant(e) {
  e.preventDefault();
  const productId = document.getElementById('nvProductId').value;
  try {
    await apiFetch(`/api/admin/products/${productId}/variants`, {
      method: 'POST',
      body: JSON.stringify({
        sku: document.getElementById('nvSku').value.trim().toUpperCase(),
        color_name: document.getElementById('nvColorName').value.trim(),
        color_hex: document.getElementById('nvColorHex').value,
        size: document.getElementById('nvSize').value.trim(),
        stock_qty: Number(document.getElementById('nvQty').value || 0),
        min_stock_qty: Number(document.getElementById('nvMinQty').value || 2)
      })
    });
    document.getElementById('newVariantDialog').close();
    document.getElementById('newVariantForm').reset();
    showToast('Nova cor/tamanho adicionada à grade.');
    await loadAllData();
  } catch (err) {
    showToast(err.message);
  }
}

function switchTab(tabName) {
  adminState.activeTab = tabName;
  document.querySelectorAll('.admin-tabs .tab-btn').forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.hidden = panel.id !== `panel-${tabName}`;
  });
}

function bindEvents() {
  document.getElementById('loginForm').addEventListener('submit', handleLogin);
  document.getElementById('logoutBtn').addEventListener('click', logout);

  document.querySelectorAll('.admin-tabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  document.getElementById('refreshDashBtn').addEventListener('click', loadAllData);
  document.getElementById('refreshOrdersBtn').addEventListener('click', loadAllData);
  document.getElementById('pdvSearchInput').addEventListener('input', renderPdvCatalog);
  document.getElementById('pdvDiscount').addEventListener('input', renderPdvCart);
  document.getElementById('pdvCheckoutForm').addEventListener('submit', handlePdvSubmit);
  document.getElementById('stockSearchInput').addEventListener('input', renderProductsStock);
  document.getElementById('ordersStatusFilter').addEventListener('change', renderOrders);
  document.getElementById('ordersChannelFilter').addEventListener('change', renderOrders);

  document.getElementById('openNewProductBtn').addEventListener('click', () => {
    document.getElementById('newProductDialog').showModal();
  });
  document.getElementById('closeNewProductBtn').addEventListener('click', () => {
    document.getElementById('newProductDialog').close();
  });
  document.getElementById('npPhotoFile').addEventListener('change', handlePhotoUpload);
  document.getElementById('newProductForm').addEventListener('submit', handleCreateProduct);

  document.getElementById('closeNewVariantBtn').addEventListener('click', () => {
    document.getElementById('newVariantDialog').close();
  });
  document.getElementById('newVariantForm').addEventListener('submit', handleCreateVariant);
}

bindEvents();
if (adminState.token) {
  document.getElementById('loginScreen').hidden = true;
  document.getElementById('adminApp').hidden = false;
  loadAllData().catch(logout);
}
