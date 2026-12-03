// Painel admin: login, abas, resumo e balcão (PDV). Produtos, pedidos e avisos ficam nos módulos admin-*.js.
import { apiRequest } from './demo-api.js';
import { $, esc, state, hooks, api, post, formatMoney, formatDate, showToast } from './admin-core.js';
import { initProducts, renderProducts, adjustStock } from './admin-products.js';
import { initOrders, renderOrders, onProductsStale } from './admin-orders.js';
import { initPush, startRealtime, stopRealtime, playBeep, primeAudio } from './admin-push.js';

const TABS = ['resumo', 'estoque', 'pedidos', 'pdv'];

// ---------------------------------------------------------------- login e sessão

async function detectMode() {
  try {
    const res = await apiRequest('/api/config/status');
    const data = await res.json();
    state.mode = data.storage_mode === 'supabase' ? 'supabase' : 'demo';
  } catch {
    state.mode = 'demo';
  }
  const demo = state.mode === 'demo';
  $('loginDemoBadge').hidden = !demo;
  $('demoBadge').hidden = !demo;
  $('loginEmailGroup').hidden = demo;
  $('loginSub').textContent = demo
    ? 'Entre para testar o painel com dados de demonstração.'
    : 'Entre com seu e-mail e senha para cuidar do estoque, das vendas e dos pedidos online.';
}

function showLogin(message = '') {
  stopRealtime();
  $('adminApp').hidden = true;
  $('loginScreen').hidden = false;
  const err = $('loginError');
  err.textContent = message;
  err.hidden = !message;
}

async function enterApp() {
  $('loginScreen').hidden = true;
  $('adminApp').hidden = false;
  await loadAllData();
  startRealtime(() => refreshOrders({ notify: true }));
  initPushOnce();
  openTabFromHash();
}

let pushStarted = false;
function initPushOnce() {
  if (pushStarted) return;
  pushStarted = true;
  initPush(() => switchTab('pedidos'));
}

async function handleLogin(e) {
  e.preventDefault();
  const err = $('loginError');
  err.hidden = true;
  const email = $('adminEmailInput').value.trim();
  const password = $('adminPassInput').value;
  if (state.mode === 'supabase' && (!email || !password)) {
    err.textContent = 'Digite e-mail e senha.';
    err.hidden = false;
    return;
  }
  const btn = $('loginSubmitBtn');
  btn.disabled = true;
  try {
    const res = await apiRequest('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Não foi possível entrar.');
    $('adminPassInput').value = '';
    primeAudio();
    await enterApp();
  } catch (e2) {
    err.textContent = e2.message;
    err.hidden = false;
  } finally {
    btn.disabled = false;
  }
}

async function logout() {
  try {
    await apiRequest('/api/admin/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  } catch {
    // sai mesmo assim
  }
  showLogin();
}

hooks.onUnauthorized = () => showLogin('Sessão expirada. Entre novamente.');

// ---------------------------------------------------------------- dados

async function loadAllData() {
  const [dash, prodData, ordData] = await Promise.all([api('/api/admin/dashboard'), api('/api/admin/products'), api('/api/admin/orders')]);
  state.dashboard = dash;
  state.dashStale = false;
  state.products = prodData.products || [];
  state.orders = ordData.orders || [];
  knownStatuses = new Map(state.orders.map((o) => [o.id, o.status]));
  renderDashboard();
  renderPdvCatalog();
  renderPdvCart();
  renderProducts();
  renderOrders();
}

let knownStatuses = new Map();

/** Recarrega pedidos; com notify, avisa (toast + som) quando algum virou "pago". */
async function refreshOrders({ notify = false } = {}) {
  try {
    const data = await api('/api/admin/orders');
    const fresh = data.orders || [];
    if (notify) {
      const newlyPaid = fresh.filter((o) => o.status === 'pago' && knownStatuses.get(o.id) !== 'pago');
      if (newlyPaid.length) {
        playBeep();
        showToast(`Novo pedido pago: ${newlyPaid.map((o) => o.order_number).join(', ')}`);
      }
    }
    state.orders = fresh;
    knownStatuses = new Map(fresh.map((o) => [o.id, o.status]));
    state.dashStale = true;
    renderOrders();
    if (state.activeTab === 'resumo') await refreshDashboard();
  } catch (err) {
    if (!notify) showToast(err.message);
  }
}
hooks.refreshOrders = refreshOrders;

async function refreshDashboard() {
  try {
    state.dashboard = await api('/api/admin/dashboard');
    state.dashStale = false;
    renderDashboard();
  } catch (err) {
    showToast(err.message);
  }
}

async function reloadProductsAfterCancel() {
  try {
    const data = await api('/api/admin/products');
    state.products = data.products || [];
    renderProducts();
    renderPdvCatalog();
  } catch {
    // a lista atualiza na próxima abertura
  }
}
onProductsStale(reloadProductsAfterCancel);

// ---------------------------------------------------------------- resumo

const REASON_LABEL = {
  venda_online: 'Venda online',
  venda_balcao: 'Venda balcão',
  reposicao: 'Reposição',
  ajuste_manual: 'Ajuste manual',
  estorno_cancelamento: 'Estorno'
};

function renderDashboard() {
  const d = state.dashboard;
  if (!d) return;

  $('kpiGrid').innerHTML = `
    <div class="kpi-card"><p class="kpi-label">Vendas hoje</p><p class="kpi-value">${formatMoney(d.sales_today_cents)}</p></div>
    <div class="kpi-card"><p class="kpi-label">Faturamento no mês</p><p class="kpi-value">${formatMoney(d.sales_month_cents)}</p></div>
    <div class="kpi-card"><p class="kpi-label">Pedidos em andamento</p><p class="kpi-value">${d.pending_online_count}</p></div>
    <div class="kpi-card"><p class="kpi-label">Peças em estoque</p><p class="kpi-value">${d.total_physical_units}</p></div>`;

  const low = $('lowStockList');
  if (!d.low_stock_alerts.length) {
    low.innerHTML = '<p class="muted-note">Nenhuma variação abaixo do estoque mínimo.</p>';
  } else {
    low.innerHTML = d.low_stock_alerts
      .map(
        (a) => `
        <div class="pdv-row">
          <div>
            <strong>${esc(a.product_name)}</strong><br>
            <span class="muted-note">${esc(a.size)} · ${esc(a.color_name)} · <span class="qty-low">${a.stock_qty} un.</span></span>
          </div>
          <button type="button" class="btn-mini" data-quick-restock="${esc(a.variant_id)}">+5 un.</button>
        </div>`
      )
      .join('');
  }

  const mov = $('movementsList');
  if (!d.recent_movements.length) {
    mov.innerHTML = '<p class="muted-note">Sem movimentações ainda.</p>';
  } else {
    mov.innerHTML = d.recent_movements
      .slice(0, 12)
      .map(
        (m) => `
        <div class="pdv-row">
          <div>
            <strong>${esc(m.product_name)}</strong><br>
            <span class="muted-note">${esc(m.sku)} · ${esc(REASON_LABEL[m.reason] || m.reason)} · ${esc(formatDate(m.created_at))}</span>
          </div>
          <span class="${m.delta > 0 ? 'qty-ok' : 'qty-low'}">${m.delta > 0 ? `+${m.delta}` : m.delta}</span>
        </div>`
      )
      .join('');
  }
}

async function onRestockClick(e) {
  const btn = e.target.closest('[data-quick-restock]');
  if (!btn) return;
  btn.disabled = true;
  try {
    await adjustStock(btn.dataset.quickRestock, 5, 'reposicao', 'Reposição rápida pelo painel');
    showToast('Estoque atualizado (+5).');
    await refreshDashboard();
    renderProducts();
    renderPdvCatalog();
  } catch (err) {
    showToast(err.message);
    btn.disabled = false;
  }
}

// ---------------------------------------------------------------- balcão (PDV)

function renderPdvCatalog() {
  const term = ($('pdvSearchInput').value || '').trim().toLowerCase();
  const rows = [];
  for (const prod of state.products) {
    if (prod.active === false) continue;
    for (const v of prod.variants) {
      if (v.active === false) continue;
      const hay = `${prod.name} ${prod.brand} ${v.sku} ${v.color_name} ${v.size}`.toLowerCase();
      if (term && !hay.includes(term)) continue;
      rows.push({ prod, v });
    }
  }
  const box = $('pdvCatalogTable');
  if (!rows.length) {
    box.innerHTML = '<p class="empty-state">Nenhuma variação encontrada.</p>';
    return;
  }
  box.innerHTML = rows
    .slice(0, 80)
    .map(
      ({ prod, v }) => `
      <div class="pdv-row">
        <div>
          <strong>${esc(prod.name)}</strong><br>
          <span class="muted-note">${esc(v.size)} · ${esc(v.color_name)} · ${formatMoney(prod.price_cents)} · <span class="${v.stock_qty <= v.min_stock_qty ? 'qty-low' : 'qty-ok'}">${v.stock_qty} un.</span></span>
        </div>
        <button type="button" class="btn-mini" data-pdv-add="${esc(v.id)}" data-prod-id="${esc(prod.id)}" ${v.stock_qty <= 0 ? 'disabled' : ''}>${v.stock_qty > 0 ? '+ Lançar' : 'Zerado'}</button>
      </div>`
    )
    .join('');
}

function addToPdvCart(productId, variantId) {
  const prod = state.products.find((p) => p.id === productId);
  const v = prod?.variants.find((x) => x.id === variantId);
  if (!prod || !v) return;
  const existing = state.pdvCart.find((i) => i.variant_id === variantId);
  if ((existing ? existing.qty : 0) + 1 > v.stock_qty) {
    showToast(`Estoque disponível: ${v.stock_qty} un.`);
    return;
  }
  if (existing) existing.qty += 1;
  else {
    state.pdvCart.push({ variant_id: v.id, product_name: prod.name, sku: v.sku, color_name: v.color_name, size: v.size, price_cents: prod.price_cents, qty: 1, max_stock: v.stock_qty });
  }
  renderPdvCart();
}

function renderPdvCart() {
  const box = $('pdvCartItems');
  const discountCents = Math.max(0, Math.round(Number($('pdvDiscount').value || 0) * 100));
  if (!state.pdvCart.length) {
    box.innerHTML = '<p class="muted-note">Toque em "+ Lançar" nas peças vendidas para montar o cupom.</p>';
    $('pdvTotalLabel').textContent = formatMoney(0);
    return;
  }
  box.innerHTML = state.pdvCart
    .map(
      (i) => `
      <div class="pdv-cart-row">
        <div><strong>${esc(i.product_name)}</strong><br><span class="muted-note">${esc(i.size)} · ${esc(i.color_name)} · ${formatMoney(i.price_cents)}</span></div>
        <div class="inline-actions">
          <button type="button" class="btn-mini" data-pdv-dec="${esc(i.variant_id)}" aria-label="Menos um">-</button>
          <strong>${i.qty}</strong>
          <button type="button" class="btn-mini" data-pdv-inc="${esc(i.variant_id)}" aria-label="Mais um">+</button>
        </div>
      </div>`
    )
    .join('');
  const subtotal = state.pdvCart.reduce((s, i) => s + i.price_cents * i.qty, 0);
  $('pdvTotalLabel').textContent = formatMoney(Math.max(0, subtotal - discountCents));
}

function onPdvCartClick(e) {
  const dec = e.target.closest('[data-pdv-dec]');
  const inc = e.target.closest('[data-pdv-inc]');
  const id = dec?.dataset.pdvDec || inc?.dataset.pdvInc;
  const item = state.pdvCart.find((i) => i.variant_id === id);
  if (!item) return;
  if (dec) {
    item.qty -= 1;
    if (item.qty <= 0) state.pdvCart = state.pdvCart.filter((i) => i.variant_id !== id);
  } else if (item.qty + 1 > item.max_stock) {
    showToast(`Máximo disponível: ${item.max_stock} un.`);
    return;
  } else {
    item.qty += 1;
  }
  renderPdvCart();
}

async function handlePdvSubmit(e) {
  e.preventDefault();
  if (!state.pdvCart.length) {
    showToast('Adicione ao menos uma peça ao cupom.');
    return;
  }
  const btn = $('pdvSubmitBtn');
  btn.disabled = true;
  try {
    const result = await post('/api/admin/pos-sale', {
      customer_name: $('pdvCustomerName').value.trim() || 'Cliente Balcão',
      payment_method: $('pdvPaymentMethod').value,
      discount_cents: Math.max(0, Math.round(Number($('pdvDiscount').value || 0) * 100)),
      items: state.pdvCart.map((i) => ({ variant_id: i.variant_id, qty: i.qty }))
    });
    state.pdvCart = [];
    $('pdvCustomerName').value = '';
    $('pdvDiscount').value = '0';
    showToast(`Venda de balcão registrada (${result.order.order_number}). Estoque baixado.`);
    await loadAllData();
  } catch (err) {
    showToast(err.message);
  } finally {
    btn.disabled = false;
  }
}

// ---------------------------------------------------------------- abas

function switchTab(tab) {
  if (!TABS.includes(tab)) tab = 'resumo';
  state.activeTab = tab;
  document.querySelectorAll('.admin-tabs .tab-btn').forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.hidden = panel.id !== `panel-${tab}`;
  });
  if (location.hash !== `#${tab}`) history.replaceState(null, '', `#${tab}`);
  window.scrollTo(0, 0);
  if (tab === 'resumo' && state.dashStale && !$('adminApp').hidden) refreshDashboard();
  if (tab === 'pedidos' && !$('adminApp').hidden) refreshOrders({ notify: true });
}

function openTabFromHash() {
  const tab = location.hash.replace('#', '');
  if (TABS.includes(tab)) switchTab(tab);
}

function bindEvents() {
  $('loginForm').addEventListener('submit', handleLogin);
  $('logoutBtn').addEventListener('click', logout);
  document.querySelectorAll('.admin-tabs .tab-btn').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
  window.addEventListener('hashchange', () => {
    if (!$('adminApp').hidden) openTabFromHash();
  });

  $('refreshDashBtn').addEventListener('click', refreshDashboard);
  $('lowStockList').addEventListener('click', onRestockClick);
  $('pdvSearchInput').addEventListener('input', renderPdvCatalog);
  $('pdvDiscount').addEventListener('input', renderPdvCart);
  $('pdvCheckoutForm').addEventListener('submit', handlePdvSubmit);
  $('pdvCatalogTable').addEventListener('click', (e) => {
    const b = e.target.closest('[data-pdv-add]');
    if (b) addToPdvCart(b.dataset.prodId, b.dataset.pdvAdd);
  });
  $('pdvCartItems').addEventListener('click', onPdvCartClick);

  initProducts();
  initOrders();
}

async function boot() {
  bindEvents();
  await detectMode();
  try {
    const res = await apiRequest('/api/admin/session', { headers: { 'Content-Type': 'application/json' } });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      await enterApp();
    } else if (res.status === 403) {
      showLogin(data.error || 'Sem permissão.');
    } else {
      showLogin();
    }
  } catch {
    showLogin();
  }
}

boot();
